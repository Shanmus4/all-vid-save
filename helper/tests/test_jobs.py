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


# A fake yt-dlp that really "downloads" for about a second, prints progress, then writes the file and reports it.
SLOW = """#!/bin/sh
home=""; out=""; rep=""
while [ $# -gt 0 ]; do
  case "$1" in
    -P) case "$2" in home:*) home="${2#home:}";; esac; shift;;
    -o) out="$2"; shift;;
    --print-to-file) rep="$3"; shift; shift;;
  esac
  shift
done
n=0
while [ $n -lt 10 ]; do
  echo "AVSP|$((n*10))|100|NA|5|1"
  sleep 0.1
  n=$((n+1))
done
name=$(printf '%s' "$out" | sed 's/%(ext)s/mp4/')
mkdir -p "$(dirname "$home/$name")"
printf 'data' > "$home/$name"
echo "$home/$name" >> "$rep"
"""


class PauseSkipTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AVS_DOWNLOADS_ROOT"] = self.tmp.name
        fake = Path(self.tmp.name) / "fake-ytdlp"
        fake.write_text(SLOW)
        fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
        self._orig = tools.find_tool
        tools.find_tool = lambda name: str(fake) if name == "yt-dlp" else self._orig(name)
        self.events = []
        self.jobs = jobs_mod.Jobs(self.events.append)

    def tearDown(self):
        tools.find_tool = self._orig
        os.environ.pop("AVS_DOWNLOADS_ROOT", None)
        self.tmp.cleanup()

    def _wait_for(self, kind, timeout=10, **match):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if any(e.get("type") == kind and all(e.get(k) == v for k, v in match.items()) for e in self.events):
                return True
            time.sleep(0.05)
        return False

    def _start(self, *args, **kw):
        t = threading.Thread(target=self.jobs.download, args=args, kwargs=kw)
        t.start()
        return t

    def test_pause_stops_the_work_and_resume_finishes_it(self):
        t = self._start("p1", "https://example.com/v", None, "video", None, "Clip", "AllVidSave", None)
        self.assertTrue(self._wait_for("progress"))
        self.jobs.pause("p1")
        self.assertTrue(self._wait_for("paused"))
        count = len(self.events)
        time.sleep(0.6)
        self.assertEqual(len(self.events), count, "nothing may run or report while paused")
        self.assertFalse(any(e.get("type") == "done" for e in self.events))
        self.jobs.resume("p1")
        self.assertTrue(self._wait_for("done"))
        t.join(timeout=5)
        self.assertTrue(any(e.get("type") == "resumed" for e in self.events))

    def test_cancel_while_paused_ends_the_job(self):
        t = self._start("p2", "https://example.com/v", None, "video", None, "Clip", "AllVidSave", None)
        self.assertTrue(self._wait_for("progress"))
        self.jobs.pause("p2")
        self.assertTrue(self._wait_for("paused"))
        self.jobs.cancel("p2")
        self.assertTrue(self._wait_for("cancelled"))
        t.join(timeout=5)
        self.assertFalse(t.is_alive())

    def test_playlist_runs_one_video_at_a_time_and_a_skip_leaves_one_out(self):
        items = [(1, "One", "https://example.com/1"), (2, "Two", "https://example.com/2"), (3, "Three", "https://example.com/3")]
        t = self._start("p3", "https://example.com/list", None, "video", None, "My list", "AllVidSave", None, True, items=items)
        self.assertTrue(self._wait_for("item", index=1, state="running"))
        self.jobs.item_action("p3", 2, "skip")  # not started yet: it is simply left out
        self.assertTrue(self._wait_for("item", index=1, state="done"))
        self.assertTrue(self._wait_for("item", index=3, state="running"))
        self.jobs.item_action("p3", 3, "skip")  # running: stopped and left out
        self.assertTrue(self._wait_for("item", index=3, state="skipped"))
        self.assertTrue(self._wait_for("done"))
        t.join(timeout=5)
        done = [e for e in self.events if e.get("type") == "done"][0]
        self.assertEqual(done["count"], 1)
        folder = Path(self.tmp.name) / "AllVidSave" / "My list"
        self.assertEqual([p.name for p in folder.iterdir()], ["001 - One.mp4"])

    def test_playlist_without_its_own_folder_numbers_files_in_the_site_folder(self):
        items = [(1, "One", "https://example.com/1"), (2, "Two", "https://example.com/2")]
        t = self._start("p5", "https://example.com/list", None, "video", None, "Mix", "AllVidSave", None, True, items=items, playlist_folder=False)
        self.assertTrue(self._wait_for("done"))
        t.join(timeout=5)
        names = sorted(p.name for p in (Path(self.tmp.name) / "AllVidSave").iterdir() if p.is_file())
        self.assertEqual(names, ["Mix - 001 - One.mp4", "Mix - 002 - Two.mp4"])
        self.assertEqual([e for e in self.events if e.get("type") == "done"][0]["count"], 2)

    def test_playlist_shows_the_video_it_is_on(self):
        items = [(1, "One", "https://example.com/1")]
        t = self._start("p4", "https://example.com/list", None, "video", None, "L", "AllVidSave", None, True, items=items)
        self.assertTrue(self._wait_for("done"))
        t.join(timeout=5)
        prog = [e for e in self.events if e.get("type") == "progress"]
        self.assertTrue(prog and all(e["index"] == 1 and e["item"] == "One" for e in prog))


