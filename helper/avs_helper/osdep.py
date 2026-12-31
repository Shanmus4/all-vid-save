"""Everything that differs between macOS and Windows lives here, so the rest of the helper does not care which one it runs on."""
import os
import signal
import subprocess
import sys

WINDOWS = sys.platform == "win32"

MAC_SYSTEM_DIRS = ("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin")


def tool_dirs():
    """Folders searched for yt-dlp, ffmpeg and deno. Chrome starts the helper with a very small PATH."""
    if WINDOWS:
        local = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Local")
        # The first folder is where our installer puts the tools; the second is where winget links its programs.
        return (os.path.join(local, "AllVidSave", "bin"), os.path.join(local, "Microsoft", "WinGet", "Links"))
    # The first folder is where the Mac installer puts the tools; the rest are Homebrew and the system.
    return (os.path.expanduser("~/Library/Application Support/AllVidSave/bin"),) + MAC_SYSTEM_DIRS


def exe_names(name):
    return (name + ".exe", name) if WINDOWS else (name,)


def child_env():
    """Environment for yt-dlp and ffmpeg. Windows programs need the system variables, so it starts from the real ones."""
    if WINDOWS:
        env = dict(os.environ)
        env["PATH"] = os.pathsep.join(tool_dirs() + (env.get("PATH", ""),))
    else:
        env = {"PATH": os.pathsep.join(tool_dirs()), "HOME": os.path.expanduser("~"),
               "LANG": "en_US.UTF-8", "LC_ALL": "en_US.UTF-8"}
    env["PYTHONIOENCODING"] = "utf-8"
    env["NO_COLOR"] = "1"
    return env


def spawn_options():
    """Popen options that put a download in its own group, so Stop can end yt-dlp and the ffmpeg it started."""
    if WINDOWS:
        return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW}
    return {"start_new_session": True}


def hidden_options():
    """Options for short helper programs: no black console window on Windows."""
    return {"creationflags": subprocess.CREATE_NO_WINDOW} if WINDOWS else {}


def stop_group(proc, hard):
    """Stop the process and its children. hard=False asks nicely first (Mac), hard=True kills for good.
    Returns False when the process is already gone."""
    try:
        if WINDOWS:
            # taskkill /T walks the whole tree. A program without a window ignores the polite form, so it is always /F.
            cmd = ["taskkill", "/T", "/F", "/PID", str(proc.pid)]
            subprocess.run(cmd, capture_output=True, timeout=15, stdin=subprocess.DEVNULL, **hidden_options())
        else:
            os.killpg(proc.pid, signal.SIGKILL if hard else signal.SIGTERM)
        return True
    except (ProcessLookupError, PermissionError, OSError, subprocess.SubprocessError):
        return False


def open_command(path, reveal):
    """The command that opens a file (or shows it in its folder). None when the system uses a Python call instead."""
    if WINDOWS:
        return ["explorer", "/select,", str(path)] if reveal else None
    return ["/usr/bin/open"] + (["-R"] if reveal else []) + ["--", str(path)]


def open_path(path, reveal):
    cmd = open_command(path, reveal)
    if cmd is None:
        os.startfile(str(path))  # Windows only
        return
    # explorer reports exit code 1 even when it worked, so the result is not checked
    subprocess.run(cmd, timeout=20, stdin=subprocess.DEVNULL, **hidden_options())


def binary_stdio():
    """stdin and stdout as raw bytes. On Windows they must be switched out of text mode or the length prefix is damaged."""
    if WINDOWS:
        import msvcrt
        msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
        msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)
    return sys.stdin.buffer, sys.stdout.buffer
