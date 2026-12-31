"""Run and track yt-dlp jobs: probe, download, cancel."""
import json
import os
import shutil
import signal
import subprocess
import tempfile
import threading
from pathlib import Path

from . import tools, validate, ytdlp

MAX_PARALLEL = 3
MIN_FREE_BYTES = 300 * 1000 * 1000
PROBE_TIMEOUT = 75
KILL_AFTER = 5  # seconds between the polite stop and the hard kill


class Jobs:
    def __init__(self, send):
        self._send = send
        self._lock = threading.Lock()
        self._procs = {}
        self._cancelled = set()
        self._reserved = set()
        self._slots = threading.Semaphore(MAX_PARALLEL)

    # ---- probe -------------------------------------------------------
    def probe(self, req_id, url, referer):
        if ytdlp.is_drm_site(url):
            return self._send({"id": req_id, "type": "error", "code": "drm",
                               "message": "This site locks its videos (DRM). All Vid Save cannot save them."})
        exe = tools.find_tool("yt-dlp")
        if not exe:
            return self._send({"id": req_id, "type": "error", "code": "no_ytdlp",
                               "message": "yt-dlp was not found on this Mac."})
        try:
            out = subprocess.run(ytdlp.probe_cmd(exe, url, referer), capture_output=True,
                                 timeout=PROBE_TIMEOUT, env=tools.tool_env(), stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return self._send({"id": req_id, "type": "error", "code": "network",
                               "message": "The site took too long to answer."})
        if out.returncode != 0:
            code, msg = ytdlp.classify_error(out.stderr.decode("utf-8", "replace")[-1500:])
            return self._send({"id": req_id, "type": "error", "code": code, "message": msg})
        try:
            info = json.loads(out.stdout.decode("utf-8", "replace"))
        except ValueError:
            return self._send({"id": req_id, "type": "error", "code": "unsupported",
                               "message": "Could not read this video's details."})
        summary = ytdlp.summarize_info(info)
        if summary.get("error") == "unsupported":
            return self._send({"id": req_id, "type": "error", "code": "unsupported",
                               "message": "No downloadable video was found at this address."})
        self._send({"id": req_id, "type": "info", "info": summary})

    # ---- download ----------------------------------------------------
    def download(self, job_id, url, referer, mode, height, title, folder, site, playlist=False):
        if ytdlp.is_drm_site(url):
            return self._fail(job_id, "drm", "This site locks its videos (DRM). All Vid Save cannot save them.")
        exe = tools.find_tool("yt-dlp")
        if not exe:
            return self._fail(job_id, "no_ytdlp", "yt-dlp was not found on this Mac.")
        if mode != "video" and not tools.find_tool("ffmpeg"):
            return self._fail(job_id, "ffmpeg", "ffmpeg is needed for audio. It was not found.")
        self._send({"id": job_id, "type": "queued"})
        self._slots.acquire()
        tmp = None
        base = None
        try:
            if self._is_cancelled(job_id):
                return self._send({"id": job_id, "type": "cancelled"})
            out_dir = validate.resolve_dir(folder, site)
            if shutil.disk_usage(out_dir).free < MIN_FREE_BYTES:
                return self._fail(job_id, "disk", "Less than 300 MB free on this Mac.")
            with self._lock:
                base = validate.unique_base(out_dir, validate.clean_name(title, "playlist" if playlist else "video"), folder=playlist)
                while base in self._reserved:
                    base += "_"
                self._reserved.add(base)
            tmp = Path(tempfile.mkdtemp(prefix=".avs-", dir=out_dir))
            done_file = tmp / "done.txt"
            cmd = ytdlp.download_cmd(exe, url, mode=mode, height=height, out_dir=out_dir, tmp_dir=tmp,
                                     base=base, done_file=done_file, referer=referer, playlist=playlist)
            ok = self._run(job_id, cmd, done_file, mode, playlist)
            if not ok and not playlist:  # a stopped playlist keeps the items it finished
                self._remove_leftovers(out_dir, base)
        except validate.InvalidInput as exc:
            self._fail(job_id, "bad_request", str(exc))
        except OSError as exc:
            self._fail(job_id, "disk", "Could not write the file: %s" % exc.strerror)
        finally:
            if base:
                with self._lock:
                    self._reserved.discard(base)
            if tmp:
                shutil.rmtree(tmp, ignore_errors=True)
            with self._lock:
                self._procs.pop(job_id, None)
                self._cancelled.discard(job_id)
            self._slots.release()

    def _run(self, job_id, cmd, done_file, mode, playlist=False):
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL,
                                env=tools.tool_env(), start_new_session=True)
        with self._lock:
            self._procs[job_id] = proc
            cancelled_early = job_id in self._cancelled
        if cancelled_early:  # cancel arrived before the process existed
            self._stop(proc)
        err_lines = []
        t = threading.Thread(target=self._drain, args=(proc.stderr, err_lines), daemon=True)
        t.start()
        last = 0.0
        import time
        for raw in proc.stdout:
            p = ytdlp.parse_progress(raw.decode("utf-8", "replace"))
            now = time.monotonic()
            if p and (p["phase"] == "convert" or now - last >= 0.4):
                last = now
                self._send(dict(p, id=job_id, type="progress"))
        proc.wait()
        t.join(timeout=2)
        for pipe in (proc.stdout, proc.stderr):
            pipe.close()
        if self._is_cancelled(job_id):
            self._send({"id": job_id, "type": "cancelled"})
            return False
        if proc.returncode != 0:
            code, msg = ytdlp.classify_error("\n".join(err_lines[-12:]))
            self._fail(job_id, code, msg)
            return False
        paths = self._final_paths(done_file)
        if not paths:
            self._fail(job_id, "failed", "The download finished but the file is missing.")
            return False
        first = paths[0]
        msg = {"id": job_id, "type": "done", "path": str(first), "name": first.parent.name if playlist else first.name,
               "size": sum(self._size(p) for p in paths)}
        if playlist:
            msg["count"] = len(paths)
        self._send(msg)
        return True

    @staticmethod
    def _size(path):
        try:
            return path.stat().st_size
        except OSError:
            return 0

    @staticmethod
    def _remove_leftovers(out_dir, base):
        """A stopped or failed job must not leave a half file next to the good ones.
        base is unique to this job (unique_base), so base.* can only be ours."""
        for f in out_dir.glob(validate.glob_escape(base) + ".*"):
            try:
                if f.is_file():
                    f.unlink()
            except OSError:
                pass

    @staticmethod
    def _drain(stream, sink):
        for raw in stream:
            sink.append(raw.decode("utf-8", "replace").rstrip())
            del sink[:-40]

    @staticmethod
    def _final_paths(done_file):
        """Every finished file, in the order they were written. Single videos give one."""
        try:
            lines = [l for l in done_file.read_text(encoding="utf-8").splitlines() if l.strip()]
        except OSError:
            return []
        return [p for p in (validate.inside_downloads(l) for l in lines) if p]

    # ---- cancel ------------------------------------------------------
    def cancel(self, job_id):
        with self._lock:
            self._cancelled.add(job_id)
            proc = self._procs.get(job_id)
        if proc and proc.poll() is None:
            self._stop(proc)

    @staticmethod
    def _stop(proc):
        """Ask the process group to stop; kill it for good if it ignores that."""
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except (ProcessLookupError, PermissionError):
            return

        def hard_kill():
            if proc.poll() is None:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except (ProcessLookupError, PermissionError):
                    pass
        t = threading.Timer(KILL_AFTER, hard_kill)
        t.daemon = True
        t.start()

    def cancel_all(self):
        with self._lock:
            ids = list(self._procs)
        for job_id in ids:
            self.cancel(job_id)

    def _is_cancelled(self, job_id):
        with self._lock:
            return job_id in self._cancelled

    def _fail(self, job_id, code, message):
        self._send({"id": job_id, "type": "error", "code": code, "message": message})
