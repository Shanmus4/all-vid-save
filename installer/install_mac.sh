#!/bin/bash
# All Vid Save installer for the Mac. Double click "Install on Mac.command" in the unzipped folder (it runs this file).
# It puts everything in YOUR user folder (no password, no sudo, no Homebrew):
#   ~/Library/Application Support/AllVidSave/bin        yt-dlp, ffmpeg, ffprobe, deno (downloaded from their official sites)
#   ~/Library/Application Support/AllVidSave/helper     the helper program Chrome talks to
#   ~/Library/Application Support/AllVidSave/extension  a copy of the extension to load in Chrome
#   ~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.allvidsave.helper.json  (tells Chrome where the helper is)
# Undo: bash install_mac.sh --remove      Skip the downloads (for testing): AVS_SKIP_TOOLS=1
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"   # the unzipped folder: install/ sits inside it
BASE="$HOME/Library/Application Support/AllVidSave"
BIN="$BASE/bin"

# Where each tool comes from. Change a link here, nowhere else.
YTDLP_URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos"
YTDLP_SUMS="https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS"
FFMPEG_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/%ARCH%/release/ffmpeg.zip"
FFPROBE_URL="https://ffmpeg.martin-riedl.de/redirect/latest/macos/%ARCH%/release/ffprobe.zip"
DENO_URL="https://github.com/denoland/deno/releases/latest/download/deno-%DENOARCH%-apple-darwin.zip"

say() { printf '%s\n' "$*"; }
die() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

if [ "${1:-}" = "--remove" ]; then
  rm -f -- "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.allvidsave.helper.json"
  rm -rf -- "$BASE"
  say "Removed All Vid Save (helper, tools and the Chrome link). Downloaded videos in Downloads/AllVidSave are untouched."
  exit 0
fi

[ "$(uname -s)" = "Darwin" ] || die "this installer is for macOS. On Windows use Install on Windows."
case "$(uname -m)" in
  arm64) ARCH=arm64; DENOARCH=aarch64 ;;
  x86_64) ARCH=amd64; DENOARCH=x86_64 ;;
  *) die "unknown processor $(uname -m)" ;;
esac

# The helper is a Python program and uses the Mac's own Python. Without it macOS offers to install it.
if ! /usr/bin/python3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >/dev/null 2>&1; then
  xcode-select --install >/dev/null 2>&1 || true
  die "this Mac has no Python yet. A window from Apple should have opened: click Install, wait for it to finish, then run this installer again."
fi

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

# The big tools are downloaded once. Running the installer again only refreshes the extension and the helper.
if [ "${AVS_SKIP_TOOLS:-}" = "1" ]; then
  say "Skipping the tool downloads (AVS_SKIP_TOOLS=1)."
elif [ -x "$BIN/yt-dlp" ] && [ -x "$BIN/ffmpeg" ] && [ -x "$BIN/deno" ]; then
  say "Tools are already installed, so only the extension and the helper are updated."
else
  install_tools
fi

say "4/4 Setting up the helper and the extension copy..."
bash "$HELPER_SRC/install_helper.sh" >/dev/null
if [ -d "$ROOT/extension" ]; then
  rm -rf -- "$BASE/extension"
  cp -R "$ROOT/extension" "$BASE/extension"
fi
xattr -dr com.apple.quarantine "$BASE" 2>/dev/null || true

VERSION="$(grep -o '"version": *"[^"]*"' "$BASE/extension/manifest.json" 2>/dev/null | head -1 | sed 's/.*: *"\(.*\)"/\1/')"
say ""
say "============================================================"
say " All Vid Save $VERSION is installed."
say "============================================================"
say ""
say " Extension folder (shown in Finder):"
say "   $BASE/extension"
say ""
say " First time: in Chrome open chrome://extensions, switch on Developer mode,"
say "             click Load unpacked and pick the folder above."
say " Updating:   nothing to do. The extension updates itself within a few minutes."
say "             To do it now, press the reload arrow on its card in chrome://extensions."
if command -v open >/dev/null 2>&1 && [ "${AVS_SKIP_TOOLS:-}" != "1" ]; then open -R "$BASE/extension" 2>/dev/null || true; fi
