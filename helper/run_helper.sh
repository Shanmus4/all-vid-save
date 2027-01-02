#!/bin/sh
# Chrome starts this file. It runs the helper with the private Python the installer put next to the helper folder
# (so a missing or damaged Python on the Mac cannot stop it), or the Mac's own Python if that copy is not there.
HERE="$(cd "$(dirname "$0")" && pwd)" || exit 1
cd "$HERE" || exit 1
PY="$HERE/../python/bin/python3"
[ -x "$PY" ] || PY=/usr/bin/python3
exec "$PY" -B -m avs_helper
