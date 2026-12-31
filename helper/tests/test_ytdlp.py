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
        self.assertTrue(y.summarize_info({"_type": "playlist", "entries": [{}, {}]})["playlist"])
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
        self.assertEqual(y.classify_error("Sign in to view this private video")[0], "login")
        # YouTube's robot check says "Sign in" too, but it is not a login or payment wall
        self.assertEqual(y.classify_error("ERROR: [youtube] x: Sign in to confirm you\u2019re not a bot. Use --cookies-from-browser")[0], "botcheck")
        self.assertEqual(y.classify_error("Use --cookies, --username and --password to provide account credentials. when logged-in")[0], "failed")
        self.assertEqual(y.classify_error("HTTP Error 403: Forbidden")[0], "blocked")
        self.assertEqual(y.classify_error("Unsupported URL: x")[0], "unsupported")
        self.assertEqual(y.classify_error("weird")[0], "failed")


if __name__ == "__main__":
    unittest.main()


class PlaylistAndFormatTests(unittest.TestCase):
    def test_playlist_download_numbers_files_in_a_folder(self):
        cmd = y.download_cmd("y", "https://a.com/list", mode="video", height=720, out_dir="/d", tmp_dir="/t",
                             base="My 50% list", done_file="/t/d", playlist=True)
        self.assertIn("--yes-playlist", cmd)
        self.assertIn("--ignore-errors", cmd)
        self.assertGreater(cmd.index("--yes-playlist"), cmd.index("--no-playlist"))  # the later flag wins
        self.assertIn("My 50%% list/%(playlist_index)03d - %(title).120B.%(ext)s", cmd)
        self.assertEqual(cmd[cmd.index("--playlist-end") + 1], str(y.PLAYLIST_MAX))

    def test_single_download_stays_single(self):
        cmd = y.download_cmd("y", "https://a.com/v", mode="video", height=None, out_dir="/d", tmp_dir="/t", base="b", done_file="/t/d")
        self.assertIn("--no-playlist", cmd)
        self.assertNotIn("--yes-playlist", cmd)

    def test_mkv_remuxes_without_reencoding(self):
        cmd = y.download_cmd("y", "https://a.com/v", mode="mkv", height=1080, out_dir="/d", tmp_dir="/t", base="b", done_file="/t/d")
        self.assertEqual(cmd[cmd.index("--remux-video") + 1], "mkv")
        self.assertEqual(cmd[cmd.index("--merge-output-format") + 1], "mkv")
        self.assertIn("bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b", cmd)
        self.assertNotIn("-x", cmd)

    def test_progress_carries_playlist_position(self):
        p = y.parse_progress("AVSP|10|100|NA|5|3|2|7")
        self.assertEqual((p["index"], p["count"]), (2, 7))
        self.assertNotIn("index", y.parse_progress("AVSP|10|100|NA|5|3|NA|NA"))
        self.assertNotIn("index", y.parse_progress("AVSP|10|100|NA|5|3|1|1"))  # one item is not a playlist
        self.assertEqual(y.parse_progress("AVSP|10|100|NA|5|3")["done"], 10.0)  # old short form still reads

    def test_progress_names_the_current_item(self):
        p = y.parse_progress("AVSP|10|100|NA|5|3|2|7|Part 2 | the sequel")
        self.assertEqual((p["index"], p["item"]), (2, "Part 2 | the sequel"))
        self.assertNotIn("item", y.parse_progress("AVSP|10|100|NA|5|3|2|7|NA"))

    def test_playlist_lists_every_video_with_its_number(self):
        s = y.summarize_info({"_type": "playlist", "title": "L", "playlist_count": 3, "entries": [
            {"title": "A", "url": "https://v.example/a", "duration": 60}, {"title": "B"}, {"title": "C", "url": "https://v.example/c", "duration": 30}]})
        self.assertEqual([(i["i"], i["u"]) for i in s["items"]], [(1, "https://v.example/a"), (3, "https://v.example/c")])
        self.assertEqual(s["total_duration"], 90)

    def test_sizes_follow_the_format(self):
        fmts = [{"vcodec": "avc1.64", "acodec": "none", "height": 1080, "filesize": 300, "tbr": 2000},
                {"vcodec": "vp09", "acodec": "none", "height": 1080, "filesize": 200, "tbr": 1500},
                {"vcodec": "none", "acodec": "mp4a", "filesize": 50}]
        s = y.summarize_info({"title": "t", "duration": 100, "formats": fmts})
        h = s["heights"][0]
        self.assertEqual((h["sizes"]["video"], h["sizes"]["mkv"]), (350, 250))  # MP4 takes H.264, MKV the smaller VP9
        self.assertFalse(h["estMkv"])

        self.assertEqual(s["audio_sizes"]["m4a"], 50)
        self.assertEqual(s["audio_sizes"]["mp3"], int(100 * 245000 / 8))

    def test_mkv_of_plain_h264_is_a_guess_of_the_converted_size(self):
        fmts = [{"vcodec": "avc1.64", "acodec": "none", "height": 720, "filesize": 1000}, {"vcodec": "none", "acodec": "mp4a", "filesize": 100}]
        h = y.summarize_info({"title": "t", "duration": 10, "formats": fmts})["heights"][0]
        self.assertEqual((h["sizes"]["video"], h["sizes"]["mkv"], h["estMkv"]), (1100, 550, True))

    def _h(self, fmts, **kw):
        return y.summarize_info(dict({"title": "t", "duration": 10, "formats": fmts}, **kw))["heights"][0]

    def test_h264_site_mkv_is_recoded_and_download_size_is_kept(self):
        h = self._h([{"vcodec": "avc1.64", "acodec": "none", "height": 720, "filesize": 1000, "ext": "mp4"}, {"vcodec": "none", "acodec": "mp4a", "filesize": 100, "ext": "m4a"}])
        self.assertEqual(h["kinds"], {"video": "original", "mkv": "recode"})
        self.assertEqual(h["dl"]["mkv"], 1100)  # the progress line counts what comes down, not the converted size
        self.assertEqual(h["sizes"]["mkv"], 550)

    def test_youtube_like_site_mp4_is_original_and_mkv_is_only_rewrapped(self):
        fmts = [{"vcodec": "avc1.64", "acodec": "none", "height": 1080, "filesize": 1000, "ext": "mp4"},
                {"vcodec": "vp09.00", "acodec": "none", "height": 1080, "filesize": 800, "ext": "webm"},
                {"vcodec": "none", "acodec": "mp4a.40", "filesize": 100, "ext": "m4a"}, {"vcodec": "none", "acodec": "opus", "filesize": 90, "ext": "webm"}]
        h = self._h(fmts)
        self.assertEqual(h["kinds"]["video"], "original")
        self.assertEqual(h["kinds"]["mkv"], "remux")  # VP9 in a new wrapper: same picture, nothing re-encoded
        self.assertEqual(h["sizes"]["mkv"], 900)

    def test_only_vp9_site_mp4_is_recoded_and_bigger(self):
        h = self._h([{"vcodec": "vp09.00", "acodec": "none", "height": 1080, "filesize": 1000, "ext": "webm"}, {"vcodec": "none", "acodec": "opus", "filesize": 100, "ext": "webm"}])
        self.assertEqual(h["kinds"]["video"], "recode")
        self.assertEqual((h["dl"]["video"], h["sizes"]["video"], h["est"]), (1100, 1650, True))

    def test_mp4_with_opus_sound_only_is_recoded(self):
        h = self._h([{"vcodec": "avc1.64", "acodec": "none", "height": 720, "filesize": 1000, "ext": "mp4"}, {"vcodec": "none", "acodec": "opus", "filesize": 100, "ext": "webm"}])
        self.assertEqual(h["kinds"]["video"], "recode")
        self.assertEqual(h["sizes"]["video"], 1100)  # video untouched, so no size guess

    def test_site_with_its_own_mkv_is_original(self):
        h = self._h([{"vcodec": "avc1.64", "acodec": "none", "height": 720, "filesize": 1000, "ext": "mkv"},
                     {"vcodec": "avc1.64", "acodec": "none", "height": 720, "filesize": 900, "ext": "mp4"}, {"vcodec": "none", "acodec": "mp4a", "filesize": 100}])
        self.assertEqual(h["kinds"], {"video": "original", "mkv": "original"})
        self.assertEqual(h["sizes"]["mkv"], 1100)  # its own size, no halving guess

    def test_audio_kinds(self):
        s = y.summarize_info({"title": "t", "duration": 10, "formats": [{"vcodec": "none", "acodec": "mp4a", "ext": "m4a", "abr": 128, "filesize": 5}]})
        self.assertEqual(s["audio_kinds"], {"m4a": "original", "mp3": "recode"})

    def test_guessed_total_is_marked(self):
        self.assertTrue(y.parse_progress("AVSP|10|NA|500|NA|NA")["est"])
        self.assertNotIn("est", y.parse_progress("AVSP|1000|4000|NA|250.5|12"))

    def test_native_mkv_is_asked_for_first(self):
        self.assertTrue(y.format_selector("mkv", 720, True).startswith("bv*[ext=mkv][height<=720]+ba/b[ext=mkv]"))
        self.assertEqual(y.format_selector("mkv", 720), y.format_selector("video", 720))

    def test_cookies_only_for_youtube_and_only_when_on(self):
        yt, other = "https://www.youtube.com/watch?v=x", "https://vimeo.com/1"
        self.assertEqual(y.cookie_args(yt, False), [])
        self.assertEqual(y.cookie_args(yt, True), ["--cookies-from-browser", "chrome"])
        self.assertEqual(y.cookie_args("https://youtu.be/x", True), ["--cookies-from-browser", "chrome"])
        self.assertEqual(y.cookie_args(other, True), [])
        self.assertEqual(y.cookie_args("https://notyoutube.com/x", True), [])
        self.assertEqual(y.cookie_args("https://youtube.com.evil.net/x", True), [])
        self.assertNotIn("--cookies-from-browser", y.probe_cmd("y", yt, None))
        self.assertIn("--cookies-from-browser", y.probe_cmd("y", yt, None, True))
        cmd = y.download_cmd("y", yt, mode="video", height=720, out_dir="/d", tmp_dir="/t", base="b", done_file="/t/d", cookies=True)
        self.assertLess(cmd.index("--cookies-from-browser"), cmd.index("--"))

    def test_keychain_trouble_is_its_own_message(self):
        self.assertEqual(y.classify_error("ERROR: could not find chrome cookies database")[0], "cookies")

    def test_empty_playlist_page_is_not_a_playlist(self):
        self.assertEqual(y.summarize_info({"_type": "playlist", "title": "recommended", "entries": []}), {"error": "unsupported"})

    def test_playlist_summary(self):
        s = y.summarize_info({"_type": "playlist", "title": "Mix", "playlist_count": 19, "extractor_key": "YoutubeTab",
                              "entries": [{"title": "A", "url": "https://v/a", "duration": 10, "thumbnails": [{"url": "https://i/x.jpg"}]}, {"title": "B", "url": "https://v/b"}]})
        self.assertTrue(s["playlist"])
        self.assertEqual((s["count"], s["title"], s["thumbnail"]), (19, "Mix", "https://i/x.jpg"))
        self.assertEqual(len(s["items"]), 2)

    def test_playlist_of_one_full_video_is_that_video(self):
        s = y.summarize_info({"_type": "playlist", "entries": [{"title": "Solo", "formats": [{"vcodec": "avc1", "acodec": "aac", "height": 720}]}]})
        self.assertNotIn("playlist", s)
        self.assertEqual(s["heights"][0]["h"], 720)

    def test_height_read_from_note_when_site_gives_none(self):
        s = y.summarize_info({"title": "t", "formats": [{"vcodec": "x", "acodec": "aac", "format_note": "1440p60"},
                                                         {"vcodec": "x", "acodec": "aac", "resolution": "1280x720"},
                                                         {"vcodec": "x", "acodec": "aac", "height": 360}]})
        self.assertEqual([q["h"] for q in s["heights"]], [1440, 720, 360])


class DrmSiteTests(unittest.TestCase):
    def test_known_locked_sites(self):
        for u in ["https://www.netflix.com/title/1", "https://www.disneyplus.com/video/x", "https://www.primevideo.com/detail/x",
                  "https://play.max.com/x", "https://tv.apple.com/show/x", "https://www.hulu.com/watch/x", "https://open.spotify.com/track/x"]:
            self.assertTrue(y.is_drm_site(u), u)

    def test_other_sites_and_lookalikes_are_not_blocked(self):
        for u in ["https://example.org/watch", "https://notnetflix.example.com/a", "https://vimeo.com/1", "https://www.youtube.com/watch?v=a",
                  "https://example.com/netflix.com/x", "", None, "not a url"]:
            self.assertFalse(y.is_drm_site(u), u)

    def test_plain_web_page_is_not_a_video(self):
        self.assertEqual(y.summarize_info({"extractor_key": "Generic", "title": "Watch X | Site", "formats": []}), {"error": "unsupported"})
        self.assertNotIn("error", y.summarize_info({"extractor_key": "Generic", "title": "clip", "url": "https://a.com/v.mp4", "ext": "mp4"}))
