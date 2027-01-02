#!/bin/bash
# Double click this file. If the Mac says "Not Opened": paste in Terminal: cd ~/Downloads/AllVidSave-macos && xattr -dr com.apple.quarantine . ; bash install/install_mac.sh  (or System Settings, Privacy & Security, Open Anyway)
cd "$(dirname "$0")" || exit 1
bash "./install/install_mac.sh"
status=$?
echo
read -r -p "Press Return to close this window. " _
exit $status
