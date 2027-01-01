# T12: use cases, edge cases and known limits

Contract. Inputs: extension/, helper/, tests/. Do not load: downloaded media, keys. Check: both test suites pass (`node --test tests/*.test.mjs`, helper unittest), popup viewed with fake data.

## User flows
1. Open a page with one video, click the icon, press Save. File lands in ~/Downloads/AllVidSave/<site>/.
2. Page with several videos (a feed, a gallery): every one is listed as its own card, each with its own format and quality.
3. Video inside a player that hides its address (blob): one "page" card. yt-dlp works out the real video from the page address.
4. Audio only: choose MP3 or M4A. Video option is disabled for audio only items; audio options are disabled for silent clips.
5. Open the Downloads tab: progress, speed, time left, Cancel, then Play and Show in folder when done.
6. Settings: save location (picked in Finder or Explorer), ask each time, folder per site (off), folder per playlist (on), default quality and format, toolbar number. Saved at once.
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
| Picked folder (0.7.2): access ended after a restart | Pressing Save asks Chrome to allow it again; if refused, the video saves to Downloads and the card says so |
| Picked folder: Play | Small player tab reads the file back; Show in folder is hidden (Chrome does not know the path) |
| Picked folder with the optional helper | The helper cannot see it and saves to Downloads/AllVidSave |
| Helper missing (0.7.0) | No banner. Plain files, HLS and DASH save without it. Page, embed and playlist cards show a calm note that they need the optional helper |
| Video over about 500 MB, or the built in saver fails (toobig, ffmpeg, unsupported, failed) | Tried once more with the helper if installed, otherwise the first error is shown |
| HLS with SAMPLE-AES or a non identity key format, DASH with ContentProtection | Refused as copy protected, nothing saved |
| Live HLS or DASH | Refused as live |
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

## Thumbnails (2026-12-31, T16)
Picture order for a card: the page's own poster, then a still grabbed from the playing video (only if the site allows it and the frame is not black), then a picture matched by video length from a player whose address is hidden, then the page's shared og:image when the page has exactly one video, then the first frame of a plain video file shown by the popup, then the helper's thumbnail, then the film icon.
- Reddit keeps its player inside a shadow root; the scan now looks inside shadow roots.
- Limits: cross site video can taint the canvas, so no still can be grabbed; streams cannot be shown as a first frame; a page with several videos and no posters shows the film icon rather than a wrong picture.

## One video, many cards (2026-12-31, T18)
A player with a hidden address (blob) is saved from the page address; the same video also shows up as sniffed streams (HLS, DASH, file). The popup shows one card per video.
- Rule: when there is exactly one hidden main player, streams no page video accounts for are tagged as its twins. Cards are the same video when their lengths agree within 1.5 s. Audio never merges with video.
- If the page card fails to read (login needed, for example), a working twin stream takes its place. Twins that settle on a different length are shown separately.
- Limit: a page with two hidden main players does not collapse (cannot tell which stream belongs to which).

## Hover preview (2026-12-31, T19)
Rest the pointer 200 ms on a thumbnail and 5 seconds play, silent, looped, inside the popup.
- Plain video files play straight from the site (long files start 15 percent in).
- Streams and players: the helper cuts a small clip with yt-dlp and ffmpeg (480 px wide at most, under 1 MB, about 3 s to make). One clip at a time; if busy, the next hover tries again. Eight clips are kept in memory.
- If the helper cannot make a clip, that card keeps its still picture. No error is shown.
- Needs the helper copy refreshed: re-run the helper installer after updating. Without a helper, stream cards keep their still picture.
- Off when the system asks for reduced motion.

## How pages play video, and what All Vid Save does about each (2026-12-31, T26)
Written from how browsers and players work, and from what was built and tested here. Sites change often, so "covered" means "the method is handled", not "every site works".

