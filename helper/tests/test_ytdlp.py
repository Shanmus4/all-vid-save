import unittest

from avs_helper import ytdlp as y


class CmdTests(unittest.TestCase):
    def test_download_cmd_is_safe(self):
        cmd = y.download_cmd("/x/yt-dlp", "https://a.com/v", mode="video", height=1080, out_dir="/d",
                             tmp_dir="/t", base="50% off", done_file="/t/done", referer="https://a.com/")
        self.assertEqual(cmd[-2:], ["--", "https://a.com/v"])
        self.assertIn("--ignore-config", cmd)
        self.assertIn("--no-exec", cmd)
        self.assertIn("--no-playlist", cmd)
        self.assertNotIn("--cookies-from-browser", cmd)
        self.assertIn("50%% off.%(ext)s", cmd)  # a % in a title must not break the template
        self.assertIn("bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b", cmd)

    def test_audio_cmd(self):
        cmd = y.download_cmd("y", "https://a.com/v", mode="mp3", height=None, out_dir="/d", tmp_dir="/t",
                             base="b", done_file="/t/d")
        self.assertIn("-x", cmd)
        self.assertEqual(cmd[cmd.index("--audio-format") + 1], "mp3")
        self.assertNotIn("--merge-output-format", cmd)

    def test_probe_cmd(self):
        cmd = y.probe_cmd("y", "https://a.com/v", None)
        self.assertEqual(cmd[-2:], ["--", "https://a.com/v"])
        self.assertIn("-J", cmd)


class ProgressTests(unittest.TestCase):
    def test_parse(self):
        p = y.parse_progress("AVSP|1000|4000|NA|250.5|12")
        self.assertEqual(p, {"phase": "download", "done": 1000.0, "total": 4000.0, "speed": 250.5, "eta": 12.0})

    def test_estimate_used_when_total_missing(self):
        p = y.parse_progress("AVSP|10|NA|500|NA|NA")
        self.assertEqual(p["total"], 500.0)
        self.assertIsNone(p["speed"])

    def test_convert_and_noise(self):
        self.assertEqual(y.parse_progress("AVSQ|FFmpegMerger")["phase"], "convert")
        self.assertIsNone(y.parse_progress("[download] 5%"))
        self.assertIsNone(y.parse_progress("AVSP|x|y"))


class InfoTests(unittest.TestCase):
    def test_summary_heights(self):
        info = {"title": "T", "duration": 61, "thumbnail": "https://a/t.jpg", "extractor_key": "Generic",
                "formats": [
                    {"vcodec": "avc1", "acodec": "none", "height": 1080, "filesize": 1000},
                    {"vcodec": "avc1", "acodec": "none", "height": 720, "filesize": 500},
                    {"vcodec": "avc1", "acodec": "none", "height": 720, "filesize": 900},
                    {"vcodec": "none", "acodec": "mp4a", "filesize": 100},
                    {"vcodec": "none", "acodec": "none", "height": None}]}
        s = y.summarize_info(info)
        self.assertEqual([h["h"] for h in s["heights"]], [1080, 720])
        self.assertEqual(s["heights"][0]["size"], 1100)
        self.assertEqual(s["heights"][1]["size"], 1000)
        self.assertTrue(s["has_video"] and s["has_audio"] and not s["drm"])

    def test_drm(self):
        s = y.summarize_info({"formats": [{"vcodec": "avc1", "acodec": "aac", "height": 720, "has_drm": True}]})
        self.assertTrue(s["drm"])
        self.assertEqual(s["heights"], [])

    def test_playlist(self):
        self.assertEqual(y.summarize_info({"_type": "playlist", "entries": [{}, {}]}), {"error": "playlist"})
        one = y.summarize_info({"_type": "playlist", "entries": [{"title": "A", "formats": []}]})
        self.assertEqual(one["title"], "A")

    def test_bad_thumbnail_and_garbage(self):
        self.assertIsNone(y.summarize_info({"thumbnail": "javascript:x"})["thumbnail"])
        self.assertEqual(y.summarize_info("x"), {"error": "unreadable"})

    def test_plain_file_with_unknown_codecs(self):
        s = y.summarize_info({"title": "clip", "ext": "mp4", "formats": [{"ext": "mp4", "format_id": "mp4"}]})
        self.assertTrue(s["has_video"])
        self.assertIsNone(s["has_audio"])
        self.assertEqual(s["heights"], [])

    def test_no_audio_message(self):
        self.assertEqual(y.classify_error("WARNING: unable to obtain file audio codec with ffprobe")[0], "noaudio")

    def test_errors(self):
        self.assertEqual(y.classify_error("ERROR: This video is DRM protected")[0], "drm")
        self.assertEqual(y.classify_error("Sign in to confirm")[0], "login")
        self.assertEqual(y.classify_error("HTTP Error 403: Forbidden")[0], "blocked")
        self.assertEqual(y.classify_error("Unsupported URL: x")[0], "unsupported")
        self.assertEqual(y.classify_error("weird")[0], "failed")


if __name__ == "__main__":
    unittest.main()
