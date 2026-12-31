# Third party software

All Vid Save does not include these programs. The release installers download them from their official sites into your user folder, and the helper calls them. You can also install them yourself (for example with Homebrew).

| Name | What it does here | Licence |
|---|---|---|
| yt-dlp | Reads video details and downloads | The Unlicense (public domain) |
| ffmpeg | Joins video and sound, converts, cuts the preview clip | LGPL or GPL, depending on how it was built |
| deno | Lets yt-dlp read YouTube's page code | MIT |
| Python (Windows installer only, embeddable copy) | Runs the helper | PSF licence |
| Plus Jakarta Sans (font, bundled in `extension/assets/fonts`) | Popup text | SIL Open Font Licence 1.1 |

yt-dlp supports many sites. Whether a site allows saving its videos is up to that site's terms and the law where you live.
