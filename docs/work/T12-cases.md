# T12: use cases, edge cases and known limits

Contract. Inputs: extension/, helper/, tests/. Do not load: downloaded media, keys. Check: both test suites pass (`node --test tests/*.test.mjs`, helper unittest), popup viewed with fake data.

## User flows
1. Open a page with one video, click the icon, press Save. File lands in ~/Downloads/AllVidSave/<site>/.
2. Page with several videos (a feed, a gallery): every one is listed as its own card, each with its own format and quality.
3. Video inside a player that hides its address (blob): one "page" card. yt-dlp works out the real video from the page address.
4. Audio only: choose MP3 or M4A. Video option is disabled for audio only items; audio options are disabled for silent clips.
5. Open the Downloads tab: progress, speed, time left, Cancel, then Play and Show in folder when done.
6. Settings: folder name, default quality, default format, folder per site, toolbar number. Saved at once.
7. Move to another page or tab: the list follows that tab only. Nothing is kept from the old page.

## Edge cases covered
| Case | What happens |
|---|---|
| Video segments (.ts, .m4s), tiny files, images, json | Ignored, so one video does not show as 300 cards |
| Same video seen twice (range requests, hash) | Merged into one card |
| More than 60 items on a tab | Capped |
| YouTube chunk requests | Ignored, the page card handles it |
| Copy protected (DRM), login, live, playlist | Refused with a plain message, no download starts |
| Same video pressed twice | Second press is blocked as a duplicate |
| Helper missing | Banner with the one command to run |
| Chrome closed during a download | Job is cancelled by the helper and shown as interrupted next time |
| Disk almost full | Helper refuses with a clear message |
| Local or private addresses (localhost, 192.168..., 127.1, 2130706433, names that resolve to a private address) | Refused by the helper |
| Stopped or failed download | Half file removed, stubborn process killed after 5 seconds |
| Only media files can be opened from the list | Scripts or apps in Downloads are refused |
| Pieces named seg-12.mp4, chunk_3.mp4, init.mp4 | Not listed as videos |
| Lookup fails | Failure remembered 30 seconds, so the popup does not hammer the site |
| Odd file names, slashes, dots, very long names | Cleaned, "(2)" added when the name exists |
| MP3 from a clip with no sound | Clear "no audio" message |
| Probe fails or times out | Card shows the reason and a Try again link |
| Hidden or 1 pixel videos | Ignored |
| Popup reopened mid download | Jobs come back from storage, progress continues |

## Known limits (honest list)
- A hostile site could still redirect yt-dlp to a private address after the helper checked the name (the check is done once, up front). Fine for a personal tool on public videos. Noted in validate.py as a shortcut.
- Not tested in a real Chrome yet since the helper moved to Application Support (2026-12-31): reload the extension and retry. After any helper change, re-run `bash helper/install_helper.sh` to refresh the copy.
- Sites that rebuild each request with one time tokens may fail when yt-dlp tries again. The extension forwards the page address as referer, which fixes most.
- DRM (Netflix, Disney, paid streams), logins and paywalls are out of scope on purpose.
- Chrome's popup closes when it loses focus. Downloads keep running in the background.
- Chrome only. Single videos only (no playlists).

## Main video versus side videos (2026-12-31)
- Each video on screen gets a weight: size on screen, more if playing, more if in view.
- "Small" if weight is under a quarter of the biggest, or under 160x90, or a muted looping preview that is not playing. Small ones go in a closed group "N small videos on this page".
- One video alone, or no size info, stays main. Two similar sizes are both main.
- Limit: a hidden (blob or protected) player has no size, so the page card rule applies. Nothing is deleted, only tucked away.
