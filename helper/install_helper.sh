#!/bin/bash
# Installs the All Vid Save helper and tells Chrome where it is.
# 1. Copies the helper program to ~/Library/Application Support/AllVidSave/helper/
#    (macOS can stop Chrome from starting programs kept in Documents, Desktop or Downloads).
# 2. Writes ONE small file: ~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.allvidsave.helper.json
# Undo: bash helper/install_helper.sh --remove   (removes both)
# Run it again after updating the project to refresh the copy.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
NAME="com.allvidsave.helper"
DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
FILE="$DIR/$NAME.json"
APP="$HOME/Library/Application Support/AllVidSave/helper"

if [ "${1:-}" = "--remove" ]; then
  rm -f -- "$FILE"
  rm -rf -- "$APP"
  echo "Removed: $FILE"
  echo "Removed: $APP"
  exit 0
fi

# extension_id.txt: one Chrome extension ID per line (the GitHub copy, and the Chrome Web Store copy once it has one).
ORIGINS=""
while IFS= read -r ID || [ -n "$ID" ]; do
  ID="$(printf '%s' "$ID" | tr -d '[:space:]')"
  [ -z "$ID" ] && continue
  case "$ID" in *[!a-p]*) echo "extension_id.txt has a line that is not a valid Chrome extension ID: $ID" >&2; exit 1 ;; esac
  [ ${#ID} -eq 32 ] || { echo "each ID in extension_id.txt must be 32 letters: $ID" >&2; exit 1; }
  ORIGINS="${ORIGINS:+$ORIGINS, }\"chrome-extension://$ID/\""
done < "$HERE/extension_id.txt"
[ -n "$ORIGINS" ] || { echo "extension_id.txt is empty" >&2; exit 1; }
rm -rf -- "$APP"
mkdir -p "$APP" "$DIR"
cp -R "$HERE/avs_helper" "$HERE/run_helper.sh" "$APP/"
find "$APP" -name __pycache__ -type d -prune -exec rm -rf {} +
chmod 755 "$APP/run_helper.sh"
cat > "$FILE" <<JSON
{
  "name": "$NAME",
  "description": "All Vid Save helper (runs yt-dlp and ffmpeg on this Mac)",
  "path": "$APP/run_helper.sh",
  "type": "stdio",
  "allowed_origins": [$ORIGINS]
}
JSON
echo "Wrote: $FILE"
echo "Undo:  bash \"$HERE/install_helper.sh\" --remove"
