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

ID="$(tr -d '[:space:]' < "$HERE/extension_id.txt")"
case "$ID" in *[!a-p]*|"") echo "extension_id.txt is not a valid Chrome extension ID" >&2; exit 1 ;; esac
[ ${#ID} -eq 32 ] || { echo "extension_id.txt must hold 32 letters" >&2; exit 1; }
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
  "allowed_origins": ["chrome-extension://$ID/"]
}
JSON
echo "Wrote: $FILE"
echo "Undo:  bash \"$HERE/install_helper.sh\" --remove"
