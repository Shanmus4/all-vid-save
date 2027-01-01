# Third party software

The extension includes ffmpeg.wasm (below). It does not include yt-dlp, deno or a full ffmpeg: the optional helper's installers download those from their official sites into your user folder, or you can install them yourself (for example with Homebrew).

| Name | What it does here | Licence |
|---|---|---|
| ffmpeg.wasm 0.12 (`@ffmpeg/core` 0.12.10 and `@ffmpeg/ffmpeg` 0.12.15, in `extension/vendor/ffmpeg`) | Joins and converts video inside the browser when no helper is used | Core: GPL-2.0-or-later (it contains x264 and x265). Wrapper: MIT. Source: github.com/ffmpegwasm/ffmpeg.wasm |
| yt-dlp | Reads video details and downloads | The Unlicense (public domain) |
| ffmpeg | Joins video and sound, converts, cuts the preview clip | LGPL or GPL, depending on how it was built |
| deno | Lets yt-dlp read YouTube's page code | MIT |
| Python (Windows installer only, embeddable copy) | Runs the helper | PSF licence |
| Plus Jakarta Sans (font, bundled in `extension/assets/fonts`) | Popup text | SIL Open Font Licence 1.1 |

yt-dlp supports many sites. Whether a site allows saving its videos is up to that site's terms and the law where you live.
