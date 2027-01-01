"""Entry point: read requests from Chrome, run them, write replies. Talks only through stdin/stdout."""
import json
import threading
from pathlib import Path

from . import VERSION, framing, osdep, preview, tools, validate, ytdlp
from .jobs import Jobs


_PREVIEW_SLOT = threading.Semaphore(1)


def _extension_on_disk():
    """The version of the extension folder the installer put next to the helper, so the extension can reload itself after an update."""
    try:
        manifest = Path(__file__).resolve().parent.parent.parent / "extension" / "manifest.json"
        return {"version": str(json.loads(manifest.read_text(encoding="utf-8")).get("version") or "")[:20]}
    except (OSError, ValueError):
        return None


def _bad(send, req_id, message):
    send({"id": req_id, "type": "error", "code": "bad_request", "message": message})


def _items(raw):
    """[(number, title, address)] for a playlist, or None. Addresses are checked later, one at a time."""
    if not isinstance(raw, list):
        return None
    out, seen = [], set()
    for it in raw[:ytdlp.PLAYLIST_MAX]:
        if not isinstance(it, dict) or not isinstance(it.get("u"), str) or len(it["u"]) > 2000:
            continue
        n = it.get("i")
        if not isinstance(n, int) or isinstance(n, bool) or not 0 < n < 100000 or n in seen:
            continue
        seen.add(n)
        out.append((n, str(it.get("t") or "")[:200], it["u"]))
    return out or None


def handle(msg, send, jobs):
    """Run one request. Never raises: every failure becomes an error reply."""
    req_id = msg.get("id")
    kind = msg.get("type")
    try:
        if kind == "hello":
            send({"id": req_id, "type": "hello", "version": VERSION, "tools": tools.tool_report(),
                  "downloads": str(validate.downloads_root()), "extension": _extension_on_disk()})
        elif kind == "probe":
            jobs.probe(req_id, validate.validate_url(msg.get("url")),
                       validate.validate_optional_url(msg.get("referer")), msg.get("cookies") is True)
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
                    validate.DEFAULT_FOLDER,
                    str(msg.get("site") or "")[:100] if msg.get("bySite") else None,
                    msg.get("playlist") is True)
            jobs.download(*args, items=_items(msg.get("items")), playlist_folder=msg.get("playlistFolder") is not False, cookies=msg.get("cookies") is True, native_mkv=msg.get("nativeMkv") is True)
        elif kind == "pause":
            jobs.pause(validate.validate_job_id(msg.get("id")))
        elif kind == "resume":
            jobs.resume(validate.validate_job_id(msg.get("id")))
        elif kind == "item":
            number = msg.get("index")
            if not isinstance(number, int) or isinstance(number, bool) or not 0 < number < 100000 or msg.get("action") not in ("skip", "retry"):
                return _bad(send, req_id, "bad item request")
            jobs.item_action(validate.validate_job_id(msg.get("id")), number, msg["action"])
        elif kind == "cancel":
            jobs.cancel(validate.validate_job_id(msg.get("id")))
        elif kind in ("open", "reveal"):
            path = validate.inside_downloads(msg.get("path"))
            if not path:
                return send({"id": req_id, "type": "error", "code": "gone",
                             "message": "That file is not in your Downloads folder any more."})
            osdep.open_path(path, kind == "reveal")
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
    serve(*osdep.binary_stdio())


if __name__ == "__main__":
    main()
