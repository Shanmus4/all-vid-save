"""Talks to the helper the way Chrome does: through a real pipe, with length prefixes."""
import io
import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from avs_helper import framing

HELPER_DIR = str(Path(__file__).resolve().parent.parent)


def pack(obj):
    data = json.dumps(obj).encode()
    return struct.pack("=I", len(data)) + data


def unpack_all(raw):
    out, i = [], 0
    while i < len(raw):
        (n,) = struct.unpack("=I", raw[i:i + 4])
        out.append(json.loads(raw[i + 4:i + 4 + n]))
        i += 4 + n
    return out


class FramingTests(unittest.TestCase):
    def test_roundtrip(self):
        self.assertEqual(framing.read_message(io.BytesIO(pack({"a": "é"}))), {"a": "é"})

    def test_eof(self):
        self.assertIsNone(framing.read_message(io.BytesIO(b"")))

    def test_bad(self):
        for raw in (b"\x01\x00", struct.pack("=I", 10) + b"abc", pack([1])[:0] + struct.pack("=I", 2) + b"[]",
                    struct.pack("=I", framing.MAX_IN + 1), struct.pack("=I", 3) + b"{x}"):
            with self.assertRaises(framing.ProtocolError, msg=raw):
                framing.read_message(io.BytesIO(raw))

    def test_oversize_reply_replaced(self):
        buf = io.BytesIO()
        framing.Writer(buf).send({"id": "x", "pad": "a" * 1_100_000})
        msg = unpack_all(buf.getvalue())[0]
        self.assertEqual(msg["code"], "too_large")


class PipeTests(unittest.TestCase):
    def run_helper(self, messages):
        env = dict(os.environ, PYTHONPATH=HELPER_DIR, AVS_DOWNLOADS_ROOT=tempfile.mkdtemp())
        proc = subprocess.run([sys.executable, "-B", "-m", "avs_helper"], input=b"".join(pack(m) for m in messages),
                              capture_output=True, env=env, cwd=HELPER_DIR, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return unpack_all(proc.stdout)

    def test_hello(self):
        out = self.run_helper([{"id": "h1", "type": "hello"}])
        self.assertEqual(out[0]["type"], "hello")
        self.assertIn("ytdlp", out[0]["tools"])

    def test_hello_tells_which_extension_version_sits_next_to_the_helper(self):
        # from the repo the extension folder is next to helper/, the same layout the installers create
        out = self.run_helper([{"id": "h2", "type": "hello"}])
        self.assertRegex(out[0]["extension"]["version"], r"^\d+\.\d+\.\d+$")

    def test_bad_requests_get_errors_not_crashes(self):
        out = self.run_helper([
            {"id": "a", "type": "probe", "url": "file:///etc/passwd"},
            {"id": "b", "type": "nope"},
            {"id": "c", "type": "open", "path": "/etc/hosts"},
            {"id": "../d", "type": "download", "url": "https://example.com/x"},
            {"id": "e", "type": "download", "url": "https://example.com/x", "mode": "exe"},
        ])
        by_id = {m["id"]: m for m in out}
        self.assertEqual(len(out), 5)
        self.assertTrue(all(m["type"] == "error" for m in out))
        self.assertEqual(by_id["a"]["code"], "bad_request")
        self.assertEqual(by_id["c"]["code"], "gone")


if __name__ == "__main__":
    unittest.main()
