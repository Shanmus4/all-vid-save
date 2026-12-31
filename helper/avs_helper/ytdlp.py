"""Build yt-dlp commands and read what it says. Pure functions, easy to test.

Safety: arguments are always a list (never a shell), `--` comes before the address,
the user's own yt-dlp config is ignored, no cookies, and no `--exec`.
"""
import re

AUDIO_MODES = ("mp3", "m4a")
PROGRESS_PREFIX = "AVSP"
POST_PREFIX = "AVSQ"
_NUM = r"(?:\d+(?:\.\d+)?|NA)"
_PROGRESS_RE = re.compile(r"^%s\|(%s)\|(%s)\|(%s)\|(%s)\|(%s)(?:\|(%s)\|(%s)(?:\|(.*))?)?$" % ((PROGRESS_PREFIX,) + (_NUM,) * 7))
PLAYLIST_MAX = 200  # a playlist download takes at most this many items, so one press cannot fill a disk

BASE_ARGS = [
    "--ignore-config", "--no-exec", "--no-playlist", "--no-warnings",
    "--no-colors", "--no-cache-dir", "--socket-timeout", "30", "--retries", "5",
    "--fragment-retries", "5", "--no-mtime",
]


def probe_cmd(ytdlp, url, referer=None):
    # --flat-playlist: a playlist address answers fast with titles only; a single video is unaffected.
    cmd = [ytdlp] + BASE_ARGS + ["-J", "--skip-download", "--flat-playlist", "--playlist-end", "500"]
    if referer:
        cmd += ["--referer", referer]
    return cmd + ["--", url]


def format_selector(mode, height):
    if mode in AUDIO_MODES:
        return "bestaudio/best"
    cap = "[height<=%d]" % height if height else ""
    return "bv*%s+ba/b%s/bv*+ba/b" % (cap, cap)


def download_cmd(ytdlp, url, *, mode, height, out_dir, tmp_dir, base, done_file, referer=None, playlist=False):
    """base is the file name without extension. For a playlist it is the folder name; files inside are numbered."""
    safe = base.replace("%", "%%")
    out_tpl = safe + "/%(playlist_index)03d - %(title).120B.%(ext)s" if playlist else safe + ".%(ext)s"
    cmd = [ytdlp] + BASE_ARGS + [
        "--newline", "--match-filters", "!is_live",
        "-P", "home:" + str(out_dir), "-P", "temp:" + str(tmp_dir),
        "-o", out_tpl,
        "-f", format_selector(mode, height),
        "--progress-template",
        "download:%s|%%(progress.downloaded_bytes)s|%%(progress.total_bytes)s|"
        "%%(progress.total_bytes_estimate)s|%%(progress.speed)s|%%(progress.eta)s|"
        "%%(info.playlist_index)s|%%(info.n_entries)s|%%(info.title)s" % PROGRESS_PREFIX,
        "--progress-template", "postprocess:%s|%%(progress.postprocessor)s" % POST_PREFIX,
        "--print-to-file", "after_move:%(filepath)s", str(done_file),
    ]
    if playlist:
        # BASE_ARGS says --no-playlist; the later flag wins. One bad item must not stop the rest.
        cmd += ["--yes-playlist", "--ignore-errors", "--playlist-end", str(PLAYLIST_MAX)]
    if mode == "video":
        cmd += ["-S", "res,vcodec:h264,acodec:aac", "--merge-output-format", "mp4"]
    elif mode == "mkv":
        # mkv holds nearly any codec, so take the best streams as they are and only change the wrapper
        cmd += ["-S", "res", "--remux-video", "mkv", "--merge-output-format", "mkv"]
    else:
        cmd += ["-x", "--audio-format", mode, "--audio-quality", "0"]
    if referer:
        cmd += ["--referer", referer]
    return cmd + ["--", url]


def _num(text):
    return None if text == "NA" else float(text)


def parse_progress(line):
    """Return {'phase':'download', done,total,speed,eta[,index,count]} or {'phase':'convert'} or None."""
    line = line.strip()
    m = _PROGRESS_RE.match(line)
    if m:
        done, total, est, speed, eta, index, count = (_num(g) if g else None for g in m.groups()[:7])
        out = {"phase": "download", "done": done, "total": total or est, "speed": speed, "eta": eta}
        if not total and est:
            out["est"] = True  # the site gave only a guess, and a guess keeps moving: the popup must not chase it
        if index and count and count > 1:
            out["index"], out["count"] = int(index), int(count)
            name = (m.group(8) or "").strip()
            if name and name != "NA":
                out["item"] = name[:120]  # the video being saved now, so the popup can name it
        return out
    if line.startswith(POST_PREFIX + "|"):
        return {"phase": "convert", "step": line.split("|", 1)[1][:40]}
    return None


