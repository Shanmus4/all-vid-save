# Security

All Vid Save is a personal project, with no guarantee of fixes by a date.

## What it can see and do
- The extension reads the web addresses of media a page loads, and the page's video tags and metadata, only to list them in its popup.
- It saves a video only when you press Save. The helper program on your Mac runs yt-dlp and ffmpeg and writes only inside `~/Downloads/`.
- It never signs in and sends nothing to any server of its own. The helper refuses local network addresses.
- Cookies: none are read unless you switch on "Use my Chrome sign-in for YouTube" in Settings (off by default). Then, and only for YouTube addresses, yt-dlp reads the YouTube sign-in already in your Chrome so YouTube's robot check passes. It stays on your Mac, and no other site ever gets it. macOS may ask once to allow the read.

## Reporting a problem
Open a private security advisory on the GitHub repository, or an issue if nothing sensitive is in it. Please do not post real account data, cookies or tokens anywhere.
