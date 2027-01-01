# ffmpeg.wasm (vendored, not edited except one line)

- `ffmpeg-core.js`, `ffmpeg-core.wasm`: @ffmpeg/core 0.12.10 (single thread build of FFmpeg for WebAssembly), licence GPL-2.0-or-later. Source: https://github.com/ffmpegwasm/ffmpeg.wasm and https://ffmpeg.org
- `classes.js`, `const.js`, `errors.js`, `index.js`, `types.js`, `utils.js`, `worker.js`: @ffmpeg/ffmpeg 0.12.15, licence MIT. One edit: in `const.js` the default web address of the core is replaced by an empty string, so nothing can be loaded from the internet.
- SHA-256 of the two core files is listed in `SHA256SUMS`. To check: `shasum -a 256 -c SHA256SUMS` inside this folder.
- The core files came from `npm pack @ffmpeg/core@0.12.10` on 1 Jan 2027 and are byte for byte as published.