| How the page plays video | Example | What we do | Result |
|---|---|---|---|
| A `<video src="file.mp4">` tag | Most small sites, blogs | The page scan reads the tag, its `<source>` children, poster and length | Covered |
| A plain file loaded by script | Gallery sites | The network watcher lists any response that is a video type or a video file name | Covered |
| HLS (`.m3u8`) or DASH (`.mpd`) playlists with a blob player | Vimeo, Reddit, many news sites | The network watcher lists the playlist; the page's hidden `blob:` player becomes one "page" card; the two are merged into one card | Covered |
| Microsoft Smooth Streaming (`.ism/Manifest`) and `.f4m` | Some broadcasters | Listed as MSS; yt-dlp decides whether it can read it | Listed, not proven on a live site |
| Player inside an iframe | YouTube, Vimeo, Dailymotion, Wistia, Streamable embeds | The scan reads frame addresses of known players and shows one EMBED card per frame. Other frames are ignored on purpose, so ad frames are not listed | Covered for the listed players |
| Player inside a shadow DOM | Reddit | The scan walks open shadow roots | Covered for open roots |
| Video only named in page markup | News and blog posts with `og:video`, JSON-LD `VideoObject`, `<link rel=alternate>` | The scan reads these and lists real media addresses; page addresses are skipped here | Covered |
| Sound only | Podcast pages with `<audio>` | The scan lists the file | Covered |
| Playlist pages | YouTube `list=`, `/playlist/` pages | A playlist card; the helper confirms it and counts the videos; "Save all" saves up to 200 into one folder | Covered, tested with a real public playlist |
| Fragments loaded as many small pieces (MSE) | YouTube's own player | The pieces are ignored; the page address goes to yt-dlp, which knows the site | Covered where yt-dlp supports the site |
| Server rendered, address only appears after a click | Many news sites | The network watcher sees the file when playback starts: press play, then Sync | Works after play |
| Closed shadow DOM or a cross origin frame the page hides | Some ad tech and custom players | The page cannot be read from outside. The network watcher still sees the stream. The tag and the picture may be missing | Partly |
| Live streams | Live events | Refused with a clear message | Out of scope |
| Login needed, members only, paid, private | Instagram stories from private accounts, courses | Refused. No login is done. The only cookie use is the opt in YouTube switch (below) | Out of scope on purpose |
| YouTube robot check ("Sign in to confirm you're not a bot") | Some Macs and networks | The card says so and keeps Save. Opt in switch in Settings: yt-dlp uses the YouTube sign in already in your Chrome, for YouTube addresses only | Works with the switch on (T45, owner said yes 31 Dec 2026) |
| MKV or MP4 the site does not serve (T44, owner 1 Jan 2027: default format follows the site, every size says original, repacked or converted) | H.264 only site saved as MKV; VP9 or AV1 only site saved as MP4 | A site's own MKV is saved as it is. H.264 to MKV is converted to HEVC (smaller). No H.264 to MP4 is converted to H.264 and AAC (bigger). The card, the Downloads line and the step name say "converted" | Covered |
| DRM (Widevine, FairPlay, PlayReady) | Netflix, Disney+, Prime Video, Apple TV+, Hulu, Max | Marked at once, before any lookup: by site name (a fixed list), and by the page asking the browser's protected module to play the video (`mediaKeys`). The card says "copy protected (DRM)" and has no Save button. The video is encrypted and the key only exists inside the browser's protected module. Getting around that breaks the rule of this project and copyright law in many countries | Out of scope on purpose |

Not done on purpose: reading the page's cookies (the extension never does; the only cookie use is the opt in YouTube switch, done by yt-dlp), signing in for the user, intercepting the DRM key, or recording the screen.

Instagram and similar sites: the extension never signs in and sends no cookies (the YouTube switch applies to YouTube only), so no account is involved in a save. That protects the account, but it also means many posts that need a login will be refused. The site's own rules about automated saving still apply, and its servers may slow down or block an address that asks too often. There is no promise either way.

### Netflix and similar (T26, answered 2026-12-31)
A way that works does not exist inside this project's rules. The video file is encrypted; the only thing that holds the key is a sealed part of the browser (or the phone and TV chips). Every known "way" is one of: stripping the key (illegal in many countries, and against the project brief), recording the screen (the same copyright problem, and low quality), or logging in as you (not done here). What the extension does instead: it recognises these sites and the browser's lock, says so plainly on the card, and does not show a Save button that would fail.
If a site only needs a login or a purchase but has no lock, that is a different case: still refused, because the project never signs in.

### YouTube Studio and raw player pieces (1 Jan 2027)
Studio's edit page plays the video through a raw stream piece ("videoplayback" on googlevideo or another host). That piece cannot be saved alone (403 outside the player), so it is never listed. The page offers the public watch address of the video instead. Limit: Studio only works for videos in your own channel; a private or unlisted video still needs the signed-in switch in Settings, and a video that is not yet public may be refused.
