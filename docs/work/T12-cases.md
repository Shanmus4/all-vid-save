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
| Local or private addresses (localhost, 192.168...) | Refused by the helper |
| Odd file names, slashes, dots, very long names | Cleaned, "(2)" added when the name exists |
| MP3 from a clip with no sound | Clear "no audio" message |
| Probe fails or times out | Card shows the reason and a Try again link |
| Hidden or 1 pixel videos | Ignored |
| Popup reopened mid download | Jobs come back from storage, progress continues |

## Known limits (honest list)
- Not tested in a real Chrome yet: Chrome starting the helper from the Documents folder (macOS may ask permission), and a full download from a live page. First real run is the owner's check.
- Sites that rebuild each request with one time tokens may fail when yt-dlp tries again. The extension forwards the page address as referer, which fixes most.
- DRM (Netflix, Disney, paid streams), logins and paywalls are out of scope on purpose.
- Chrome's popup closes when it loses focus. Downloads keep running in the background.
- Chrome only. Single videos only (no playlists).
