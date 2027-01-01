# All Vid Save

A Chrome extension that finds the public videos on the page you are viewing and saves them to your Downloads folder, as MP4, MKV, MP3 or M4A. You pick the quality and the format. It works on its own inside Chrome, on Mac, Windows and Linux. An optional helper adds YouTube and a few more sites.

![The list of videos found on a page](docs/images/this-page.png)
![Downloads, with progress, pause and play](docs/images/downloads.png)

*Both pictures use invented sample videos.*

## Install (Mac, Windows and Linux, about 2 minutes)
Nothing to install besides the extension. No Terminal, no Homebrew, no Python, no administrator password.

1. Go to the [Releases page](https://github.com/Shanmus4/all-vid-save/releases/latest) and download **`all-vid-save-extension-<version>.zip`**.
2. Unzip it and keep the folder somewhere you will not delete.
3. In Chrome, open `chrome://extensions`, switch on **Developer mode** (top right), press **Load unpacked** and pick the unzipped `AllVidSave-extension/extension` folder.
4. Pin All Vid Save (the puzzle piece in Chrome's toolbar, then the pin).

That is all. Open a page with a video, press play, click the icon, press **Save**.

### What works with only the extension
Saving happens inside the extension, using a copy of ffmpeg that runs in the browser (it is in the zip, so nothing is fetched from the internet):
- Plain video and sound files (MP4, WebM, MKV, MP3 and so on).
- HLS streams (`.m3u8`), including the ones locked with a plain AES-128 key, which is not DRM.
- DASH streams (`.mpd`), where picture and sound come separately.
- Any of those saved as **MP4, MKV, MP3 or M4A**. Picture and sound are joined, and converted only when needed.
- Up to about 500 MB per video. A bigger one is refused with a clear message, and the optional helper below can save it.

### What needs the optional helper
A helper program on your computer (yt-dlp and ffmpeg) is only needed for:
- **YouTube** and other sites where the page hides the real video address behind a player.
- Playlists (**Save all**).
- Very large videos.

If a video needs it and it is not installed, the card says so. To add it, download the zip for your system from the same Releases page and double click its installer:
- **Mac:** `all-vid-save-macos-<version>.zip`, then `Install on Mac.command` (right click, **Open**, if the Mac complains).
- **Windows 10 or 11:** `all-vid-save-windows-<version>.zip`, then `Install on Windows.bat` and type `1` (it prints the extension folder at the end; if a blue "protected your PC" box appears: **More info**, then **Run anyway**).

The installer downloads yt-dlp, ffmpeg and deno from their official sites, checks each against its published checksum and keeps everything in your own user folder. It then tells Chrome where the helper is.

| | Mac | Windows |
|---|---|---|
| Helper, tools, extension copy | `~/Library/Application Support/AllVidSave/` | `%LOCALAPPDATA%\AllVidSave\` |
| Tells Chrome where the helper is | one file in `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` | one registry entry under `HKEY_CURRENT_USER\Software\Google\Chrome\NativeMessagingHosts\` |
| Your videos (both ways of saving) | `Downloads/AllVidSave/` | `Downloads\AllVidSave\` |

**Remove the helper:** on the Mac, open Terminal, type `bash ` (with a space), drag `install/install_mac.sh` from the unzipped Mac folder into the window, type ` --remove` and press Return. On Windows, run `Install on Windows.bat` again and type `2`. Your saved videos stay.

**Honest status:** the extension's saver is tested in a real Chrome with generated clips (plain MP4 and WebM, HLS with separate sound, encrypted HLS, DASH, and all four formats). The Mac helper installer is tested. The Windows helper and installer are covered by unit tests and a careful read, but have not run on a real Windows PC, so if something fails there please [open an issue](https://github.com/Shanmus4/all-vid-save/issues) with what it printed.

### Update to a newer version (you already have it installed)
**If you installed with the Windows or Mac installer** (the `.bat` or `.command` file):
1. Download the newer zip for your system from the Releases page and unzip it anywhere.
2. Run the installer again. On Windows type **3** (update only, quick). On Mac it just runs.
3. The last screen prints the extension folder. In Chrome open `chrome://extensions` and press the round **reload arrow** on the All Vid Save card. If the card points at another folder, remove it and **Load unpacked** the folder the installer printed.

**If you loaded the plain extension zip:**
1. Download the new `all-vid-save-extension-<version>.zip` and unzip it **over the same folder** you loaded before (replace all files).
2. Open `chrome://extensions` and press the reload arrow on the All Vid Save card.

Your settings stay either way.

### Other ways to install
- **Chrome Web Store:** not published yet. A store copy leaves YouTube out, as the store requires.
- **From source (developers):** clone the repository, run `node tools/fetch-ffmpeg-core.mjs` once (it downloads the 32 MB ffmpeg.wasm from npm and checks its checksum; it is not kept in git), then load the `extension` folder as above. The "Download ZIP" button on GitHub does not include that file, so use the release zip instead.

Requirements: Google Chrome 116 or newer.

## How to use it
1. Open a page that has a video and press play, so the page loads it.
2. Click the All Vid Save icon. The **This page** tab lists every video it found, the main one first. Small side or preview videos wait in a closed group at the bottom.
3. On a card, pick the **format** and the **quality**. The size is shown next to each quality, with one word:
   - **original**: the exact file the site serves.
   - **repacked**: the same picture and sound in a different wrapper. Fast, and nothing is lost.
   - **converted**: the picture or sound is re-encoded. It takes longer and the size changes.
4. Press **Save**. Open the **Downloads** tab to watch progress. You can pause, continue, cancel, play the file or show it in its folder.
5. Files go to `Downloads/AllVidSave/`, named after the video, unless you chose another folder. To change that, see **Choose where videos go** below.

Handy things:
- **Default** (first item in a card's format list) follows your Settings choice. The default "Same as the website" picks, for the quality on screen, the format that needs the least work.
- **Playlists** (optional helper) show one playlist card. **Save all** saves up to 200 videos, numbered, into their own folder (or straight into the folder if you turn that off in Settings).
- **Hover** over a card to see a short silent preview. Plain files preview on their own; streams and hidden players need the optional helper for this.
- **Reload** (the arrows at the top) looks at the page again. Use it after pressing play.
- **Settings** (the sliders at the top): save location, ask where to save each video, folder for each site (off), folder for each playlist (on), default quality, default format, number on the toolbar icon.
- **Choose where videos go:** in Settings press **Choose folder** and pick any folder in Finder or Explorer. **Use Downloads** goes back to the default. Turn on **Ask where to save each video** to pick a folder every time. A picked folder applies to videos the extension saves itself; the optional helper (YouTube, playlists) always saves to `Downloads/AllVidSave/`. After restarting Chrome it may ask once to allow the folder again; it does so when you press Save.

## What it will not do
- No videos that are locked with DRM (Netflix, Disney+, Prime Video and similar). Their video is encrypted, and this project does not try to open it.
- No logins and no paywalls. It never signs in anywhere for you.
- The Chrome Web Store version does not work with YouTube, because the store does not allow it. The version on this page has an optional YouTube mode, which is off until you turn it on in Settings.
- Live streams are not saved.

More detail on what works and what does not: [docs/work/T12-cases.md](docs/work/T12-cases.md).

## If something goes wrong
- **"This video needs the optional helper program":** the video is on a site whose player hides its address (YouTube, for example). Install the helper as described above, then reload the extension on `chrome://extensions`. On Windows, make sure the unzipped folder was not deleted and that Chrome (not another Chromium browser) is the one you use.
- **"This video is too large for the built in converter":** the video is over about 500 MB. The optional helper can save it.
- **"Helper is slow to start":** wait a few seconds and open the popup again.
- **No videos found:** press play on the video, then press Reload in the popup.
- **A site refuses ("403"):** reload the page, play the video once, and try again.
- **After updating the helper:** download the newer zip and run its installer again so Chrome uses the new helper.
- **Windows installer stops with a download error:** check your internet or company firewall (it needs github.com and python.org), then run it again. It is safe to repeat.
- **To remove everything:** remove the extension on `chrome://extensions`, delete its unzipped folder, and remove the helper as described above if you installed it. Your saved videos stay in `Downloads/AllVidSave/`.

## Your privacy
Nothing is sent to any server of ours. There is none. The extension reads the addresses of video that a page loads, only to list them in its window, and only while you look at it. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## For developers
- Raw clone: run `node tools/fetch-ffmpeg-core.mjs` first (see Install). Run the tests: `node --test tests/*.test.mjs`, the real browser check `node tests/e2e/run.mjs` (needs ffmpeg and a Chromium from Playwright), and `cd helper && PYTHONPATH=. /usr/bin/python3 -B -m unittest discover -s tests -t .`
- Pack the release zips for GitHub: `node tools/build-release.mjs` (the Mac and Windows downloads, output in `dist/`). Pack the Chrome Web Store zip: `node tools/build-store.mjs`. How to publish it: [store/PUBLISH.md](store/PUBLISH.md).
- Mac and Windows differences in the helper live in one file, `helper/avs_helper/osdep.py`.
- How it works: the extension finds videos (video tags, network responses, page metadata, known player frames) and shows them. Saving is done by the extension itself (`extension/engine/`: stream readers for HLS and DASH, a downloader, and ffmpeg.wasm in an offscreen page) or, for YouTube and hidden players, by the helper, which runs `yt-dlp` and `ffmpeg`. Chrome starts the helper through native messaging, a built in and safe way for an extension to talk to a program on your computer.
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md). Third party programs: [THIRD_PARTY.md](THIRD_PARTY.md).

## Legal
Only save videos you have the right to save. Respect each site's terms and the people who made the videos. Licence: [MIT](LICENSE).
