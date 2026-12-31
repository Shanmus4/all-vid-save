import unittest
from unittest import mock

from avs_helper import preview, validate


class PreviewCommands(unittest.TestCase):
    def test_find_cmd_is_safe_and_only_prints_an_address(self):
        cmd = preview.find_cmd("/x/yt-dlp", "https://example.org/v", "https://example.org/")
        self.assertIn("-g", cmd)
        self.assertIn("--ignore-config", cmd)
        self.assertIn("--no-exec", cmd)
        self.assertEqual(cmd[-2:], ["--", "https://example.org/v"])  # the address comes after "--"
        self.assertNotIn("--cookies-from-browser", cmd)

    def test_cut_cmd_limits_what_ffmpeg_may_open(self):
        cmd = preview.cut_cmd("/x/ffmpeg", "https://cdn.example.org/a.m3u8", "/tmp/a/clip.mp4", "https://example.org/")
        self.assertEqual(cmd[cmd.index("-protocol_whitelist") + 1], "http,https,tcp,tls,crypto")
        self.assertNotIn("file", cmd[cmd.index("-protocol_whitelist") + 1].split(","))
        self.assertIn("-an", cmd)  # silent
        self.assertEqual(cmd[cmd.index("-t") + 1], str(preview.CLIP_SECONDS))
        self.assertEqual(int(cmd[cmd.index("-fs") + 1]), preview.MAX_CLIP_BYTES)
        # the source must sit right after -i so nothing else can be read as an input
        self.assertEqual(cmd[cmd.index("-i") + 1], "https://cdn.example.org/a.m3u8")

    def test_first_address_rejects_local_and_odd_output(self):
        with mock.patch.object(validate, "_resolve", return_value=[]):
            self.assertIsNone(preview.first_address("file:///etc/passwd\n"))
            self.assertIsNone(preview.first_address("-i /etc/passwd\n"))
            self.assertIsNone(preview.first_address("http://127.0.0.1/a.mp4\n"))
            self.assertIsNone(preview.first_address("\n\n"))
            self.assertEqual(preview.first_address("\nhttps://93.184.216.34/a.mp4\nhttps://x"), "https://93.184.216.34/a.mp4")

    def test_missing_tools_give_an_error_not_a_crash(self):
        with mock.patch.object(preview.tools, "find_tool", return_value=None):
            clip, err = preview.make_clip("https://example.org/v", None)
        self.assertIsNone(clip)
        self.assertEqual(err[0], "no_ytdlp")


if __name__ == "__main__":
    unittest.main()
