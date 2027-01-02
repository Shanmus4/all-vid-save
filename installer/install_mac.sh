#!/bin/bash
# All Vid Save installer for the Mac. Double click "Install on Mac.command" in the unzipped folder (it runs this file).
# It puts everything in YOUR user folder (no password, no sudo, no Homebrew):
#   ~/Library/Application Support/AllVidSave/bin        yt-dlp, ffmpeg, ffprobe, deno (downloaded from their official sites)
#   ~/Library/Application Support/AllVidSave/python     a private copy of Python for the helper (so the Mac's own Python is never needed)
#   ~/Library/Application Support/AllVidSave/helper     the helper program Chrome talks to
#   ~/Library/Application Support/AllVidSave/extension  a copy of the extension to load in Chrome
#   ~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.allvidsave.helper.json  (tells Chrome where the helper is)
# Undo: bash install_mac.sh --remove      Skip the downloads (for testing): AVS_SKIP_TOOLS=1
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"   # the unzipped folder: install/ sits inside it
BASE="$HOME/Library/Application Support/AllVidSave"
SHOWN="$HOME/AllVidSave-extension"   # the extension folder you pick in Chrome (visible in Finder)
BIN="$BASE/bin"

# Where each tool comes from. Change a link here, nowhere else.
# Python: the helper brings its own, so a broken or missing Python on the Mac (the "Python framework is damaged" message) cannot stop it.
PY_TAG="20261215"; PY_VER="3.12.16"
PY_URL="https://github.com/astral-sh/python-build-standalone/releases/download/$PY_TAG/cpython-$PY_VER+$PY_TAG-%PYARCH%-apple-darwin-install_only_stripped.tar.gz"
PY_SUMS="https://github.com/astral-sh/python-build-standalone/releases/download/$PY_TAG/SHA256SUMS"
YTDLP_URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos"
YTDLP_SUMS="https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS"
FFMPEG_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/%ARCH%/release/ffmpeg.zip"
FFPROBE_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/%ARCH%/release/ffprobe.zip"
DENO_URL="https://github.com/denoland/deno/releases/latest/download/deno-%DENOARCH%-apple-darwin.zip"

say() { printf '%s\n' "$*"; }
die() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

if [ "${1:-}" = "--remove" ]; then
  rm -f -- "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.allvidsave.helper.json"
  rm -rf -- "$BASE" "$SHOWN"
  say "Removed All Vid Save (helper, tools, the extension folder and the Chrome link). Downloaded videos in Downloads/AllVidSave are untouched."
  exit 0
fi

[ "$(uname -s)" = "Darwin" ] || die "this installer is for macOS. On Windows use Install on Windows."
MACHINE="$(uname -m)"
# A Terminal running under Rosetta reports x86_64 on an Apple silicon Mac; the real processor is what counts.
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = "1" ] && MACHINE=arm64
case "$MACHINE" in
  arm64) ARCH=arm64; DENOARCH=aarch64; PYARCH=aarch64 ;;
  x86_64) ARCH=amd64; DENOARCH=x86_64; PYARCH=x86_64 ;;
  *) die "unknown processor $MACHINE" ;;
esac

HELPER_SRC="$ROOT/helper"
[ -d "$HELPER_SRC/avs_helper" ] || die "run this from the unzipped All Vid Save folder (the helper folder is missing next to it)."

fetch() {
  # up to 4 tries; a half written or empty file counts as a failure
  local n=0
  while [ "$n" -lt 4 ]; do
    if curl -fL --connect-timeout 20 -sS -o "$2" "$1" && [ -s "$2" ]; then return 0; fi
    n=$((n + 1)); sleep 2
  done
  die "could not download $1. Check your internet and run the installer again."
}
sha_of() { shasum -a 256 "$1" | cut -d' ' -f1; }

install_python() {
  local tmp; tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN
  say "Downloading Python for the helper (about 25 MB, so the helper does not depend on this Mac's Python)..."
  local url="${PY_URL//%PYARCH%/$PYARCH}"
  fetch "$url" "$tmp/python.tar.gz"
  fetch "$PY_SUMS" "$tmp/pysums"
  local want; want="$(awk -v n="$(basename "$url" | sed 's/%2B/+/')" '$2==n {print $1}' "$tmp/pysums")"
  [ -n "$want" ] && [ "$(sha_of "$tmp/python.tar.gz")" = "$want" ] || die "Python did not match its published checksum, so it was not installed."
  tar -xzf "$tmp/python.tar.gz" -C "$tmp" || die "the Python download could not be unpacked."
  mkdir -p "$BASE"
  rm -rf -- "$BASE/python"
  mv "$tmp/python" "$BASE/python"
  xattr -dr com.apple.quarantine "$BASE/python" 2>/dev/null || true
  "$BASE/python/bin/python3" -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" || die "the downloaded Python does not run on this Mac."
}

