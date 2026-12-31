"""Build yt-dlp commands and read what it says. Pure functions, easy to test.

Safety: arguments are always a list (never a shell), `--` comes before the address,
the user's own yt-dlp config is ignored, no cookies, and no `--exec`.
"""
import re

PROGRESS_PREFIX = "AVSP"
POST_PREFIX = "AVSQ"
_NUM = r"(?:\d+(?:\.\d+)?|NA)"
_PROGRESS_RE = re.compile(r"^%s\|(%s)\|(%s)\|(%s)\|(%s)\|(%s)$" % ((PROGRESS_PREFIX,) + (_NUM,) * 5))

BASE_ARGS = [
    "--ignore-config", "--no-exec", "--no-playlist", "--no-warnings",
    "--no-colors", "--no-cache-dir", "--socket-timeout", "30", "--retries", "5",
    "--fragment-retries", "5", "--no-part", "--no-mtime",
]


def probe_cmd(ytdlp, url, referer=None):
    cmd = [ytdlp] + BASE_ARGS + ["-J", "--skip-download"]
    if referer:
        cmd += ["--referer", referer]
    return cmd + ["--", url]


def format_selector(mode, height):
    if mode in ("mp3", "m4a"):
        return "bestaudio/best"
    cap = "[height<=%d]" % height if height else ""
    return "bv*%s+ba/b%s/bv*+ba/b" % (cap, cap)


def download_cmd(ytdlp, url, *, mode, height, out_dir, tmp_dir, base, done_file, referer=None):
    out_tpl = base.replace("%", "%%") + ".%(ext)s"
    cmd = [ytdlp] + BASE_ARGS + [
        "--newline", "--match-filters", "!is_live",
        "-P", "home:" + str(out_dir), "-P", "temp:" + str(tmp_dir),
        "-o", out_tpl,
        "-f", format_selector(mode, height),
        "--progress-template",
        "download:%s|%%(progress.downloaded_bytes)s|%%(progress.total_bytes)s|"
        "%%(progress.total_bytes_estimate)s|%%(progress.speed)s|%%(progress.eta)s" % PROGRESS_PREFIX,
        "--progress-template", "postprocess:%s|%%(progress.postprocessor)s" % POST_PREFIX,
        "--print-to-file", "after_move:%(filepath)s", str(done_file),
    ]
    if mode == "video":
        cmd += ["-S", "res,vcodec:h264,acodec:aac", "--merge-output-format", "mp4"]
    else:
        cmd += ["-x", "--audio-format", mode, "--audio-quality", "0"]
    if referer:
        cmd += ["--referer", referer]
    return cmd + ["--", url]


def _num(text):
    return None if text == "NA" else float(text)


def parse_progress(line):
    """Return {'phase':'download', done,total,speed,eta} or {'phase':'convert'} or None."""
    line = line.strip()
    m = _PROGRESS_RE.match(line)
    if m:
        done, total, est, speed, eta = (_num(g) for g in m.groups())
        total = total or est
        return {"phase": "download", "done": done, "total": total, "speed": speed, "eta": eta}
    if line.startswith(POST_PREFIX + "|"):
        return {"phase": "convert", "step": line.split("|", 1)[1][:40]}
    return None


def _clean_url(value):
    return value if isinstance(value, str) and value.startswith(("http://", "https://")) else None


def summarize_info(info):
    """Reduce yt-dlp's big JSON to the few facts the popup needs (stays far under 1 MB)."""
    if not isinstance(info, dict):
        return {"error": "unreadable"}
    if info.get("_type") in ("playlist", "multi_video"):
        entries = [e for e in (info.get("entries") or []) if e]
        if len(entries) != 1:
            return {"error": "playlist"}
        info = entries[0]
    formats = [f for f in (info.get("formats") or []) if isinstance(f, dict)]
    if not formats and info.get("url"):
        formats = [info]
    # codec "none" means the stream has none; a missing value means yt-dlp does not know (plain files)
    video = [f for f in formats if f.get("vcodec") != "none"]
    audio = [f for f in formats if f.get("acodec") not in (None, "none") and f.get("vcodec") == "none"]
    drm = bool(formats) and all(f.get("has_drm") for f in formats)
    audio_size = max((f.get("filesize") or f.get("filesize_approx") or 0 for f in audio), default=0)
    by_height = {}
    for f in video:
        h = f.get("height")
        if not isinstance(h, int) or h <= 0 or f.get("has_drm"):
            continue
        size = f.get("filesize") or f.get("filesize_approx") or 0
        if f.get("acodec") in (None, "none"):
            size += audio_size if size else 0
        by_height[h] = max(by_height.get(h, 0), size)
    heights = [{"h": h, "size": by_height[h] or None} for h in sorted(by_height, reverse=True)][:20]
    return {
        "title": str(info.get("title") or info.get("id") or "video")[:200],
        "duration": info.get("duration") if isinstance(info.get("duration"), (int, float)) else None,
        "thumbnail": _clean_url(info.get("thumbnail")),
        "uploader": str(info.get("uploader") or info.get("channel") or "")[:80] or None,
        "site": str(info.get("extractor_key") or "")[:40] or None,
        "is_live": bool(info.get("is_live")),
        "drm": drm,
        "heights": heights,
        "has_video": bool(video),
        "has_audio": (True if audio or any(f.get("acodec") not in (None, "none") for f in video)
                      else (None if any(f.get("acodec") is None for f in formats) else False)),
        "ext": str(info.get("ext") or "")[:8] or None,
    }


_ERRORS = (
    (r"drm", "drm", "This video is copy protected (DRM). All Vid Save cannot save it."),
    (r"sign in|log in|login|private video|members[- ]only|premium|subscribers only|requires? (payment|purchase|rental)|purchase|paywall",
     "login", "This video needs a login or payment. All Vid Save only saves public videos."),
    (r"is live|live event|live stream|will begin in", "live", "Live streams cannot be saved."),
    (r"http error 403|forbidden", "blocked", "The site refused the download (403). Reload the page, play the video once, and try again."),
    (r"http error 404|not found|video unavailable|has been removed|no longer available", "gone", "The video is not available any more."),
    (r"unsupported url|no video formats|no video could be found|unable to extract", "unsupported",
     "No downloadable video was found at this address."),
    (r"no space left", "disk", "Your disk is full."),
    (r"timed out|timeout|temporary failure|unable to download|connection|network", "network", "Network problem. Check your connection and try again."),
    (r"audio codec|does not contain any stream|no audio", "noaudio", "This video has no sound, so it cannot be saved as audio."),
    (r"ffmpeg|ffprobe", "ffmpeg", "ffmpeg could not finish converting this video."),
)


def classify_error(text):
    """Map yt-dlp's last error text to (code, plain message)."""
    low = (text or "").lower()
    for pattern, code, message in _ERRORS:
        if re.search(pattern, low):
            return code, message
    return "failed", "The download failed."
