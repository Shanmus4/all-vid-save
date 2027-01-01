# Privacy policy for All Vid Save

Last updated: 1 Jan 2027

All Vid Save does not collect your data and has no server. This page says exactly what it touches, so you can check.

## What the extension reads
- The web addresses of video and audio files that the page you are viewing loads, and the page's video tags and details (title, length, picture). This is how it builds the list in its window.
- The address and title of the open tab, to name the saved file and to ask the helper about the right page.

This stays on your computer. It is held in memory while you browse and is dropped when you close the tab.

## What is stored
- Your settings (default quality and format, a few switches, and the folder you picked: Chrome keeps a permission handle to it, not its path), and the list of your recent downloads (title, site, size, state). These are kept in Chrome's own extension storage on your computer. Removing the extension removes them.

## What leaves your computer
- Nothing is sent to the developer or to any analytics, advertising or tracking service.
- When you press Save, the helper program on your computer asks the website that hosts the video for that video, the same way your browser would. The site sees an ordinary request from your computer.
- Sites may be asked for a short preview picture when you hover a card.

## What is not collected or sold
No personal information, no account details, no cookies, no browsing history is collected, sold or shared. Nothing is used for advertising, credit or lending. The Chrome Web Store version does not read cookies or sign in to any site. The version on GitHub has one optional switch, off by default, that lets the saving program use your own YouTube sign-in on your own Mac; it never leaves your computer.

## Permissions, and why
| Permission | Why |
|---|---|
| Access to all sites | To see which videos any page you open loads. It reads only; it changes no page. |
| webRequest | To notice video files and streams as a page loads them. |
| webNavigation | To start a fresh list when you open a new page. |
| scripting | To read the open page's video tags and details when you open the window. |
| storage | To keep your settings, your recent downloads list and the folder you picked. |
| nativeMessaging | To talk to the optional helper program on your computer that saves YouTube and other sites whose player hides the video. |
| downloads | To save the finished video into your Downloads folder, and to open it or show it in its folder. |
| offscreen | To run the built in saver (it joins and converts video with ffmpeg in the browser) in a hidden page that can hold big files. |
| declarativeNetRequest | To set the Referer header on a save's own requests, for that video's hosts only, while it runs. Some sites only hand out video to requests that look like they come from their own page. |

## The helper program
The helper is a small program you install on your own computer. It runs `yt-dlp` and `ffmpeg`, refuses addresses on your local network, and writes only inside your Downloads folder.

## Children
The extension is not aimed at children and collects nothing from anyone.

## Changes and contact
If this policy changes, the date above changes and the change is listed in [CHANGELOG.md](CHANGELOG.md). Questions: open an issue at https://github.com/Shanmus4/all-vid-save/issues
