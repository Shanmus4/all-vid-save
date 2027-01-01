#!/bin/bash
# Double click this file to remove the All Vid Save helper and its tools. Your saved videos stay.
cd "$(dirname "$0")" || exit 1
bash "./install/install_mac.sh" --remove
echo
read -r -p "Press Return to close this window. " _