class ShrinkTests(unittest.TestCase):
    """MKV converts H.264 to HEVC and keeps the file when that does not help. Needs the real ffmpeg, no network."""

    def setUp(self):
        self.ffmpeg, self.ffprobe = tools.find_tool("ffmpeg"), tools.find_tool("ffprobe")
        if not self.ffmpeg or not self.ffprobe:
            self.skipTest("ffmpeg not installed")
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.jobs = jobs_mod.Jobs(lambda m: None)

    def tearDown(self):
        self.tmp.cleanup()

    def _clip(self, name, codec):
        out = self.dir / name
        import subprocess
        subprocess.run([self.ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=4",
                        "-c:v", codec, "-pix_fmt", "yuv420p", str(out)], check=True)
        return out

    def _codec(self, path):
        import subprocess
        r = subprocess.run([self.ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "default=nw=1:nk=1", str(path)], capture_output=True)
        return r.stdout.decode().strip()

    def test_h264_becomes_smaller_hevc(self):
        clip = self._clip("a.mkv", "libx264")
        before = clip.stat().st_size
        self.assertEqual(self.jobs._recode("s1", jobs_mod._Unit(), clip, self.dir, "mkv"), "ok")
        self.assertEqual(self._codec(clip), "hevc")
        self.assertLess(clip.stat().st_size, before)
        self.assertEqual([p.name for p in self.dir.iterdir()], ["a.mkv"], "no temp file may be left")

    def test_other_codecs_are_left_alone(self):
        clip = self._clip("b.mkv", "mpeg2video")
        before = clip.read_bytes()
        self.jobs._recode("s2", jobs_mod._Unit(), clip, self.dir, "mkv")
        self.assertEqual(clip.read_bytes(), before)

    def test_mp4_from_vp9_becomes_h264_with_aac(self):
        import subprocess
        src = self.dir / "v.mp4"
        subprocess.run([self.ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=2",
                        "-f", "lavfi", "-i", "sine=duration=2", "-c:v", "libvpx-vp9", "-c:a", "libopus", "-f", "matroska", str(src)], check=True)
        self.assertEqual(self.jobs._recode("m1", jobs_mod._Unit(), src, self.dir, "video"), "ok")
        self.assertEqual(self._codec(src), "h264")
        r = subprocess.run([self.ffprobe, "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name", "-of", "default=nw=1:nk=1", str(src)], capture_output=True)
        self.assertEqual(r.stdout.decode().strip(), "aac")
        self.assertEqual([p.name for p in self.dir.iterdir()], ["v.mp4"], "no temp file may be left")

    def test_mp4_that_is_already_h264_is_untouched(self):
        clip = self._clip("c.mp4", "libx264")
        before = clip.read_bytes()
        self.jobs._recode("m2", jobs_mod._Unit(), clip, self.dir, "video")
        self.assertEqual(clip.read_bytes(), before)

    def test_a_native_hevc_mkv_is_untouched(self):
        clip = self._clip("d.mkv", "libx265")
        before = clip.read_bytes()
        self.jobs._recode("m3", jobs_mod._Unit(), clip, self.dir, "mkv")
        self.assertEqual(clip.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
