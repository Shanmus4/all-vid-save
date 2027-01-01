# Chrome Web Store listing text (copy and paste)

Everything below is ready to paste into the dashboard. Character limits are Google's.

## Product details tab

**Name** (from the manifest, not typed in the dashboard): All Vid Save

**Summary** (manifest `description`, 132 characters at most, already set):
Finds the public videos on the page you are viewing and saves them to your Downloads folder.

**Category:** Tools (or Productivity)

**Language:** English

**Detailed description:**

All Vid Save lists the public videos on the page you are viewing and saves the ones you choose to your Downloads folder, as MP4, MKV, MP3 or M4A.

HOW IT WORKS
Open a page with a video and press play. Click the All Vid Save icon. Each video it finds gets a card with its length and size. Pick a format and a quality, press Save, and follow progress in the Downloads tab. You can pause, continue, play the file or show it in its folder.

WHAT YOU GET
- One card for each video on the page, the main one first
- MP4, MKV, MP3 or M4A, and a quality list with the size of each choice
- A plain word next to each size: original (the file as the site serves it), repacked (same picture and sound, new wrapper) or converted (re-encoded)
- Playlists: save a whole playlist, up to 200 videos, into one folder
- Pause, continue and cancel; play the file or show it in its folder
- A short silent preview when you hover a card
- Your own folder name, default quality and default format

WHAT YOU NEED (macOS only for now)
Saving happens inside the extension: plain video and sound files, HLS and DASH streams are fetched and joined (or converted to MP4, MKV, MP3 or M4A) by a copy of ffmpeg that runs in the browser. Nothing else to install. Sites whose player hides the video address can use an optional helper program, described on the project page: https://github.com/Shanmus4/all-vid-save .

WHAT IT WILL NOT DO
- It does not work with YouTube.
- It does not save videos locked with DRM (Netflix, Disney+ and similar).
- It never signs in to any site and cannot get around paywalls or logins.
- It does not save live streams.
Only save videos you have the right to save, and respect each site's terms.

PRIVACY
No account, no tracking, no server of ours. The extension reads the addresses of the video a page loads, only to list them, and keeps them on your computer. Full policy: https://github.com/Shanmus4/all-vid-save/blob/main/PRIVACY.md

Open source (MIT): https://github.com/Shanmus4/all-vid-save

## Graphic assets (in this folder: `store/images/`)
| Slot | File | Size |
|---|---|---|
| Store icon | `extension/icons/icon128.png` (also inside the zip) | 128 x 128, drawing 96, clear edge 16 |
| Screenshot 1 | `screenshot-1-find.png` | 1280 x 800 |
| Screenshot 2 | `screenshot-2-quality.png` | 1280 x 800 |
| Screenshot 3 | `screenshot-3-format.png` | 1280 x 800 |
| Screenshot 4 | `screenshot-4-downloads.png` | 1280 x 800 |
| Small promo tile | `promo-small-440x280.png` | 440 x 280 |
| Marquee promo tile | `promo-marquee-1400x560.png` | 1400 x 560 |

Screenshots use invented clips and drawn pictures. No real video frame, person or brand appears.

## Additional fields
- Homepage URL: https://github.com/Shanmus4/all-vid-save
- Support URL: https://github.com/Shanmus4/all-vid-save/issues
- Mature content: leave off

## Privacy practices tab

**Single purpose description:**
Find the public videos on the page the user is viewing and save the ones the user chooses to their Downloads folder.

**Permission justifications:**
- nativeMessaging: Optional. Sites whose player hides the video address need yt-dlp, which a browser extension cannot run itself. The extension talks only to its own helper program (com.allvidsave.helper), which writes only inside the Downloads folder. Plain files, HLS and DASH are saved without it.
- downloads, downloads.open: Saves the finished video into the Downloads folder and opens it or shows it in its folder.
- offscreen: Runs the built in saver (ffmpeg.wasm joins and converts pieces in the browser) in a hidden page that can hold big files and start a worker.
- declarativeNetRequest: Sets the Referer header on the save's own requests, for that video's hosts only, while it runs, because some sites only hand out video to requests from their own page.
- webRequest: Reads the response headers of media requests the open page makes, to learn which video and audio files and streams the page loads. It only reads; it does not block or change any request.
- webNavigation: Starts a fresh video list when the user opens a new page or the page address changes.
- scripting: Runs a read only function in the open page when the user opens the extension window, to read the page's video tags, titles and lengths. It changes nothing on the page.
- storage: Keeps the user's settings and their list of recent downloads on their own computer.
- Host permission (all sites): Videos can be on any site. The extension must see the media requests and video tags of whichever page the user opens. No page data leaves the computer.

**Remote code:** No. All code is inside the package.

**Data usage (tick only these):**
- Website content (video addresses, titles, lengths and pictures of the open page), used only to show the list and to save the chosen file.
- Web history is not collected or stored beyond the open tab. If the form lists it as "Web history", tick it only if you read "the address of the open page" as history; the safe, honest answer is to tick **Website content** and explain in the policy. See PRIVACY.md.

**Certify all three statements** (no selling or transfer outside approved uses; not used for unrelated purposes; not used for credit or lending). All three are true.

**Privacy policy URL:** https://github.com/Shanmus4/all-vid-save/blob/main/PRIVACY.md

## Test instructions tab
The extension saves by itself, with nothing else to install. To test:
1. Open https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4 (a public sample video), click the extension icon, and press Save. The file appears in Downloads/AllVidSave/.
The optional helper (not needed for this test) is only for sites whose player hides the video address.
No account or password is needed anywhere.
