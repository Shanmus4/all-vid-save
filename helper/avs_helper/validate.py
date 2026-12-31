"""Checks for everything that arrives from the extension. Nothing here trusts its input."""
import ipaddress
import os
import re
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_FOLDER = "AllVidSave"
MODES = ("video", "mp3", "m4a")
MAX_URL = 4096
_BAD_CHARS = re.compile(r'[\x00-\x1f\x7f/\\:*?"<>|]')
_BLOCKED_HOSTS = ("localhost",)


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
    host = (parts.hostname or "").lower()
    if not host:
        raise InvalidInput("address has no host")
    if host in _BLOCKED_HOSTS or host.endswith(".localhost") or host.endswith(".local"):
        raise InvalidInput("local addresses are blocked")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip and (ip.is_private or ip.is_loopback or ip.is_link_local
               or ip.is_unspecified or ip.is_reserved or ip.is_multicast):
        raise InvalidInput("local or private addresses are blocked")
    # shortcut: a name that resolves to a private address is not caught here.
    return url


def validate_optional_url(url):
    return None if url in (None, "") else validate_url(url)


def clean_name(text, fallback, max_bytes=150):
    """Make text safe as ONE file or folder name on macOS."""
    text = unicodedata.normalize("NFC", text if isinstance(text, str) else "")
    text = _BAD_CHARS.sub(" ", text)
    text = re.sub(r"\s+", " ", text).strip().lstrip(". ")
    raw = text.encode("utf-8")
    if len(raw) > max_bytes:
        text = raw[:max_bytes].decode("utf-8", "ignore").rstrip()
    return text or fallback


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
    """True when path exists as a file under Downloads. Used before open or reveal."""
    if not isinstance(path, str) or not path or "\x00" in path:
        return None
    root = downloads_root().resolve()
    try:
        real = Path(path).resolve(strict=True)
    except (OSError, RuntimeError):
        return None
    return real if root in real.parents else None


def unique_base(directory, base):
    """base, or 'base (2)' ... so a new download never replaces a file."""
    def taken(name):
        return any(directory.glob(_glob_escape(name) + ".*"))
    if not taken(base):
        return base
    n = 2
    while taken("%s (%d)" % (base, n)):
        n += 1
    return "%s (%d)" % (base, n)


def _glob_escape(text):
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