install_tools() {
  mkdir -p "$BIN"
  local tmp; tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN
  say "1/4 Downloading yt-dlp (the part that finds the video)..."
  fetch "$YTDLP_URL" "$tmp/yt-dlp"
  fetch "$YTDLP_SUMS" "$tmp/sums"
  local want; want="$(awk '$2=="yt-dlp_macos" {print $1}' "$tmp/sums")"
  [ -n "$want" ] && [ "$(sha_of "$tmp/yt-dlp")" = "$want" ] || die "yt-dlp did not match its published checksum, so it was not installed."
  install -m 755 "$tmp/yt-dlp" "$BIN/yt-dlp"
  say "2/4 Downloading ffmpeg (the part that joins and converts)..."
  for t in ffmpeg ffprobe; do
    local url; if [ "$t" = ffmpeg ]; then url="${FFMPEG_URL//%ARCH%/$ARCH}"; else url="${FFPROBE_URL//%ARCH%/$ARCH}"; fi
    fetch "$url" "$tmp/$t.zip"
    unzip -o -q "$tmp/$t.zip" "$t" -d "$tmp" || die "$t download was not a valid zip."
    install -m 755 "$tmp/$t" "$BIN/$t"
  done
  say "3/4 Downloading deno (lets yt-dlp read YouTube's page code)..."
  fetch "${DENO_URL//%DENOARCH%/$DENOARCH}" "$tmp/deno.zip"
  fetch "${DENO_URL//%DENOARCH%/$DENOARCH}.sha256sum" "$tmp/deno.sum"
  [ "$(sha_of "$tmp/deno.zip")" = "$(awk '{print tolower($1)}' "$tmp/deno.sum")" ] || die "deno did not match its published checksum, so it was not installed."
  unzip -o -q "$tmp/deno.zip" deno -d "$tmp"
  install -m 755 "$tmp/deno" "$BIN/deno"
  xattr -dr com.apple.quarantine "$BIN" 2>/dev/null || true
}

# The helper launcher is replaced FIRST, before any download. An old launcher could start the Mac's own Python, and if a download
# failed after it, that old launcher would stay and keep opening Apple's "Python framework is damaged" window.
bash "$HELPER_SRC/install_helper.sh" >/dev/null

# The big tools are downloaded once. Running the installer again only refreshes the extension and the helper.
if [ "${AVS_SKIP_TOOLS:-}" = "1" ]; then
  say "Skipping the tool downloads (AVS_SKIP_TOOLS=1)."
elif [ -x "$BIN/yt-dlp" ] && [ -x "$BIN/ffmpeg" ] && [ -x "$BIN/deno" ]; then
  say "Tools are already installed, so only the extension and the helper are updated."
else
  install_tools
fi
# Python is checked on every run, so a Mac that already had the helper gets its own Python the next time it updates.
if [ "${AVS_SKIP_TOOLS:-}" != "1" ] && ! "$BASE/python/bin/python3" -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >/dev/null 2>&1; then
  install_python
fi

say "4/4 Setting up the extension copy..."
# The extension goes in a folder you can see in Finder (your home folder), not inside the hidden Library folder, so
# Chrome's "Load unpacked" window can find it. The old hidden path stays as a shortcut to it, for Macs that already loaded it from there.
if [ -d "$ROOT/extension" ]; then
  rm -rf -- "$SHOWN"
  cp -R "$ROOT/extension" "$SHOWN"
  rm -rf -- "$BASE/extension"
  ln -s "$SHOWN" "$BASE/extension"
fi
xattr -dr com.apple.quarantine "$BASE" 2>/dev/null || true

# Before saying "installed": start the helper the way Chrome does and check that it answers.
selftest() {
  "$BASE/python/bin/python3" -B - "$BASE/helper/run_helper.sh" <<'PY'
import json, struct, subprocess, sys
p = subprocess.Popen(["sh", sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
m = json.dumps({"id": 1, "type": "hello"}).encode()
p.stdin.write(struct.pack("<I", len(m)) + m); p.stdin.flush()
head = p.stdout.read(4)
ok = len(head) == 4 and json.loads(p.stdout.read(struct.unpack("<I", head)[0])).get("type") == "hello"
p.kill()
sys.exit(0 if ok else 1)
PY
}
if [ "${AVS_SKIP_TOOLS:-}" != "1" ]; then
  xattr -dr com.apple.quarantine "$BASE" 2>/dev/null || true
  # Every program the helper starts is started once here. The one that cannot run is named, instead of a Mac window appearing later.
  for t in "python/bin/python3 --version" "bin/yt-dlp --version" "bin/ffmpeg -version" "bin/ffprobe -version" "bin/deno --version"; do
    # shellcheck disable=SC2086
    set -- $t
    "$BASE/$1" "${@:2}" >/dev/null 2>&1 < /dev/null || die "$1 cannot run on this Mac ($(file -b "$BASE/$1" 2>/dev/null | cut -c1-60)). Nothing else was changed. Copy this whole Terminal text into an issue at https://github.com/Shanmus4/all-vid-save/issues"
  done
  selftest >/dev/null 2>&1 || die "the helper did not start on this Mac. Nothing else was changed. Run the install line again; if it keeps failing, copy the whole Terminal text into a new issue at https://github.com/Shanmus4/all-vid-save/issues"
fi

VERSION="$(grep -o '"version": *"[^"]*"' "$BASE/extension/manifest.json" 2>/dev/null | head -1 | sed 's/.*: *"\(.*\)"/\1/')"
say ""
say "============================================================"
say " All Vid Save $VERSION is installed."
say "============================================================"
say ""
say " Extension folder (in your home folder, the one with your name in Finder):"
say "   $SHOWN"
say ""
say " First time: in Chrome open chrome://extensions, switch on Developer mode,"
say "             click Load unpacked and pick the folder AllVidSave-extension."
say "             Finder is opening on it now, and the path is copied: in Chrome's window press"
say "             Command+Shift+G, then Command+V, then Return, then Select."
say " Updating:   nothing to do. The extension updates itself within a few minutes."
say "             To do it now, press the reload arrow on its card in chrome://extensions."
if [ "${AVS_SKIP_TOOLS:-}" != "1" ]; then
  command -v pbcopy >/dev/null 2>&1 && printf '%s' "$SHOWN" | pbcopy 2>/dev/null || true
  command -v open >/dev/null 2>&1 && open -R "$SHOWN" 2>/dev/null || true
fi
