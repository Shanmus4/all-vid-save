"""Entry point: read requests from Chrome, run them, write replies. Talks only through stdin/stdout."""
import subprocess
import sys
import threading

from . import VERSION, framing, preview, tools, validate
from .jobs import Jobs


_PREVIEW_SLOT = threading.Semaphore(1)


def _bad(send, req_id, message):
    send({"id": req_id, "type": "error", "code": "bad_request", "message": message})


def handle(msg, send, jobs):
    """Run one request. Never raises: every failure becomes an error reply."""
    req_id = msg.get("id")
    kind = msg.get("type")
    try:
        if kind == "hello":
            send({"id": req_id, "type": "hello", "version": VERSION, "tools": tools.tool_report(),
                  "downloads": str(validate.downloads_root())})
        elif kind == "probe":
            jobs.probe(req_id, validate.validate_url(msg.get("url")),
                       validate.validate_optional_url(msg.get("referer")))
        elif kind == "preview":
            url, referer = validate.validate_url(msg.get("url")), validate.validate_optional_url(msg.get("referer"))
            if not _PREVIEW_SLOT.acquire(blocking=False):  # one clip at a time; the popup just tries later
                return send({"id": req_id, "type": "error", "code": "busy", "message": "Another preview is running."})
            try:
                clip, err = preview.make_clip(url, referer)
            finally:
                _PREVIEW_SLOT.release()
            if err:
                send({"id": req_id, "type": "error", "code": err[0], "message": err[1]})
            else:
                send({"id": req_id, "type": "preview", "clip": clip})
        elif kind == "download":
            job_id = validate.validate_job_id(msg.get("id"))
            args = (job_id, validate.validate_url(msg.get("url")),
                    validate.validate_optional_url(msg.get("referer")),
                    validate.validate_mode(msg.get("mode", "video")),
                    validate.validate_height(msg.get("height")),
                    str(msg.get("title") or "video")[:300],
                    str(msg.get("folder") or validate.DEFAULT_FOLDER)[:100],
                    str(msg.get("site") or "")[:100] if msg.get("bySite") else None,
                    msg.get("playlist") is True)
            jobs.download(*args)
        elif kind == "cancel":
            jobs.cancel(validate.validate_job_id(msg.get("id")))
        elif kind in ("open", "reveal"):
            path = validate.inside_downloads(msg.get("path"))
            if not path:
                return send({"id": req_id, "type": "error", "code": "gone",
                             "message": "That file is not in your Downloads folder any more."})
            cmd = ["/usr/bin/open"] + (["-R"] if kind == "reveal" else []) + ["--", str(path)]
            subprocess.run(cmd, timeout=20, stdin=subprocess.DEVNULL)
            send({"id": req_id, "type": "ok"})
        else:
            _bad(send, req_id, "unknown request")
    except validate.InvalidInput as exc:
        _bad(send, req_id, str(exc))
    except Exception as exc:  # last line of defence: the helper must stay alive
        send({"id": req_id, "type": "error", "code": "internal",
              "message": "Helper problem: %s" % type(exc).__name__})


def serve(stdin, stdout):
    writer = framing.Writer(stdout)
    jobs = Jobs(writer.send)
    workers = []
    try:
        while True:
            try:
                msg = framing.read_message(stdin)
            except framing.ProtocolError:
                break
            if msg is None:
                break
            t = threading.Thread(target=handle, args=(msg, writer.send, jobs), daemon=True)
            t.start()
            workers.append(t)
            workers = [w for w in workers if w.is_alive()]
    finally:
        jobs.cancel_all()  # Chrome closed: stop every running download
        for w in workers:  # let quick replies finish writing before we exit
            w.join(timeout=8)


def main():
    serve(sys.stdin.buffer, sys.stdout.buffer)


if __name__ == "__main__":
    main()
