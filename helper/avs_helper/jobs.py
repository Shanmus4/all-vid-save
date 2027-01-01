"""Run and track yt-dlp jobs: probe, download, cancel."""
import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path

from . import osdep, tools, validate, ytdlp

MAX_PARALLEL = 3
MIN_FREE_BYTES = 300 * 1000 * 1000
PROBE_TIMEOUT = 75
KILL_AFTER = 5  # seconds between the polite stop and the hard kill


class _Unit:
    """The process of one job (or of the video a playlist is on now). It can be stopped on purpose, to pause
    or to skip, and started again. `want` is what the user asked for and not yet handled."""

    def __init__(self):
        self.lock = threading.Lock()
        self.proc = None
        self.want = None             # "pause" | "skip" | None
        self.resume = threading.Event()

    def take(self):
        with self.lock:
            want, self.want = self.want, None
            return want

    def peek(self):
        with self.lock:
            return self.want


class Jobs:
    def __init__(self, send):
        self._send = send
        self._lock = threading.Lock()
        self._units = {}     # job id -> the one process of that job that can be paused, skipped or stopped
        self._lists = {}     # playlist job id -> {item number: queued|running|done|error|skipped}
        self._cancelled = set()
        self._reserved = set()
        self._slots = threading.Semaphore(MAX_PARALLEL)

    # ---- probe -------------------------------------------------------
    def probe(self, req_id, url, referer, cookies=False):
        if ytdlp.is_drm_site(url):
            return self._send({"id": req_id, "type": "error", "code": "drm",
                               "message": "This site locks its videos (DRM). All Vid Save cannot save them."})
        exe = tools.find_tool("yt-dlp")
        if not exe:
            return self._send({"id": req_id, "type": "error", "code": "no_ytdlp",
                               "message": "yt-dlp was not found on this Mac."})
        try:
            out = subprocess.run(ytdlp.probe_cmd(exe, url, referer, cookies), capture_output=True,
                                 timeout=PROBE_TIMEOUT, env=tools.tool_env(), stdin=subprocess.DEVNULL, **osdep.hidden_options())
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
    def download(self, job_id, url, referer, mode, height, title, folder, site, playlist=False, items=None, cookies=False, native_mkv=False, playlist_folder=True):
        """items (playlist only): [(number, title, address)]. With items each video is its own download, so it can be
        paused or skipped alone. Without them the whole playlist runs as one yt-dlp process."""
        if ytdlp.is_drm_site(url):
            return self._fail(job_id, "drm", "This site locks its videos (DRM). All Vid Save cannot save them.")
        exe = tools.find_tool("yt-dlp")
        if not exe:
            return self._fail(job_id, "no_ytdlp", "yt-dlp was not found on this Mac.")
        if mode != "video" and not tools.find_tool("ffmpeg"):
            return self._fail(job_id, "ffmpeg", "ffmpeg is needed for audio and MKV. It was not found.")
        unit = self._unit(job_id)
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
                as_list = playlist and bool(items) and not playlist_folder  # the items go straight into the folder, named "title - 001 - video"
                base = validate.unique_base(out_dir, validate.clean_name(title, "playlist" if playlist else "video"), folder=playlist and not as_list, numbered=as_list)
                while base in self._reserved:
                    base += "_"
                self._reserved.add(base)
            tmp = Path(tempfile.mkdtemp(prefix=".avs-", dir=out_dir))
            if playlist and items:
                self._run_items(job_id, unit, exe, items, tmp, out_dir, base, mode, height, referer, cookies, own_folder=playlist_folder)
                return
            done_file = tmp / "done.txt"
            cmd = ytdlp.download_cmd(exe, url, mode=mode, height=height, out_dir=out_dir, tmp_dir=tmp,
                                     base=base, done_file=done_file, referer=referer, playlist=playlist, cookies=cookies, native_mkv=native_mkv)
            ok = self._run(job_id, unit, cmd, done_file, playlist, mode, tmp, keep=(mode == "mkv" and native_mkv))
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
                self._units.pop(job_id, None)
                self._lists.pop(job_id, None)
                self._cancelled.discard(job_id)
            self._slots.release()

    def _unit(self, job_id):
        with self._lock:
            return self._units.setdefault(job_id, _Unit())

    def _progress_sender(self, job_id, extra=None):
        last = [0.0]

        def send(p):
            now = time.monotonic()
            if p["phase"] == "convert" or now - last[0] >= 0.4:
                last[0] = now
                self._send(dict(p, **(extra or {}), id=job_id, type="progress"))
        return send

    def _run(self, job_id, unit, cmd, done_file, playlist=False, mode="video", tmp=None, keep=False):
        status, errs = self._supervise(job_id, unit, cmd, self._progress_sender(job_id))
        if status in ("cancelled", "skipped"):
            self._send({"id": job_id, "type": "cancelled"})
            return False
        if status == "failed":
            code, msg = ytdlp.classify_error("\n".join(errs[-12:]))
            self._fail(job_id, code, msg)
            return False
        paths = self._final_paths(done_file)
        if not paths:
            self._fail(job_id, "failed", "The download finished but the file is missing.")
            return False
        if mode in self.ENCODERS and not playlist and tmp and not keep:
            say = lambda: self._send({"id": job_id, "type": "progress", "phase": "convert"})
            for p in paths:
                if self._recode(job_id, unit, p, tmp, mode, say) == "cancelled":
                    self._send({"id": job_id, "type": "cancelled"})
                    return False
        first = paths[0]
        msg = {"id": job_id, "type": "done", "path": str(first), "name": first.parent.name if playlist else first.name,
               "size": sum(self._size(p) for p in paths)}
        if playlist:
            msg["count"] = len(paths)
        self._send(msg)
        return True

    # A playlist with known addresses: one video at a time, each its own process.
    def _run_items(self, job_id, unit, exe, items, tmp, out_dir, base, mode, height, referer, cookies=False, own_folder=True):
        with self._lock:
            state = self._lists[job_id] = {n: "queued" for n, _t, _u in items}
        count = len(items)
        titles = {n: (t or "video") for n, t, _u in items}
        addresses = {n: u for n, _t, u in items}
        sizes, files, last_error = {}, [], None

        def mark(n, new, **extra):
            with self._lock:
                state[n] = new
            self._send(dict({"id": job_id, "type": "item", "index": n, "state": new}, **extra))

        while not self._is_cancelled(job_id):
            with self._lock:
                todo = next((n for n, _t, _u in items if state[n] == "queued"), None)
            if todo is None:
                break
            mark(todo, "running")
            try:
                address = validate.validate_url(addresses[todo])
            except validate.InvalidInput:
                mark(todo, "error", message="This video's address was not usable.")
                continue
            stem = ("%s/%03d - %s" if own_folder else "%s - %03d - %s") % (base, todo, validate.clean_name(titles[todo], "video")[:100])
            where, leaf = (out_dir / base, stem.split("/", 1)[1]) if own_folder else (out_dir, stem)
            done_file = tmp / ("done-%d.txt" % todo)
            cmd = ytdlp.download_cmd(exe, address, mode=mode, height=height, out_dir=out_dir, tmp_dir=tmp,
                                     base=stem, done_file=done_file, referer=referer, playlist=False, cookies=cookies)
            send = self._progress_sender(job_id, {"index": todo, "count": count, "item": titles[todo][:120]})
            status, errs = self._supervise(job_id, unit, cmd, send)
            if status == "cancelled":
                break
            if status == "skipped":
                self._remove_leftovers(where, leaf)
                mark(todo, "skipped")
                continue
            paths = self._final_paths(done_file) if status == "ok" else []
            if paths and mode in self.ENCODERS:
                say = lambda: self._send({"id": job_id, "type": "progress", "phase": "convert", "index": todo, "count": count, "item": titles[todo][:120]})
                after = "ok"
                for p in paths:
                    after = self._recode(job_id, unit, p, tmp, mode, say)
                    if after != "ok":
                        break
                if after == "cancelled":
                    break
                if after == "skipped":
                    self._remove_leftovers(where, leaf)
                    mark(todo, "skipped")
                    continue
            if paths:
                sizes[todo] = sum(self._size(p) for p in paths)
                files += paths
                mark(todo, "done", size=sizes[todo])
            else:
                code, msg = ytdlp.classify_error("\n".join(errs[-12:])) if status == "failed" else ("failed", "The file is missing.")
                last_error = (code, msg)
                self._remove_leftovers(where, leaf)
                mark(todo, "error", message=msg, code=code)
        if self._is_cancelled(job_id):
            return self._send({"id": job_id, "type": "cancelled"})
        if not files:
            with self._lock:
                everything_skipped = all(v == "skipped" for v in state.values())
            if everything_skipped:
                return self._send({"id": job_id, "type": "cancelled"})
            return self._fail(job_id, *(last_error or ("failed", "The download failed.")))
        self._send({"id": job_id, "type": "done", "path": str(files[0]), "name": files[0].parent.name if own_folder else base,
                    "size": sum(sizes.values()), "count": len(files)})

    # Conversion after the download, only when the file is not already what the user chose:
    #  MKV: a site's own MKV is kept untouched. Otherwise H.264 is re-encoded to HEVC (about half the size);
    #       VP9, AV1 and HEVC are only re-wrapped by yt-dlp, never re-encoded.
    #  MP4: H.264 with AAC or MP3 sound is kept. Anything else (VP9, AV1, opus sound) is re-encoded to H.264 and AAC,
    #       so the file plays everywhere. That makes it bigger, and the popup says "converted".
    # The Mac's own video chip does it first (fast); the software encoder is the fallback. If a result is not usable,
    # or anything fails, the original file stays. Returns "ok" | "cancelled" | "skipped".
    ENCODERS = {
        "mkv": (("hevc_videotoolbox", "-q:v", "50"), ("libx265", "-crf", "27", "-preset", "veryfast", "-x265-params", "log-level=error")),
        "video": (("h264_videotoolbox", "-q:v", "60"), ("libx264", "-crf", "23", "-preset", "veryfast")),
    }
    KEEP_VIDEO = {"mkv": ("hevc", "vp9", "av1"), "video": ("h264",)}  # codecs that need no re-encode (mkv: only H.264 is shrunk)
    SHRINK_FROM = ("h264", "mpeg4")
    KEEP_AUDIO = ("aac", "mp3")

    def _streams(self, ffprobe, path):
        try:
            probe = subprocess.run([ffprobe, "-v", "error", "-show_entries", "stream=codec_type,codec_name", "-of", "csv=p=0", str(path)],
                                   capture_output=True, timeout=30, env=tools.tool_env(), stdin=subprocess.DEVNULL, **osdep.hidden_options())
        except (subprocess.TimeoutExpired, OSError):
            return {}
        out = {}
        for line in probe.stdout.decode("utf-8", "replace").splitlines():
            name, _, kind = line.strip().lower().partition(",")
            if kind in ("video", "audio"):
                out.setdefault(kind, name)
        return out

    def _recode(self, job_id, unit, path, tmp, mode, announce=None):
        ffmpeg, ffprobe = tools.find_tool("ffmpeg"), tools.find_tool("ffprobe")
        if not ffmpeg or not ffprobe or mode not in self.ENCODERS:
            return "ok"
        have = self._streams(ffprobe, path)
        video, audio = have.get("video"), have.get("audio")
        if not video:
            return "ok"
        if mode == "mkv":
            if video not in self.SHRINK_FROM:
                return "ok"
            fix_video, fix_audio = True, False
        else:
            fix_video = video != "h264"
            fix_audio = bool(audio) and audio not in self.KEEP_AUDIO
            if not fix_video and not fix_audio:
                return "ok"
        if announce:
            announce()
        before = self._size(path)
        suffix = ".mkv" if mode == "mkv" else ".mp4"
        for enc, *opts in self.ENCODERS[mode]:
            out = tmp / ("recoded-%s%s" % (uuid.uuid4().hex[:8], suffix))
            cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", str(path), "-map", "0:v:0", "-map", "0:a?"]
            if mode == "mkv":
                cmd += ["-map", "0:s?"]
            cmd += ["-c", "copy"]
            if fix_video:
                cmd += ["-c:v", enc] + opts + ["-tag:v", "hvc1" if mode == "mkv" else "avc1"]
            if fix_audio:
                cmd += ["-c:a", "aac", "-b:a", "160k"]
            if mode == "video":
                cmd += ["-movflags", "+faststart"]
            status, _errs = self._supervise(job_id, unit, cmd + [str(out)], lambda p: None)
            if status in ("cancelled", "skipped"):
                out.unlink(missing_ok=True)
                return status
            size = self._size(out) if out.is_file() else 0
            # a shrink must come out smaller; an MP4 fix is wanted even when it is bigger, it only has to exist
            if status == "ok" and size > 0 and (mode != "mkv" or size < before):
                try:
                    os.replace(out, path)
                except OSError:
                    out.unlink(missing_ok=True)
                return "ok"
            out.unlink(missing_ok=True)
        return "ok"

    # Run one command. If the user pauses, stop it and wait, then start it again: yt-dlp carries on from the
    # half file kept in the job's temp folder. Returns ("ok" | "failed" | "cancelled" | "skipped", error lines).
    def _supervise(self, job_id, unit, cmd, on_progress):
        errs = []
        while True:
            if self._is_cancelled(job_id):
                return "cancelled", errs
            want = unit.take()
            if want == "skip":
                return "skipped", errs
            if want == "pause":
                self._hold(job_id, unit)
                continue
            rc, errs = self._spawn(job_id, unit, cmd, on_progress)
            if rc == 0:
                unit.take()  # it finished before a pause landed
                return "ok", errs
            if unit.peek() is None and not self._is_cancelled(job_id):
                return "failed", errs

    def _hold(self, job_id, unit):
        unit.resume.clear()
        self._send({"id": job_id, "type": "paused"})
        while not unit.resume.wait(0.5):
            if self._is_cancelled(job_id):
                return
        if not self._is_cancelled(job_id) and unit.peek() != "skip":
            self._send({"id": job_id, "type": "resumed"})

    def _spawn(self, job_id, unit, cmd, on_progress):
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL,
                                env=tools.tool_env(), **osdep.spawn_options())
        with unit.lock:
            unit.proc = proc
            early = unit.want is not None
        if early or self._is_cancelled(job_id):  # a stop arrived before the process existed
            self._stop(proc)
        errs = []
        t = threading.Thread(target=self._drain, args=(proc.stderr, errs), daemon=True)
        t.start()
        for raw in proc.stdout:
            p = ytdlp.parse_progress(raw.decode("utf-8", "replace"))
            if p:
                on_progress(p)
        proc.wait()
        t.join(timeout=2)
        for pipe in (proc.stdout, proc.stderr):
            pipe.close()
        with unit.lock:
            unit.proc = None
        return proc.returncode, errs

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

    # ---- controls ----------------------------------------------------
    def cancel(self, job_id):
        with self._lock:
            self._cancelled.add(job_id)
            unit = self._units.get(job_id)
        if unit:
            unit.resume.set()  # wake a paused job so it can end
            self._stop_unit(unit)

    def pause(self, job_id):
        with self._lock:
            unit = self._units.get(job_id)
        if unit:
            with unit.lock:
                unit.want = unit.want or "pause"
            self._stop_unit(unit)

    def resume(self, job_id):
        with self._lock:
            unit = self._units.get(job_id)
        if unit:
            unit.resume.set()

    def item_action(self, job_id, number, action):
        """skip: leave this video out (stops it when it is the one running). retry: put a skipped or failed one back."""
        with self._lock:
            state = self._lists.get(job_id)
            unit = self._units.get(job_id)
            now = state.get(number) if state else None
        if now is None or unit is None:
            return
        if action == "skip" and now == "queued":
            with self._lock:
                state[number] = "skipped"
            self._send({"id": job_id, "type": "item", "index": number, "state": "skipped"})
        elif action == "skip" and now == "running":
            with unit.lock:
                unit.want = "skip"
            unit.resume.set()
            self._stop_unit(unit)
        elif action == "retry" and now in ("skipped", "error"):
            with self._lock:
                state[number] = "queued"
            self._send({"id": job_id, "type": "item", "index": number, "state": "queued"})

    def _stop_unit(self, unit):
        with unit.lock:
            proc = unit.proc
        if proc and proc.poll() is None:
            self._stop(proc)

    @staticmethod
    def _stop(proc):
        """Ask the process group to stop; kill it for good if it ignores that."""
        if not osdep.stop_group(proc, hard=False):
            return

        def hard_kill():
            if proc.poll() is None:
                osdep.stop_group(proc, hard=True)
        t = threading.Timer(KILL_AFTER, hard_kill)
        t.daemon = True
        t.start()

    def cancel_all(self):
        with self._lock:
            ids = list(self._units)
        for job_id in ids:
            self.cancel(job_id)

    def _is_cancelled(self, job_id):
        with self._lock:
            return job_id in self._cancelled

    def _fail(self, job_id, code, message):
        self._send({"id": job_id, "type": "error", "code": code, "message": message})
