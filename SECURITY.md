# Security

All Vid Save is a personal project, with no guarantee of fixes by a date.

## What it can see and do
- The extension reads the web addresses of media a page loads, and the page's video tags and metadata, only to list them in its popup.
- It saves a video only when you press Save. Plain files, HLS and DASH are fetched and joined by the extension itself (ffmpeg.wasm, a copy inside the extension) and saved with Chrome's downloader into your Downloads folder. For YouTube and hidden players the optional helper program runs yt-dlp and ffmpeg and writes only inside your Downloads folder.
- While a save runs, a temporary rule sets the Referer header for that video's own hosts, for requests from the extension only. It is removed when the save ends.
- It never signs in and sends nothing to any server of its own. The helper refuses local network addresses.
- The Chrome Web Store version leaves YouTube out completely (no cards, no lookups, no saves), because the store does not allow YouTube downloads.
- Cookies (GitHub version only): none are read unless you switch on "Use my Chrome sign-in for YouTube" in Settings (off by default). Then, and only for YouTube addresses, yt-dlp reads the YouTube sign-in already in your Chrome so YouTube's robot check passes. It stays on your Mac, and no other site ever gets it. macOS may ask once to allow the read.

## Reporting a problem
Open a private security advisory on the GitHub repository, or an issue if nothing sensitive is in it. Please do not post real account data, cookies or tokens anywhere.
