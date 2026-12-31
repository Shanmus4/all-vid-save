"""The Mac and Windows differences, tested on any machine by pretending to be the other one."""
import os
import subprocess
import sys
import unittest
from unittest import mock

from avs_helper import osdep, validate


class PlatformChoices(unittest.TestCase):
    def test_mac_uses_homebrew_folders_and_a_small_environment(self):
        with mock.patch.object(osdep, "WINDOWS", False):
            self.assertIn("/opt/homebrew/bin", osdep.tool_dirs())
            self.assertTrue(osdep.tool_dirs()[0].endswith("Application Support/AllVidSave/bin"))
            env = osdep.child_env()
            self.assertEqual(env["PATH"], ":".join(osdep.tool_dirs()))
            self.assertEqual(osdep.exe_names("ffmpeg"), ("ffmpeg",))
            self.assertEqual(osdep.spawn_options(), {"start_new_session": True})

    def test_windows_looks_in_the_installer_folder_first_and_keeps_system_variables(self):
        fake = {"LOCALAPPDATA": r"C:\Users\me\AppData\Local", "SystemRoot": r"C:\Windows", "PATH": r"C:\Windows\system32"}
        with mock.patch.object(osdep, "WINDOWS", True), mock.patch.dict(os.environ, fake, clear=True):
            dirs = osdep.tool_dirs()
            self.assertTrue(dirs[0].endswith(os.path.join("AllVidSave", "bin")))
            env = osdep.child_env()
            self.assertEqual(env["SystemRoot"], r"C:\Windows")
            self.assertTrue(env["PATH"].startswith(dirs[0]))
            self.assertTrue(env["PATH"].endswith(r"C:\Windows\system32"))
            self.assertEqual(osdep.exe_names("yt-dlp"), ("yt-dlp.exe", "yt-dlp"))

    def test_open_commands(self):
        with mock.patch.object(osdep, "WINDOWS", False):
            self.assertEqual(osdep.open_command("/a/b.mp4", True), ["/usr/bin/open", "-R", "--", "/a/b.mp4"])
            self.assertEqual(osdep.open_command("/a/b.mp4", False), ["/usr/bin/open", "--", "/a/b.mp4"])
        with mock.patch.object(osdep, "WINDOWS", True):
            self.assertEqual(osdep.open_command(r"C:\v\b.mp4", True), ["explorer", "/select,", r"C:\v\b.mp4"])
            self.assertIsNone(osdep.open_command(r"C:\v\b.mp4", False))  # opened with os.startfile instead

    def test_windows_stop_uses_taskkill_for_the_whole_tree(self):
        proc = mock.Mock(pid=4242)
        with mock.patch.object(osdep, "WINDOWS", True), mock.patch.object(osdep.subprocess, "run") as run, \
                mock.patch.object(osdep.subprocess, "CREATE_NO_WINDOW", 0x08000000, create=True):
            self.assertTrue(osdep.stop_group(proc, hard=False))
            self.assertEqual(run.call_args[0][0], ["taskkill", "/T", "/F", "/PID", "4242"])
            osdep.stop_group(proc, hard=True)
            self.assertEqual(run.call_args[0][0], ["taskkill", "/T", "/F", "/PID", "4242"])

    def test_stop_reports_a_process_that_is_already_gone(self):
        proc = mock.Mock(pid=99999999)
        with mock.patch.object(osdep, "WINDOWS", False), mock.patch.object(osdep.os, "killpg", side_effect=ProcessLookupError):
            self.assertFalse(osdep.stop_group(proc, hard=False))

    @unittest.skipIf(sys.platform == "win32", "uses a Unix shell")
    def test_stop_ends_a_real_group_on_this_machine(self):
        proc = subprocess.Popen(["sleep", "30"], **osdep.spawn_options())
        self.assertTrue(osdep.stop_group(proc, hard=False))
        proc.wait(timeout=5)
        self.assertIsNotNone(proc.poll())


class WindowsFileNames(unittest.TestCase):
    def test_reserved_names_and_trailing_dots(self):
        self.assertEqual(validate.clean_name("CON", "x"), "_CON")
        self.assertEqual(validate.clean_name("nul.txt", "x"), "_nul.txt")
        self.assertEqual(validate.clean_name("lpt1", "x"), "_lpt1")
        self.assertEqual(validate.clean_name("Concert", "x"), "Concert")
        self.assertEqual(validate.clean_name("Movie. ", "x"), "Movie")
        self.assertEqual(validate.clean_name("a" * 140 + "é" + ".", "x").endswith("."), False)


if __name__ == "__main__":
    unittest.main()
