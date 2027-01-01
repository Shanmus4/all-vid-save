"""Checks for everything that arrives from the extension. Nothing here trusts its input."""
import ipaddress
import os
import re
import socket
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_FOLDER = "AllVidSave"
MODES = ("video", "mkv", "mp3", "m4a")
MAX_URL = 4096
_BAD_CHARS = re.compile(r'[\x00-\x1f\x7f/\\:*?"<>|]')
_BLOCKED_HOSTS = ("localhost",)
# Windows refuses these as file names (with or without an extension), and a name may not end in a dot or space.
_WINDOWS_RESERVED = re.compile(r"^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)", re.I)
# Only these file types may be opened from the extension. A page must never be able to
# make the helper launch a script or an app that landed in Downloads.
MEDIA_SUFFIXES = frozenset(".mp4 .m4v .mov .webm .mkv .mp3 .m4a .aac .ogg .opus .wav .flac .ts .flv .avi".split())


class InvalidInput(ValueError):
    pass


def validate_url(url):
    """Only plain http(s) addresses to real hosts. Returns the cleaned address."""
    if not isinstance(url, str) or not url or len(url) > MAX_URL:
        raise InvalidInput("bad address")
    if url != url.strip() or re.search(r"[\s\x00-\x1f\x7f]", url):
        raise InvalidInput("address has spaces or control characters")
    if url.startswith("-"):
        raise InvalidInput("address may not start with a dash")
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise InvalidInput("only http and https addresses are allowed")
    host = (parts.hostname or "").lower().rstrip(".")
    if not host:
        raise InvalidInput("address has no host")
    if host in _BLOCKED_HOSTS or host.endswith(".localhost") or host.endswith(".local"):
        raise InvalidInput("local addresses are blocked")
    ip = _numeric_host(host)
    addresses = [ip] if ip else _resolve(host)
    if any(not _is_public(a) for a in addresses):
        raise InvalidInput("local or private addresses are blocked")
    # shortcut: the name is checked now, but yt-dlp looks it up again and follows redirects,
    # so a hostile site could still switch to a private address. Replace with a pinned address
    # or a proxy if this helper ever runs where the local network holds anything sensitive.
    return url


def _numeric_host(host):
    """The address when host is spelled as a number (127.1, 0x7f.0.0.1, 2130706433, [::1]), else None."""
    try:
        return ipaddress.ip_address(host)
    except ValueError:
        pass
    if re.fullmatch(r"[0-9a-fx.]+", host) and re.search(r"[0-9]", host):
        try:
            return ipaddress.IPv4Address(socket.inet_aton(host))
        except (OSError, ValueError):
            return None
    return None


def _resolve(host):
    """Every address the name points to. Empty when the lookup fails (the download will then fail too)."""
    try:
        infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
    except (OSError, UnicodeError):
        return []
    found = []
    for info in infos:
        try:
            found.append(ipaddress.ip_address(info[4][0].split("%")[0]))
        except ValueError:
            continue
    return found


def _is_public(ip):
    if isinstance(ip, str):
        ip = ipaddress.ip_address(ip)
    mapped = getattr(ip, "ipv4_mapped", None)
    if mapped:
        ip = mapped
    return ip.is_global and not ip.is_multicast


def validate_optional_url(url):
    """A bad referer is dropped, not fatal: the download can still work without it."""
    if url in (None, ""):
        return None
    try:
        return validate_url(url)
    except InvalidInput:
        return None


def clean_name(text, fallback, max_bytes=150):
    """Make text safe as ONE file or folder name on macOS and Windows."""
    text = unicodedata.normalize("NFC", text if isinstance(text, str) else "")
    text = _BAD_CHARS.sub(" ", text)
    text = re.sub(r"\s+", " ", text).strip().lstrip(". ")
    if _WINDOWS_RESERVED.match(text):
        text = "_" + text
    raw = text.encode("utf-8")
    if len(raw) > max_bytes:
        text = raw[:max_bytes].decode("utf-8", "ignore").rstrip()
    return text.rstrip(". ") or fallback


def clean_folder(name):
    return clean_name(name, DEFAULT_FOLDER, max_bytes=60)


def clean_site(host):
    host = re.sub(r"\.{2,}", ".", re.sub(r"[^a-z0-9.-]", "", (host or "").lower())).strip(".-")
    return host[:60] or "other"


def downloads_root():
    return Path(os.environ.get("AVS_DOWNLOADS_ROOT") or (Path.home() / "Downloads"))


def resolve_dir(folder, site=None):
    """Return <Downloads>/<folder>[/<site>], created, and proven to stay inside Downloads."""
    root = downloads_root().resolve()
    target = root / clean_folder(folder)
    if site:
        target = target / clean_site(site)
    target.mkdir(parents=True, exist_ok=True)
    real = target.resolve()
    if real != root and root not in real.parents:
        raise InvalidInput("download folder is outside Downloads")
    return real


def inside_downloads(path):
    """The real path when it is an existing media file under Downloads, else None. Used before open or reveal."""
    if not isinstance(path, str) or not path or "\x00" in path:
        return None
    root = downloads_root().resolve()
    try:
        real = Path(path).resolve(strict=True)
    except (OSError, RuntimeError):
        return None
    if root not in real.parents or real.suffix.lower() not in MEDIA_SUFFIXES:
        return None
    return real


def unique_base(directory, base, folder=False, numbered=False):
    """base, or 'base (2)' ... so a new download never replaces a file (or, for a playlist, a folder).
    numbered: a playlist without its own folder, whose files are named "base - 001 - title"."""
    def taken(name):
        if numbered:
            return any(directory.glob(glob_escape(name) + " - *"))
        if folder:
            return (directory / name).exists()
        return any(directory.glob(glob_escape(name) + ".*"))
    if not taken(base):
        return base
    n = 2
    while taken("%s (%d)" % (base, n)):
        n += 1
    return "%s (%d)" % (base, n)


def glob_escape(text):
    return re.sub(r"([\[\]*?])", r"[\1]", text)


def validate_mode(mode):
    if mode not in MODES:
        raise InvalidInput("unknown format")
    return mode


def validate_height(height):
    if height is None:
        return None
    if isinstance(height, bool) or not isinstance(height, int) or not 100 <= height <= 8640:
        raise InvalidInput("bad quality")
    return height


def validate_job_id(job_id):
    if not isinstance(job_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", job_id):
        raise InvalidInput("bad job id")
    return job_id
