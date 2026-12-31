"""Find yt-dlp, ffmpeg and friends. Chrome starts us with a very small PATH."""
import os
import shutil
import subprocess

SEARCH_DIRS = ("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin")


def find_tool(name):
    for d in SEARCH_DIRS:
        path = os.path.join(d, name)
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return shutil.which(name)


def tool_env():
    """Environment for child programs: yt-dlp must also find ffmpeg and deno."""
    env = {
        "PATH": ":".join(SEARCH_DIRS),
        "HOME": os.path.expanduser("~"),
        "LANG": "en_US.UTF-8",
        "LC_ALL": "en_US.UTF-8",
        "PYTHONIOENCODING": "utf-8",
        "NO_COLOR": "1",
    }
    return env


def version_of(path, flag="--version"):
    if not path:
        return None
    try:
        out = subprocess.run([path, flag], capture_output=True, timeout=15, env=tool_env())
        text = out.stdout.decode("utf-8", "replace").strip().splitlines()
        return text[0][:80] if text else None
    except (OSError, subprocess.SubprocessError):
        return None


def tool_report():
    yt, ff = find_tool("yt-dlp"), find_tool("ffmpeg")
    return {
        "ytdlp": {"path": yt, "version": version_of(yt)},
        "ffmpeg": {"path": ff, "version": version_of(ff, "-version")},
    }
