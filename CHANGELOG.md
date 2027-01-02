# Changelog

Dates are the day the change was pushed. Versions follow `extension/manifest.json`.

## 0.7.11

- **Mac: the helper can no longer start the Mac's own Python.** If its private Python is missing it now stops with a short message instead of falling back to Apple's Python, which is what opened the "Python framework is damaged" window again and again.
- The helper launcher is replaced at the very start of the installer, before any download, so an old launcher cannot survive a failed install.
- Before it says "installed", the installer starts Python, yt-dlp, ffmpeg, ffprobe and deno once and then the helper itself, exactly as Chrome does. If one cannot run, it names that one and stops.
- A Terminal running under Rosetta on an Apple silicon Mac now gets the right downloads.

## 0.7.10

- **Mac: the helper no longer needs the Mac's own Python.** The installer downloads a private copy of Python (25 MB, checked against its published checksum) and the helper uses it. This fixes "Python framework is damaged or can't be opened" on another MacBook, and the "install developer tools" window. Macs that already have the helper get it the next time the installer runs.
- **Mac: the extension folder is easy to find.** It now lives in your home folder as `AllVidSave-extension` (not in the hidden Library folder). When the installer ends, Finder opens on it and its path is copied, so in Chrome's Load unpacked window you press Command+Shift+G, Command+V, Return, Select. Chrome does not allow installing an extension on a Mac without Load unpacked unless it comes from the Chrome Web Store.
- If you loaded the old hidden folder before: it stays as a shortcut to the new folder, so nothing breaks.

## 0.7.9

- **Mac: one line installs everything.** In Terminal: `curl -fsSL https://github.com/Shanmus4/all-vid-save/releases/latest/download/install-mac.sh | bash`. It downloads the newest Mac zip and installs it, so there is nothing to unzip and the Mac blocks nothing (a file fetched this way is not marked "from the internet"). Run it again to update. The release carries the script as `install-mac.sh`. The double click file still works; it is explained in the README.

## 0.7.8

- Mac: if the Mac says "Not Opened", one line pasted in Terminal clears the "downloaded" mark and runs the installer: `cd ~/Downloads/AllVidSave-macos && xattr -dr com.apple.quarantine . ; bash install/install_mac.sh`. It is in the README, in START HERE.txt and in the release notes. Open Anyway still works.

## 0.7.7

- Mac install help fixed. Newer macOS shows "Not Opened" and no longer offers right click, Open. The README and the zip's instructions now say: press Done, System Settings, Privacy & Security, Open Anyway, then double click the file again.

## 0.7.6

- **Save to** shows the chosen folder in its own box, and a long name is cut in the middle so the start and the end stay visible. Hover it to see the whole name. Chrome only tells an extension a picked folder's name, never the full path, so the drive and parent folders cannot be shown.
- The playlist switch now says what it does: "Videos from a playlist go in a sub folder named after the playlist."

## 0.7.5

- **Choose folder always opens Finder or Explorer directly.** The small "Choose a folder" window is gone. 0.7.4 opened it on every Mac with Chrome 154 or newer, which was wrong for Macs where the popup stays open. Known Chrome bug (issue 570122817): on a Mac with Stage Manager on, Chrome can close the popup when the Finder window closes; if that happens, open Settings and choose the folder again.

## 0.7.3

- **Choose folder** now opens Finder or Explorer straight from the popup, with no extra window. (The small window was removed in 0.7.5.)
- **Updating is one step.** Run the same installer again (no menu to answer). It skips the big downloads when the tools are already there, and the extension reloads itself within a few minutes, because the helper tells it a newer version is on disk. Plain extension zip users still press the reload arrow.
- The Windows installer no longer asks 1, 2 or 3. Removing is its own file: `Remove from Windows.bat`, and `Remove from Mac.command` on the Mac.
- The installers end with a short note: the extension folder, what to do the first time, and that updating needs nothing.

## 0.7.2

