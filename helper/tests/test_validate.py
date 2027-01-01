import os
import tempfile
import unittest
from pathlib import Path

from avs_helper import validate as v


class UrlTests(unittest.TestCase):
    def test_accepts_https(self):
        self.assertEqual(v.validate_url("https://example.com/a.mp4?x=1"), "https://example.com/a.mp4?x=1")

    def test_rejects_bad(self):
        for bad in ["", None, 5, "file:///etc/passwd", "javascript:alert(1)", "ftp://x.com/a",
                    "--exec=rm", "-o /tmp/x", "https://", "https://exa mple.com", " https://a.com",
                    "https://a.com/\nx", "http://localhost/a", "http://127.0.0.1/a",
                    "http://10.0.0.5/a", "http://192.168.1.1/a", "http://[::1]/a",
                    "http://169.254.169.254/", "http://printer.local/a", "https://" + "a" * 5000]:
            with self.assertRaises(v.InvalidInput, msg=repr(bad)):
                v.validate_url(bad)

    def test_rejects_odd_local_spellings(self):
        for bad in ["http://127.1/a", "http://2130706433/a", "http://0x7f.0.0.1/a", "http://0/a",
                    "http://localhost./a", "http://100.64.0.1/a", "http://[::ffff:127.0.0.1]/a",
                    "http://017700000001/a", "http://foo.localhost./a"]:
            with self.assertRaises(v.InvalidInput, msg=repr(bad)):
                v.validate_url(bad)

    def test_rejects_name_that_resolves_to_private_address(self):
        old = v._resolve
        try:
            v._resolve = lambda host: ["10.1.2.3"]
            with self.assertRaises(v.InvalidInput):
                v.validate_url("https://sneaky.example.com/a")
            v._resolve = lambda host: ["93.184.216.34", "127.0.0.1"]
            with self.assertRaises(v.InvalidInput):
                v.validate_url("https://mixed.example.com/a")
            v._resolve = lambda host: ["93.184.216.34"]
            self.assertEqual(v.validate_url("https://ok.example.com/a"), "https://ok.example.com/a")
            v._resolve = lambda host: []  # lookup failed: the download will fail on its own
            self.assertEqual(v.validate_url("https://nx.example.com/a"), "https://nx.example.com/a")
        finally:
            v._resolve = old

    def test_optional(self):
        self.assertIsNone(v.validate_optional_url(None))
        self.assertIsNone(v.validate_optional_url(""))


class NameTests(unittest.TestCase):
    def test_strips_bad_chars(self):
        self.assertEqual(v.clean_name('a/b\\c:d*e?"f<g>h|i', "x"), "a b c d e f g h i")

    def test_no_dot_prefix_or_traversal(self):
        self.assertEqual(v.clean_name("../../etc", "x"), "etc")
        self.assertEqual(v.clean_name("...", "fallback"), "fallback")

    def test_fallback_and_type(self):
        self.assertEqual(v.clean_name("", "video"), "video")
        self.assertEqual(v.clean_name(None, "video"), "video")

    def test_long_unicode_cut_on_character(self):
        out = v.clean_name("日本語" * 100, "x")
        self.assertLessEqual(len(out.encode()), 150)
        out.encode("utf-8")  # still valid

    def test_site(self):
        self.assertEqual(v.clean_site("WWW.Example.com/../x"), "www.example.com.x")
        self.assertEqual(v.clean_site(""), "other")


class PathTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["AVS_DOWNLOADS_ROOT"] = self.tmp.name

    def tearDown(self):
        os.environ.pop("AVS_DOWNLOADS_ROOT", None)
        self.tmp.cleanup()

    def test_resolve_inside(self):
        d = v.resolve_dir("My Videos", "site.com")
        self.assertTrue(str(d).startswith(str(Path(self.tmp.name).resolve())))
        self.assertTrue(d.is_dir())

    def test_folder_traversal_neutralised(self):
        d = v.resolve_dir("../../outside")
        self.assertIn(Path(self.tmp.name).resolve(), d.parents)

    def test_symlink_escape_blocked(self):
        outside = tempfile.TemporaryDirectory()
        os.symlink(outside.name, os.path.join(self.tmp.name, "AllVidSave"))
        with self.assertRaises(v.InvalidInput):
            v.resolve_dir("AllVidSave")
        outside.cleanup()

    def test_inside_downloads(self):
        f = Path(self.tmp.name) / "a.mp4"
        f.write_bytes(b"x")
        self.assertIsNotNone(v.inside_downloads(str(f)))
        self.assertIsNone(v.inside_downloads("/etc/hosts"))
        self.assertIsNone(v.inside_downloads(str(Path(self.tmp.name) / ".." / "x")))
        self.assertIsNone(v.inside_downloads(str(Path(self.tmp.name) / "missing.mp4")))
        self.assertIsNone(v.inside_downloads(None))

    def test_only_media_files_can_be_opened(self):
        for name, ok in [("a.mp4", True), ("a.MP3", True), ("a.m4a", True), ("a.webm", True), ("a.mkv", True),
                         ("a.command", False), ("a.app", False), ("a", False), ("a.sh", False)]:
            f = Path(self.tmp.name) / "AllVidSave" / name
            f.parent.mkdir(exist_ok=True)
            f.write_bytes(b"x")
            self.assertEqual(v.inside_downloads(str(f)) is not None, ok, name)

    def test_unique_base_for_a_playlist_without_its_own_folder(self):
        with tempfile.TemporaryDirectory() as t:
            d = Path(t)
            self.assertEqual(v.unique_base(d, "Mix", numbered=True), "Mix")
            (d / "Mix - 001 - One.mp4").write_bytes(b"x")
            self.assertEqual(v.unique_base(d, "Mix", numbered=True), "Mix (2)")

    def test_unique_base(self):
        d = Path(self.tmp.name)
        self.assertEqual(v.unique_base(d, "clip"), "clip")
        (d / "clip.mp4").write_bytes(b"x")
        self.assertEqual(v.unique_base(d, "clip"), "clip (2)")
        (d / "clip (2).mp3").write_bytes(b"x")
        self.assertEqual(v.unique_base(d, "clip"), "clip (3)")


class MiscTests(unittest.TestCase):
    def test_mode_height_id(self):
        self.assertEqual(v.validate_mode("mp3"), "mp3")
        with self.assertRaises(v.InvalidInput):
            v.validate_mode("exe")
        self.assertIsNone(v.validate_height(None))
        self.assertEqual(v.validate_height(1080), 1080)
        for bad in (True, "1080", 5, 99999, 1.5):
            with self.assertRaises(v.InvalidInput):
                v.validate_height(bad)
        with self.assertRaises(v.InvalidInput):
            v.validate_job_id("../x")
        self.assertEqual(v.validate_job_id("j_1-a"), "j_1-a")


if __name__ == "__main__":
    unittest.main()