def _clean_url(value):
    return value if isinstance(value, str) and value.startswith(("http://", "https://")) else None


def _playlist_items(entries):
    """Every video the download will take (up to PLAYLIST_MAX): its number, name, address and length.
    The number is its place in the playlist, so a skipped video keeps its number."""
    out = []
    for n, e in enumerate(entries[:PLAYLIST_MAX], 1):
        url = _clean_url(e.get("url")) or _clean_url(e.get("webpage_url"))
        if not url:
            continue
        out.append({"i": n, "t": str(e.get("title") or "")[:120], "u": url[:2000],
                    "d": e.get("duration") if isinstance(e.get("duration"), (int, float)) else None})
    return out


def _summarize_playlist(info):
    entries = [e for e in (info.get("entries") or []) if isinstance(e, dict)]
    count = info.get("playlist_count") if isinstance(info.get("playlist_count"), int) else len(entries)
    if not entries and not count:  # a feed or page with nothing in it (for example a signed out home page)
        return {"error": "unsupported"}
    thumb = _clean_url(info.get("thumbnail"))
    if not thumb:
        for e in entries:
            thumb = _clean_url(e.get("thumbnail")) or next(
                (_clean_url(t.get("url")) for t in reversed(e.get("thumbnails") or []) if isinstance(t, dict) and _clean_url(t.get("url"))), None)
            if thumb:
                break
    return {
        "playlist": True,
        "title": str(info.get("title") or info.get("id") or "playlist")[:200],
        "count": max(count, len(entries)),
        "limit": PLAYLIST_MAX,
        "items": _playlist_items(entries),
        "total_duration": sum(e["duration"] for e in entries[:PLAYLIST_MAX] if isinstance(e.get("duration"), (int, float))) or None,
        "thumbnail": thumb,
        "uploader": str(info.get("uploader") or info.get("channel") or "")[:80] or None,
        "site": str(info.get("extractor_key") or "")[:40] or None,
        "drm": False, "is_live": False, "heights": [], "has_video": True, "has_audio": True, "duration": None,
    }


_HEIGHT_HINT = re.compile(r"(\d{3,4})p")


def _height_of(f):
    """Height of a format. Some sites only say it in a note like '720p', so read that too."""
    h = f.get("height")
    if isinstance(h, int) and h > 0:
        return h
    for key in ("format_note", "resolution", "format_id", "format"):
        m = _HEIGHT_HINT.search(str(f.get(key) or ""))
        if m:
            return int(m.group(1))
    res = re.fullmatch(r"\d+x(\d+)", str(f.get("resolution") or ""))
    return int(res.group(1)) if res else None


# Sites whose video is always locked (DRM). yt-dlp reads their public title page as a "generic" video with no
# real formats, so without this a Save button would appear and then fail.
_DRM_SITES = re.compile(r"(^|\.)(netflix|disneyplus|hulu|primevideo|max|hbomax|peacocktv|paramountplus|tv\.apple|crunchyroll|"
                        r"hotstar|jiocinema|sonyliv|zee5|spotify|canalplus|dazn|viaplay|skygo|now\.?tv)\.", re.I)


def is_drm_site(url):
    try:
        host = re.match(r"https?://([^/:?#]+)", url or "", re.I).group(1)
    except AttributeError:
        return False
    return bool(_DRM_SITES.search(host + "."))


SHRINK_CODECS = ("h264", "avc1", "mpeg4", "mp4v")  # MKV re-encodes these to HEVC; VP9, AV1 and HEVC are kept as they are
SHRINK_GUESS = 0.5  # a typical HEVC result is about half of H.264; measured 0.34 on one cartoon clip, so this is cautious


def _is_plain_h264(f):
    return bool(f) and str(f.get("vcodec") or "").lower().startswith(SHRINK_CODECS)


_MP4_CODECS = ("avc1", "h264", "mp4v")
_MKV_CODECS = ("av01", "vp9", "vp09", "hev1", "hvc1", "h265", "avc1", "h264")  # the order yt-dlp prefers


def _best(formats, order):
    """The format with the best codec by `order` (first listed wins); biggest bitrate among equals."""
    def rank(f):
        c = str(f.get("vcodec") or "").lower()
        place = next((i for i, name in enumerate(order) if c.startswith(name)), len(order))
        return (place, -(f.get("tbr") or 0), -(f.get("filesize") or f.get("filesize_approx") or 0))
    return min(formats, key=rank) if formats else None


