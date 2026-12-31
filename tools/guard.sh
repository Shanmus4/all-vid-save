#!/bin/bash
# Pre-commit guard: blocks media files, keys and private paths from being committed.
# Install: cp tools/guard.sh .git/hooks/pre-commit
set -u
bad=0
files="$(git diff --cached --name-only --diff-filter=ACM)"
while IFS= read -r f; do
  [ -z "$f" ] && continue
  case "$f" in
    *.mp4|*.m4a|*.mp3|*.webm|*.mkv|*.mov|*.part|*.pem|*.key|*.crx|.env|.env.*|reference/private/*|*/Downloads/*)
      echo "BLOCKED (private or media file): $f" >&2; bad=1 ;;
  esac
  [ -f "$f" ] || continue
  if grep -Iq . "$f" 2>/dev/null; then
    if grep -nE -- '-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{32,}' "$f" >/dev/null 2>&1; then
      echo "BLOCKED (looks like a secret): $f" >&2; bad=1
    fi
  fi
  size=$(wc -c < "$f" 2>/dev/null || echo 0)
  if [ "$size" -gt 1500000 ]; then echo "BLOCKED (file over 1.5 MB): $f" >&2; bad=1; fi
done <<< "$files"
[ "$bad" -eq 0 ] || { echo "Commit stopped by tools/guard.sh" >&2; exit 1; }
