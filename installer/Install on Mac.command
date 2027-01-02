#!/bin/bash
# Double click this file. If the Mac says "Not Opened": System Settings, Privacy & Security, press Open Anyway, then double click again.
cd "$(dirname "$0")" || exit 1
bash "./install/install_mac.sh"
status=$?
echo
read -r -p "Press Return to close this window. " _
exit $status
