# All Vid Save

A Chrome extension that finds the public videos on the page you are viewing and saves them to your Downloads folder, as MP4, MKV, MP3 or M4A. You pick the quality and the format. It runs on a Mac.

![The list of videos found on a page](docs/images/this-page.png)
![Downloads, with progress, pause and play](docs/images/downloads.png)

*Both pictures use invented sample videos.*

## Before you start
You need all of these on your Mac:
- Google Chrome (version 116 or newer).
- Two free programs that do the saving: **yt-dlp** and **ffmpeg**. If you use Homebrew, this installs both: `brew install yt-dlp ffmpeg`.
- The small **helper** that comes with this project. Chrome cannot save files to your Mac by itself, so the extension asks the helper to do it. The helper only ever writes inside your Downloads folder.

Windows and Linux are not supported yet.

## Install
1. **Get the extension.**
   - From the Chrome Web Store: search for "All Vid Save" and press Add to Chrome. (Link goes here when it is live.)
   - Or from this page, for the newest version: press the green **Code** button, choose **Download ZIP**, unzip it, open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and pick the `extension` folder.
2. **Install the helper.** Open the Terminal app, then run the command below. It copies the helper to `~/Library/Application Support/AllVidSave/helper/` and tells Chrome where it is. It changes nothing else.
   ```bash
   cd "<the folder you unzipped>" && bash helper/install_helper.sh
   ```
   You should see two lines starting with `Wrote:` and `Undo:`.
3. **Restart the extension.** On `chrome://extensions`, press the reload arrow on All Vid Save.
4. **Pin it** (the puzzle piece in Chrome's toolbar, then the pin) so the icon is always there.

If you used the Chrome Web Store, the helper is in the zip named `all-vid-save-helper` on the [Releases](https://github.com/Shanmus4/all-vid-save/releases) page.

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
- **"Helper program not found":** run the helper install command again, then reload the extension and reopen the popup.
- **"Helper is slow to start":** wait a few seconds and open the popup again.
- **No videos found:** press play on the video, then press Reload in the popup.
- **A site refuses ("403"):** reload the page, play the video once, and try again.
- **After updating the project:** run the helper install command again so Chrome uses the new helper.
- **To remove the helper:** `cd "<the folder you unzipped>" && bash helper/install_helper.sh --remove`

## Your privacy
Nothing is sent to any server of ours. There is none. The extension reads the addresses of video that a page loads, only to list them in its window, and only while you look at it. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

## For developers
- Run the tests: `node --test tests/*.test.mjs` and `cd helper && PYTHONPATH=. /usr/bin/python3 -B -m unittest discover -s tests -t .`
- Pack the Chrome Web Store zip: `node tools/build-store.mjs` (output goes to `dist/`). How to publish it: [store/PUBLISH.md](store/PUBLISH.md).
- How it works: the extension finds videos (video tags, network responses, page metadata, known player frames) and shows them. Saving is done by the helper, which runs `yt-dlp` and `ffmpeg`. Chrome starts the helper through native messaging, a built in and safe way for an extension to talk to a program on your computer.
- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md). Third party programs: [THIRD_PARTY.md](THIRD_PARTY.md).

## Legal
Only save videos you have the right to save. Respect each site's terms and the people who made the videos. Licence: [MIT](LICENSE).
