# All Vid Save

A personal Chrome extension that lists the videos on the page you are viewing and saves them to `~/Downloads/AllVidSave/`. Public videos only: no copy protected (DRM) streams, no logins, no paywalls.

![This page tab](docs/images/this-page.jpg) ![Downloads tab](docs/images/downloads.jpg)

*Screens use invented sample data.*

## What it does
- Shows one card per video on the open page, the main video first. Small side or preview videos sit in a closed group below.
- A small tag on each card says how the video is delivered: HLS, DASH, MP4, WEBM, MP3, HTML5 (a player on the page) or EMBED (a player in a frame).
- Formats: MP4, MKV, MP3, M4A. Every quality the video offers is listed, with its size. MKV: if the site has its own MKV it is saved as it is; if not, an H.264 video is converted to the smaller HEVC. MP4: if the site has no H.264 video, it is converted to H.264 so it plays everywhere (the file gets bigger). Where a conversion happens the card says "converted".
- Playlists: a playlist address shows a playlist card. "Save all" saves up to 200 items into one numbered folder.
- Hover a card to see a 5 second silent preview of its thumbnail. Reload looks at the page again.
- Files are named after the video's title.

## How it works
- The extension finds videos on the page (video tags, network responses, page metadata, known player frames) and shows them in the popup.
- Saving is done by a small local helper program that runs `yt-dlp` and `ffmpeg` (both must already be on the Mac). Chrome starts it through "native messaging" (a safe, built in way for an extension to talk to a program on your computer).
- It never signs in or sends anything to a server of its own. It reads no cookies, except the YouTube sign-in in your Chrome if you switch that on in Settings. See [SECURITY.md](SECURITY.md).
- What is covered and what is not (including DRM sites such as Netflix): [docs/work/T12-cases.md](docs/work/T12-cases.md).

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

## Legal
Only save videos you have the right to save. Public videos only. Respect each site's terms and the makers of the videos. Licence: [MIT](LICENSE). Third party programs: [THIRD_PARTY.md](THIRD_PARTY.md). Changes: [CHANGELOG.md](CHANGELOG.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
