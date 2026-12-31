#!/bin/sh
# Chrome starts this file. It runs the helper with the Mac's own Python (no extra installs).
cd "$(dirname "$0")" || exit 1
exec /usr/bin/python3 -B -m avs_helper