def _size_of(f, audio_size, duration=None):
    """(bytes, estimated). Streams often list no size, so fall back to bitrate times length."""
    if not f:
        return None, False
    size = f.get("filesize") or f.get("filesize_approx") or 0
    est = False
    if not size and duration and f.get("tbr"):
        size, est = f["tbr"] * 1000 / 8 * duration, True
    if size and f.get("acodec") in (None, "none") and not est:
        size += audio_size
    return (int(size) or None), est


def summarize_info(info):
    """Reduce yt-dlp's big JSON to the few facts the popup needs (stays far under 1 MB)."""
    if not isinstance(info, dict):
        return {"error": "unreadable"}
    if info.get("_type") in ("playlist", "multi_video"):
        entries = [e for e in (info.get("entries") or []) if isinstance(e, dict)]
        if len(entries) == 1 and "formats" in entries[0]:  # a "playlist" of one full video is just that video
            info = entries[0]
        else:
            return _summarize_playlist(info)
    formats = [f for f in (info.get("formats") or []) if isinstance(f, dict)]
    if not formats and not info.get("url") and info.get("extractor_key") == "Generic":
        return {"error": "unsupported"}  # a plain web page, not a video
    if not formats and info.get("url"):
        formats = [info]
    # codec "none" means the stream has none; a missing value means yt-dlp does not know (plain files)
    video = [f for f in formats if f.get("vcodec") != "none"]
    audio = [f for f in formats if f.get("acodec") not in (None, "none") and f.get("vcodec") == "none"]
    drm = bool(formats) and all(f.get("has_drm") for f in formats)
    audio_size = max((f.get("filesize") or f.get("filesize_approx") or 0 for f in audio), default=0)
    by_height = {}
    for f in video:
        h = _height_of(f)
        if h is not None and not f.get("has_drm"):
            by_height.setdefault(h, []).append(f)
    duration = info.get("duration") if isinstance(info.get("duration"), (int, float)) else None
    heights = []
    for h in sorted(by_height, reverse=True)[:30]:
        # MP4 mode prefers H.264 (plays everywhere); MKV mode takes the site's best codec, often AV1 or VP9, which is smaller.
        mp4, e1 = _size_of(_best(by_height[h], _MP4_CODECS), audio_size, duration)
        pick = _best(by_height[h], _MKV_CODECS)
        mkv, e2 = _size_of(pick, audio_size, duration)
        dl_est = e2
        dl_mkv = mkv  # what is downloaded before any conversion: this is the number the progress line counts towards
        if mkv and _is_plain_h264(pick):  # MKV will be converted to HEVC: roughly half the size
            mkv, e2 = int(mkv * SHRINK_GUESS), True
        heights.append({"h": h, "size": mp4 or mkv, "sizes": {"video": mp4, "mkv": mkv}, "dl": {"video": mp4, "mkv": dl_mkv}, "dlEst": {"video": bool(mp4 and e1), "mkv": bool(dl_mkv and dl_est)}, "est": bool(mp4 and e1), "estMkv": bool(mkv and e2),
                        "convMkv": bool(mkv and _is_plain_h264(pick))})
    # a rough size for sound only: the best sound stream as it is, or about 245 kbit/s for MP3 (quality 0)
    audio_sizes = {"m4a": audio_size or None, "mp3": int(duration * 245000 / 8) if duration else None}
    return {
        "title": str(info.get("title") or info.get("id") or "video")[:200],
        "duration": info.get("duration") if isinstance(info.get("duration"), (int, float)) else None,
        "thumbnail": _clean_url(info.get("thumbnail")),
        "uploader": str(info.get("uploader") or info.get("channel") or "")[:80] or None,
        "site": str(info.get("extractor_key") or "")[:40] or None,
        "is_live": bool(info.get("is_live")),
        "drm": drm,
        "heights": heights,
        "audio_sizes": audio_sizes,
        "has_video": bool(video),
        "has_audio": (True if audio or any(f.get("acodec") not in (None, "none") for f in video)
                      else (None if any(f.get("acodec") is None for f in formats) else False)),
        "ext": str(info.get("ext") or "")[:8] or None,
    }


_ERRORS = (
    (r"drm", "drm", "This video is copy protected (DRM). All Vid Save cannot save it."),
    # Checked before "login": the site is asking this Mac to prove it is not a bot. The video itself may be public.
    (r"not a bot|captcha|unusual traffic|too many requests|http error 429", "botcheck",
     "The site is asking this Mac to prove it is not a robot, so it will not hand out the video right now. Try again in a while."),
    (r"sign in to (view|watch|see|confirm your age)|log in to|login required|private video|this video is private|members[- ]only|subscribers only|only available for registered|requires? (payment|purchase|rental)|purchase this|paywall",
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
