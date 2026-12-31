"""Chrome native messaging framing: 4 byte length (native byte order) + UTF-8 JSON."""
import json
import struct
import threading

MAX_IN = 4 * 1024 * 1024      # we only ever receive small requests
MAX_OUT = 1000 * 1000         # Chrome drops host messages above 1 MB


class ProtocolError(Exception):
    """The other side broke the framing rules. The caller should stop."""


def _read_exact(stream, n):
    buf = b""
    while len(buf) < n:
        chunk = stream.read(n - len(buf))
        if not chunk:
            return None if not buf else buf  # short read means the pipe closed
        buf += chunk
    return buf


def read_message(stream):
    """Return one decoded message, or None when Chrome closed the pipe."""
    head = _read_exact(stream, 4)
    if head is None:
        return None
    if len(head) < 4:
        raise ProtocolError("truncated length prefix")
    (length,) = struct.unpack("=I", head)
    if length > MAX_IN:
        raise ProtocolError("message too large: %d" % length)
    body = _read_exact(stream, length) if length else b""
    if body is None or len(body) < length:
        raise ProtocolError("truncated message body")
    try:
        msg = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise ProtocolError("bad json: %s" % exc)
    if not isinstance(msg, dict):
        raise ProtocolError("message must be an object")
    return msg


class Writer:
    """Thread safe writer: several download threads share one pipe."""

    def __init__(self, stream):
        self._stream = stream
        self._lock = threading.Lock()

    def send(self, obj):
        data = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(data) > MAX_OUT:
            data = json.dumps(
                {"id": obj.get("id"), "type": "error", "code": "too_large",
                 "message": "Reply was too large to send."}
            ).encode("utf-8")
        with self._lock:
            self._stream.write(struct.pack("=I", len(data)) + data)
            self._stream.flush()
