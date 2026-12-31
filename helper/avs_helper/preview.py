"""A few seconds of a video as a tiny silent clip, for the hover preview in the popup.

Two steps: yt-dlp finds the stream's direct address, ffmpeg reads the first seconds of it and writes a small
mp4 into a temporary folder. The clip goes back to the extension inside the reply (Chrome allows 1 MB).
Nothing is written to Downloads.
"""
import base64
import shutil
import subprocess
import tempfile
from pathlib import Path

from . import osdep, tools, validate, ytdlp

CLIP_SECONDS = 10
MAX_CLIP_BYTES = 480 * 1000   # base64 adds a third, and the whole reply must stay under 1 MB
FIND_TIMEOUT = 45
CUT_TIMEOUT = 45
# ffmpeg may only open web addresses: a playlist must not be able to point it at a local file.
PROTOCOLS = "http,https,tcp,tls,crypto"


def find_cmd(exe, url, referer=None):
    """yt-dlp prints the direct address of a small video-only stream, then does nothing else."""
    cmd = [exe] + ytdlp.BASE_ARGS + ["-g", "-f", "bv*[height<=480]/bv*/b"]
    if referer:
        cmd += ["--referer", referer]
    return cmd + ["--", url]


def cut_cmd(ffmpeg, source, out_file, referer=None):
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", PROTOCOLS]
    if referer:
        cmd += ["-headers", "Referer: %s\r\n" % referer]
    return cmd + [
        "-i", source, "-t", str(CLIP_SECONDS), "-an", "-vf", "scale=-2:180,fps=12",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "36", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", "-fs", str(MAX_CLIP_BYTES), "-y", str(out_file),
    ]


def first_address(stdout_text):
    """The first printed line that is a safe web address, or None."""
    for line in stdout_text.splitlines():
        line = line.strip()
        if line:
            try:
                return validate.validate_url(line)
            except validate.InvalidInput:
                return None
    return None


def make_clip(url, referer):
    """Returns (data_url, None) or (None, (code, message))."""
    exe, ffmpeg = tools.find_tool("yt-dlp"), tools.find_tool("ffmpeg")
    if not exe or not ffmpeg:
        return None, ("no_ytdlp", "yt-dlp or ffmpeg was not found on this Mac.")
    tmp = Path(tempfile.mkdtemp(prefix="avs-preview-"))
    try:
        try:
            found = subprocess.run(find_cmd(exe, url, referer), capture_output=True, timeout=FIND_TIMEOUT,
                                   env=tools.tool_env(), stdin=subprocess.DEVNULL, **osdep.hidden_options())
        except subprocess.TimeoutExpired:
            return None, ("network", "The site took too long to answer.")
        if found.returncode != 0:
            code, msg = ytdlp.classify_error(found.stderr.decode("utf-8", "replace")[-1500:])
            return None, (code, msg)
        source = first_address(found.stdout.decode("utf-8", "replace"))
        if not source:
            return None, ("unsupported", "No preview is available for this video.")
        out_file = tmp / "clip.mp4"
        try:
            cut = subprocess.run(cut_cmd(ffmpeg, source, out_file, referer), capture_output=True, timeout=CUT_TIMEOUT,
                                 env=tools.tool_env(), stdin=subprocess.DEVNULL, **osdep.hidden_options())
        except subprocess.TimeoutExpired:
            return None, ("network", "The preview took too long.")
        if cut.returncode != 0 or not out_file.is_file() or out_file.stat().st_size < 1000:
            return None, ("failed", "No preview is available for this video.")
        data = out_file.read_bytes()
        if len(data) > MAX_CLIP_BYTES + 20000:
            return None, ("failed", "The preview came out too large.")
        return "data:video/mp4;base64," + base64.b64encode(data).decode("ascii"), None
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