- New: **Choose folder** in Settings opens Finder or Explorer. Videos the extension saves itself go into that folder. **Use Downloads** goes back to Downloads/AllVidSave. The optional helper cannot see a picked folder and keeps saving to Downloads/AllVidSave.
- Settings order: where to save, ask where to save each video, folder for each site (now **off** by default), folder for each playlist (new, **on**), then quality and format. The typed folder name setting is gone. Hints are shorter.
- Chrome asks again for access to a picked folder after a restart. Pressing Save is the moment it asks. If access is gone, the video still saves to Downloads and the card says so.
- Play on a video saved into a picked folder opens a small player tab (Chrome cannot open such files itself). Show in folder is hidden for those, because Chrome does not know the path.
- Playlists: with the playlist folder switched off, the videos go straight into the folder as `Title - 001 - Name`.
- Installers (Mac and Windows) end with the extension folder and two short step lists: first time, and update. The Windows installer has option 3, update only (no big downloads), and keeps the extension folder in place so Chrome's reload arrow is enough.

## 0.7.1

- New: choose where videos go. Settings has "Ask where to save each video" (Chrome's save window opens for each one, so any folder works) and a button that opens Chrome's own download settings to move the whole Downloads folder. The folder name setting still picks the sub folder. The save window applies to videos the extension saves itself; the optional helper still writes to Downloads.

## 0.7.0

- New: the extension saves by itself. No helper, yt-dlp or ffmpeg install is needed for plain video and sound files, HLS streams (also with a plain AES-128 key) and DASH streams, saved as MP4, MKV, MP3 or M4A. The pieces are fetched by the extension and joined or converted with ffmpeg.wasm, which runs in the browser from a copy that ships inside the extension (`extension/vendor/ffmpeg`, nothing is loaded from the internet).
- The helper is now optional. It is used for YouTube and other sites whose player hides the video address, for playlists, and as a second try when the built in saver fails or the video is over about 500 MB.
- Some sites only give video to requests that come from their own page. While a save runs, a temporary in memory rule sets Referer for that video's own hosts only, and is removed at the end.
- Files are saved with Chrome's own downloader into `Downloads/AllVidSave/<site>/`. Play and Show in folder use Chrome's download list.
- New permissions: `downloads`, `downloads.open`, `offscreen`, `declarativeNetRequest`. The extension's content security policy adds `wasm-unsafe-eval`, which WebAssembly needs.
- New download: `all-vid-save-extension-<version>.zip`, the extension alone. The Mac and Windows zips are now the optional helper bundles.
- Tested in a real Chromium with generated clips: plain MP4 and WebM, HLS (with separate sound), encrypted HLS, DASH, MP3 and M4A, a 400 MB file, pause then cancel, a missing video, a real page with a video tag and a stream. `node tests/e2e/run.mjs`.
- The zips are about 10 MB bigger because of ffmpeg.wasm.

## 0.6.0

- New: one download per system. The Releases page now has `all-vid-save-macos-<version>.zip` and `all-vid-save-windows-<version>.zip`. Each holds the extension, the helper and an installer you double click. The installer downloads yt-dlp, ffmpeg and deno from their official sites, checks each against its published checksum and keeps everything in your own user folder. No Homebrew, no Terminal, no administrator password. On Windows it also keeps a private copy of Python for the helper. `node tools/build-release.mjs` packs both.
- The helper now runs on Windows as well. Everything that differs between the two systems is in one file, `helper/avs_helper/osdep.py` (tool folders, starting and stopping downloads, opening files, raw stdin and stdout). File names are also made safe for Windows (reserved names such as CON, no trailing dots).
- The Mac installer also looks in `~/Library/Application Support/AllVidSave/bin` first, then Homebrew and the system folders, so an existing Homebrew setup keeps working.
- Not tested on a real Windows PC yet. The Windows logic is covered by unit tests that pretend to be Windows; the PowerShell installer and the double click file have been read but not run.
- README: install is now "download, unzip, double click".

## 0.5.0

- New: a Chrome Web Store edition. `node tools/build-store.mjs` packs it. It is the same code with YouTube left out (no cards, no lookups, no saves, and the YouTube sign-in switch is hidden), because the store does not allow YouTube downloads. The GitHub edition is unchanged; `extension/src/edition.js` holds the one switch and the repository always keeps the GitHub value.
- The store zip also drops the development `key` line from the manifest. A second zip holds the helper for people who install from the store.
- The 128 px icon now follows the store rule: a 96 px drawing with a 16 px clear edge.
- The helper installer accepts several extension IDs (one per line in `helper/extension_id.txt`), so the GitHub copy and the store copy can both use it.
- Docs: a user guide in README, a privacy policy (PRIVACY.md), store listing text and a step by step publish guide in `store/`, and store pictures (4 screenshots, small and marquee tiles) drawn from invented clips.
- On YouTube pages the store edition says plainly that YouTube is not supported.

## 0.4.4

- The default format now follows the quality on screen, not the whole video. It is the format that needs the least work at that quality (original, then repacked, then converted). For a YouTube video that means MP4 (original) at 1080p and below, and MKV (repacked) at 1440p and 2160p, because YouTube serves those in WebM and neither MP4 nor MKV can be the site's own file there. Change the quality and the "Default" format moves with it. This replaces the whole-video rule of 0.4.2.

## 0.4.3

- A piece of a site's own player stream (the "videoplayback" address, seen on YouTube Studio) is never listed as a video any more. It always answered "403", and the real video was the card next to it. The check is now one shared rule (`isPlayerChunk`) for the network watcher and for video tags, so the same junk cannot come in by a second door. When a video tag only offers such a piece, the page itself is offered to the helper instead.
- A YouTube Studio page (`studio.youtube.com/video/ID/edit`) now offers the public watch address of that video.
- The "Save as" list has a first entry, "Default · MP4" (or whatever the default is). It follows your Settings choice, and "Same as the website" is worked out per video. Picking a format by hand still works; picking Default again goes back to following it.
- MP4 and MKV were already listed at every quality, each row marked original, repacked or converted. Nothing is hidden.

## 0.4.2

- "Same as the website" is now chosen for the whole video, not for the quality on screen. It picks the format that needs the fewest conversions across every quality in the list, so a video such as a 4K YouTube one (H.264 only up to 1080p) starts as MKV, which is repacked at every quality, and not as MP4, which would show "converted" for 4K and 1440p and "original" for the rest. If you pick MP4 yourself, the list still shows the truth for each quality.

## 0.4.1

- The default format is now "Same as the website". Each card works out which format the site serves as it is (for YouTube that is MP4) and starts there. Old settings that still hold the previous default move to this one; a format you pick yourself is kept.
- Every size, in the card, the quality list and Downloads, now carries one word: **original** (the file as the site serves it), **repacked** (same picture and sound in a new wrapper, such as YouTube's VP9 saved as MKV) or **converted** (re-encoded). Before, "original" was never said, so two lists with no note could not be told apart.
- MP4 whose sound is not AAC or MP3 (for example Opus) is now marked converted too, because the sound is re-encoded.
- MP3 is always shown as converted; M4A as original when the site's sound is already M4A.

## 0.4.0

- MKV and MP4 now follow what the site really serves. A site's own MKV is saved as it is. With no MKV, an H.264 video is converted to the smaller HEVC. For MP4, a site with no H.264 video is converted to H.264 and AAC so it plays everywhere (the file gets bigger, and the size shown is a guess marked "~"). Where a conversion happens the card says "converted", the Downloads line says "(converted)", and the step after the download says "Converting to MP4" or "Converting to MKV".
- New Settings switch, off by default: "Use my Chrome sign-in for YouTube". For YouTube addresses only, yt-dlp uses the YouTube sign-in already in Chrome, which passes YouTube's robot check. macOS may ask once to allow it. If that fails the card says so.
- The robot check note on a card now points to this switch for YouTube.

## 0.3.2

- The "of" figure under a download bar no longer changes while it runs. A video comes down as picture then sound, and a site's total is often a guess that moves; the popup now adds the streams together and keeps one total.
- Cancel shows only after Pause, so a stray tap cannot throw a download away.
- When a video has no MKV of its own, the card says "converted" next to its size, the Downloads card says "(converted)", and the step after the download reads "Converting to MKV".

## 0.3.1

- MKV now makes the file smaller. A video the site only offers as H.264 is converted to HEVC when saved as MKV (about half the size at the same look), using the Mac's own video chip first. Videos already in VP9, AV1 or HEVC are kept as they are. If the result is not smaller, the original file stays.
- The size shown for MKV follows this. A leading "~" means a guess.
- A site's robot check (for example YouTube asking this Mac to prove it is not a robot) is no longer reported as "needs a login or payment". It now says what it is, and Save stays available.

## 0.3.0

- Pause and Continue for any download. While paused nothing runs; Continue picks up where it stopped. A paused download can be cancelled.
- A playlist is saved one video at a time. Its card lists every video with its own state and size, and each can be left out (or put back) while the list runs. A video that fails no longer stops the rest and shows why.
- "This page" marks a video that is already being saved (Saving, Paused, with progress) and opens Downloads when pressed, so it is not saved twice.
- File size follows the format and quality you pick. MKV shows the smaller size when the site offers a smaller video format for it. A leading "~" means a guess from bitrate and length.
- Sizes are back: on cards, for playlists (total length), and in Downloads (done of total, and for a playlist the total so far).
- The playlist mark is grey like the video mark.

## 0.2.2

- Own dropdown menus for format, quality and settings (no native menus), with arrow keys and Escape.
- Each card has a small mark in its top right corner: video, playlist or sound only.
- The Settings button turns into Close while Settings is open.
- Playlist downloads show one bar for the whole list, the video being saved now with its own bar, and a list of the ones already saved.
- Download cards keep a fixed size while speed and time left change.
- Hover preview plays up to 10 seconds and loops.
- A playlist address that holds no videos (for example a signed out home feed) is no longer shown as a playlist.
- Motion: cards, menus, views, switches and removals now move in and out.
- Safer when a page reloads or changes video: old cards stop their preview and their lookups, and a replaced tab drops its list.

## 0.2.1 (2026-12-31)
- Fix: the page scan crashed inside every page (a helper function was outside the part Chrome copies into the page), so no video was found. Now covered by a test that runs the scan the way Chrome does.
- Sync is renamed Reload. The empty message has a plain icon, no green disc.
- Reload turns its icon and softens the list while it works; it never moves on hover.
- Wider toast message. About is shorter.
- Locked (DRM) sites such as Netflix are marked at once, with no Save button. A plain web page that holds no video is no longer shown as a video.

## 0.2.0 (2026-12-31)
- Playlists: a YouTube `list=` address or a `/playlist/` page shows one playlist card with the video count. "Save all" saves every item into a numbered folder, up to 200 items.
- MKV is a new format next to MP4, MP3 and M4A. It keeps the original video and sound, so nothing is re-encoded.
- Every quality the video offers is listed (up to 30), including sites that only name the height in a label such as "720p".
- Better file names: a stock name such as "media" or "20128621" is replaced by the real title when the lookup finds one.
- Each card has a small tag for how the video is delivered: HLS, DASH, MSS, MP4, WEBM, MP3, HTML5 or EMBED.
- More hiding places are read: page metadata (`og:video`), JSON-LD `VideoObject`, known player frames, `<audio>`, Smooth Streaming manifests.
- Hover anywhere on a card to play a 5 second silent preview of its thumbnail.
- Sync button next to Settings (and inside the empty message).
- Settings has an About block with version, author, licence and links.
- Rounded window with a soft glow; thin grey outline on thumbnails only.
- Downloads list: the round icon shows the kind (video, audio, playlist) and its colour shows the state.

## 0.1.0 (2026-12-31)
- First version: finds video on the open page, one card per video, saves through yt-dlp and ffmpeg.
