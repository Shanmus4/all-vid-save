"""Jobs with a fake yt-dlp: no network, no real downloads."""
import os
import stat
import tempfile
import threading
import time
import unittest
from pathlib import Path

from avs_helper import jobs as jobs_mod, tools

FAKE = """#!/bin/sh
# Pretends to be yt-dlp: writes a half file where --no-part is absent, then hangs and ignores SIGTERM.
trap '' TERM
home=""; out=""
while [ $# -gt 0 ]; do
  case "$1" in
    -P) case "$2" in home:*) home="${2#home:}";; esac; shift;;
    -o) out="$2"; shift;;
  esac
  shift
done
name=$(printf '%s' "$out" | sed 's/%(ext)s/mp4/')
printf 'partial' > "$home/$name"
sleep 30
"""


class CancelTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AVS_DOWNLOADS_ROOT"] = self.tmp.name
        fake = Path(self.tmp.name) / "fake-ytdlp"
        fake.write_text(FAKE)
        fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
        self._orig = tools.find_tool
        tools.find_tool = lambda name: str(fake) if name == "yt-dlp" else self._orig(name)
        self._kill = jobs_mod.KILL_AFTER
        jobs_mod.KILL_AFTER = 0.4
        self.events = []
        self.jobs = jobs_mod.Jobs(self.events.append)

    def tearDown(self):
        tools.find_tool = self._orig
        jobs_mod.KILL_AFTER = self._kill
        os.environ.pop("AVS_DOWNLOADS_ROOT", None)
        self.tmp.cleanup()

    def _wait_for(self, kind, timeout=10):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if any(e.get("type") == kind for e in self.events):
                return True
            time.sleep(0.05)
        return False

    def test_cancel_kills_a_stubborn_process_and_removes_the_half_file(self):
        t = threading.Thread(target=self.jobs.download, args=(
            "job1", "https://example.com/v", None, "video", None, "My clip", "AllVidSave", None))
        t.start()
        target = Path(self.tmp.name) / "AllVidSave" / "My clip.mp4"
        end = time.monotonic() + 5
        while not target.exists() and time.monotonic() < end:
            time.sleep(0.05)
        self.assertTrue(target.exists(), "fake tool should have started writing")
        self.jobs.cancel("job1")
        t.join(timeout=10)
        self.assertFalse(t.is_alive(), "SIGTERM is ignored, so only the hard kill can end this")
        self.assertTrue(self._wait_for("cancelled"))
        self.assertFalse(target.exists(), "half file must be removed")
        left = [p.name for p in (Path(self.tmp.name) / "AllVidSave").iterdir()]
        self.assertEqual(left, [])


if __name__ == "__main__":
    unittest.main()
