# All Vid Save

A personal Chrome extension that lists the videos on the page you are viewing and saves them to `~/Downloads/AllVidSave/`. Public videos only: no copy protected (DRM) streams, no logins, no paywalls.

## How it works
- The extension finds videos on the page and shows the main video first. Small side or preview videos sit in a closed group below.
- Saving is done by a small local helper program that runs `yt-dlp` and `ffmpeg` (both must already be on the Mac). Chrome starts it through "native messaging" (a safe, built in way for an extension to talk to a program on your computer).

## Setup (macOS, Chrome)
1. Open `chrome://extensions`, turn on Developer mode, choose "Load unpacked", pick the `extension` folder.
2. Run `bash helper/install_helper.sh`. It copies the helper to `~/Library/Application Support/AllVidSave/helper/` and tells Chrome where it is.
3. Reload the extension and open the popup on a page with a video.

Remove the helper again with `bash helper/install_helper.sh --remove`.

## Troubleshooting
- "Helper stopped / slow to start": re-run `bash helper/install_helper.sh`, reload the extension, reopen the popup.
- After changing anything in `helper/`, re-run the installer to refresh the copy Chrome uses.

## Tests
`node --test tests/*.test.mjs` and `cd helper && PYTHONPATH=. /usr/bin/python3 -B -m unittest discover -s tests -t .`
