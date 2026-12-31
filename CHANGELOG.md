# Changelog

Dates are the day the change was pushed. Versions follow `extension/manifest.json`.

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
