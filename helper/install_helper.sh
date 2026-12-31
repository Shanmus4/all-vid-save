#!/bin/bash
# Tells Chrome where the All Vid Save helper program is.
# Writes ONE small file: ~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.allvidsave.helper.json
# Undo: bash helper/install_helper.sh --remove   (or delete that one file)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
NAME="com.allvidsave.helper"
DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
FILE="$DIR/$NAME.json"

if [ "${1:-}" = "--remove" ]; then
  rm -f -- "$FILE"
  echo "Removed: $FILE"
  exit 0
fi

ID="$(tr -d '[:space:]' < "$HERE/extension_id.txt")"
case "$ID" in *[!a-p]*|"") echo "extension_id.txt is not a valid Chrome extension ID" >&2; exit 1 ;; esac
[ ${#ID} -eq 32 ] || { echo "extension_id.txt must hold 32 letters" >&2; exit 1; }
chmod 755 "$HERE/run_helper.sh"
mkdir -p "$DIR"
cat > "$FILE" <<JSON
{
  "name": "$NAME",
  "description": "All Vid Save helper (runs yt-dlp and ffmpeg on this Mac)",
  "path": "$HERE/run_helper.sh",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$ID/"]
}
JSON
echo "Wrote: $FILE"
echo "Undo:  bash \"$HERE/install_helper.sh\" --remove"
