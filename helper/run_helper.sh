#!/bin/sh
# Chrome starts this file. It runs the helper with the private Python the installer put next to the helper folder.
# It never falls back to the Mac's own Python: on a Mac where that one is missing or damaged, it would open Apple's
# "Python framework is damaged" or "install developer tools" window every time Chrome starts the helper.
HERE="$(cd "$(dirname "$0")" && pwd)" || exit 1
cd "$HERE" || exit 1
PY="$HERE/../python/bin/python3"
if [ ! -x "$PY" ]; then
  echo "All Vid Save helper: its own Python is missing. Run the install line again." >&2
  exit 1
fi
exec "$PY" -B -m avs_helper
