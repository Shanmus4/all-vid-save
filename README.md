# All Vid Save

A Chrome extension that finds the public videos on the page you are viewing and saves them to your Downloads folder, as MP4, MKV, MP3 or M4A. You pick the quality and the format. It runs on a Mac or a Windows PC.

![The list of videos found on a page](docs/images/this-page.png)
![Downloads, with progress, pause and play](docs/images/downloads.png)

*Both pictures use invented sample videos.*

## Install (Mac or Windows, about 3 minutes)
No Terminal, no Homebrew, no Python install, no administrator password. One download, one double click.

1. Go to the [Releases page](https://github.com/Shanmus4/all-vid-save/releases/latest) and download the zip for your computer:
   - **Mac:** `all-vid-save-macos-<version>.zip`
   - **Windows 10 or 11:** `all-vid-save-windows-<version>.zip`
2. Unzip it, and keep the folder somewhere you will not delete.
3. Double click the installer inside:
   - **Mac:** `Install on Mac.command`. If the Mac says it cannot be opened, right click the file, choose **Open**, then **Open** again.
   - **Windows:** `Install on Windows.bat`, then type `1`. If Windows shows a blue "protected your PC" box, press **More info**, then **Run anyway**.
4. Wait for **Done**. The installer downloads the video tools (yt-dlp, ffmpeg, deno) from their official sites, checks them against their published checksums and puts them in your own user folder. On Windows it also puts a private copy of Python there. Nothing is installed system wide.
5. In Chrome, open `chrome://extensions`, switch on **Developer mode** (top right), press **Load unpacked** and pick the `extension` folder the installer shows you.
6. Pin All Vid Save (the puzzle piece in Chrome's toolbar, then the pin).

What the installer changes, and nothing else:

| | Mac | Windows |
|---|---|---|
| Tools, helper, extension copy | `~/Library/Application Support/AllVidSave/` | `%LOCALAPPDATA%\AllVidSave\` |
| Tells Chrome where the helper is | one file in `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` | one registry entry under `HKEY_CURRENT_USER\Software\Google\Chrome\NativeMessagingHosts\` |
| Your videos | `Downloads/AllVidSave/` | `Downloads\AllVidSave\` |

**Update:** download the newer zip and run its installer again. **Remove:** run the same installer with `--remove` on the Mac (`bash install/install_mac.sh --remove`), or run `Install on Windows.bat` and type `2`. Your saved videos stay.

**Honest status:** the Mac installer is tested. The Windows installer and helper are written to the same design and their logic is unit tested, but they have not been run on a real Windows PC yet. If something fails there, please [open an issue](https://github.com/Shanmus4/all-vid-save/issues) with the text the installer printed.

### Other ways to install
- **Chrome Web Store:** not published yet. A store copy leaves YouTube out, as the store requires, and still needs the helper from the Releases page.
- **From source (developers):** press **Code**, then **Download ZIP**, load the `extension` folder as above, and on a Mac run `cd "<the folder you unzipped>" && bash helper/install_helper.sh`. This path expects yt-dlp and ffmpeg to be installed already, for example with `brew install yt-dlp ffmpeg`.

Requirements: Google Chrome 116 or newer. Linux is not supported yet.

## How to use it
1. Open a page that has a video and press play, so the page loads it.
2. Click the All Vid Save icon. The **This page** tab lists every video it found, the main one first. Small side or preview videos wait in a closed group at the bottom.
3. On a card, pick the **format** and the **quality**. The size is shown next to each quality, with one word:
   - **original**: the exact file the site serves.
   - **repacked**: the same picture and sound in a different wrapper. Fast, and nothing is lost.
   - **converted**: the picture or sound is re-encoded. It takes longer and the size changes.
4. Press **Save**. Open the **Downloads** tab to watch progress. You can pause, continue, cancel, play the file or show it in its folder.
5. Files go to `Downloads/AllVidSave/`, in a folder for each site, named after the video.

Handy things:
- **Default** (first item in a card's format list) follows your Settings choice. The default "Same as the website" picks, for the quality on screen, the format that needs the least work.
- **Playlists** show one playlist card. **Save all** saves up to 200 videos into one numbered folder.
- **Hover** over a card to see a short silent preview.
- **Reload** (the arrows at the top) looks at the page again. Use it after pressing play.
- **Settings** (the sliders at the top): folder name, default quality, default format, folder for each site, number on the toolbar icon.

## What it will not do
- No videos that are locked with DRM (Netflix, Disney+, Prime Video and similar). Their video is encrypted, and this project does not try to open it.
- No logins and no paywalls. It never signs in anywhere for you.
- The Chrome Web Store version does not work with YouTube, because the store does not allow it. The version on this page has an optional YouTube mode, which is off until you turn it on in Settings.
- Live streams are not saved.

More detail on what works and what does not: [docs/work/T12-cases.md](docs/work/T12-cases.md).

## If something goes wrong
- **"Helper program not found":** run the installer again, then reload the extension on `chrome://extensions` and reopen the popup. On Windows, make sure the unzipped folder was not deleted and that Chrome (not another Chromium browser) is the one you use.
- **"Helper is slow to start":** wait a few seconds and open the popup again.
- **No videos found:** press play on the video, then press Reload in the popup.
- **A site refuses ("403"):** reload the page, play the video once, and try again.
- **After updating:** download the newer zip and run its installer again so Chrome uses the new helper.
- **Windows installer stops with a download error:** check your internet or company firewall (it needs github.com and python.org), then run it again. It is safe to repeat.
- **To remove everything:** see **Update** and **Remove** above.

## Your privacy
Nothing is sent to any server of ours. There is none. The extension reads the addresses of video that a page loads, only to list them in its window, and only while you look at it. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## For developers
- Run the tests: `node --test tests/*.test.mjs` and `cd helper && PYTHONPATH=. /usr/bin/python3 -B -m unittest discover -s tests -t .`
- Pack the release zips for GitHub: `node tools/build-release.mjs` (the Mac and Windows downloads, output in `dist/`). Pack the Chrome Web Store zip: `node tools/build-store.mjs`. How to publish it: [store/PUBLISH.md](store/PUBLISH.md).
- Mac and Windows differences in the helper live in one file, `helper/avs_helper/osdep.py`.
- How it works: the extension finds videos (video tags, network responses, page metadata, known player frames) and shows them. Saving is done by the helper, which runs `yt-dlp` and `ffmpeg`. Chrome starts the helper through native messaging, a built in and safe way for an extension to talk to a program on your computer.
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md). Third party programs: [THIRD_PARTY.md](THIRD_PARTY.md).

## Legal
Only save videos you have the right to save. Respect each site's terms and the people who made the videos. Licence: [MIT](LICENSE).
