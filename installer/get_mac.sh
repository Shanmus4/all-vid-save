#!/bin/bash
# One line installer for the Mac. Paste in Terminal:
#   curl -fsSL https://github.com/Shanmus4/all-vid-save/releases/latest/download/install-mac.sh | bash
# Why: a zip downloaded in a browser is marked "from the internet" and the Mac refuses to open its double click file.
# A file fetched by curl gets no such mark, so nothing is blocked. This downloads the newest Mac zip from this project's
# GitHub releases into a temporary folder, runs the same installer as the double click file, then deletes the folder.
# Test without the internet: AVS_ZIP=/path/to/all-vid-save-macos-x.y.z.zip bash get_mac.sh
set -euo pipefail
REPO="Shanmus4/all-vid-save"

say() { printf '%s\n' "$*"; }
die() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "this installer is for a Mac. On Windows use the Windows zip from the Releases page."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

zip="${AVS_ZIP:-}"
if [ -z "$zip" ]; then
  # /releases/latest redirects to /releases/tag/vX.Y.Z: the last part is the newest version.
  final="$(curl -fsSL -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest")" || die "could not reach GitHub. Check the internet connection."
  tag="${final##*/}"
  version="${tag#v}"
  case "$version" in [0-9]*.[0-9]*.[0-9]*) ;; *) die "could not read the newest version (got \"$tag\").";; esac
  say "Downloading All Vid Save $version ..."
  zip="$tmp/all-vid-save-macos.zip"
  curl -fSL --progress-bar -o "$zip" "https://github.com/$REPO/releases/download/$tag/all-vid-save-macos-$version.zip" || die "download failed."
fi

unzip -q "$zip" -d "$tmp/unzipped" || die "could not unzip the download."
dir="$tmp/unzipped/AllVidSave-macos"
[ -f "$dir/install/install_mac.sh" ] || die "the download does not look right (no installer inside)."
bash "$dir/install/install_mac.sh" < /dev/null
