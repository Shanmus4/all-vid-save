# All Vid Save

A personal Chrome extension that lists the videos on the page you are viewing and saves them to `~/Downloads/AllVidSave/`. Public videos only: no copy protected (DRM) streams, no logins, no paywalls.

![This page tab](docs/images/this-page.jpg) ![Downloads tab](docs/images/downloads.jpg)

*Screens use invented sample data.*

## What it does
- Shows one card per video on the open page, the main video first. Small side or preview videos sit in a closed group below.
- A small tag on each card says how the video is delivered: HLS, DASH, MP4, WEBM, MP3, HTML5 (a player on the page) or EMBED (a player in a frame).
- Formats: MP4, MKV, MP3, M4A. The default is "Same as the website": the card picks, for the quality on screen, the format that needs the least work (original, then repacked, then converted) (you can change it in Settings, or on any card; the first entry in a card's "Save as" list, "Default", goes back to following it). Every quality is listed with its size and one word that says what you get: **original** (the file as the site serves it), **repacked** (same picture and sound in a new wrapper, nothing re-encoded) or **converted** (re-encoded, which takes time and changes the size: H.264 saved as MKV becomes the smaller HEVC; a site with no H.264 saved as MP4 becomes H.264, which is bigger). The Downloads list keeps that word.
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
