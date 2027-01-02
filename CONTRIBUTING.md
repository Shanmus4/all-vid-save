# Contributing

Small fixes are welcome. Keep changes small and tested.

## Run the checks
```bash
node tools/fetch-ffmpeg-core.mjs   # once after cloning: downloads the 32 MB ffmpeg.wasm (not kept in git)
node --test tests/*.test.mjs
node tests/e2e/run.mjs   # real Chromium, generated clips, needs ffmpeg installed
cd helper && PYTHONPATH=. python3 -B -m unittest discover -s tests -t .
bash tools/guard.sh   # run before a commit: blocks media files, keys and private paths
node tools/build-release.mjs   # extension, Mac and Windows zips and install-mac.sh into dist/
# Publish: gh release create vX.Y.Z dist/all-vid-save-*-X.Y.Z.zip dist/install-mac.sh --notes-file <(sed s/{{version}}/X.Y.Z/g tools/release-notes.md)
node tools/build-store.mjs   # Chrome Web Store zip into dist/
```

The repository always holds the GitHub edition (`extension/src/edition.js` says `store: false`). Only the build script flips it for the store zip. Never commit `store: true`.

## Rules of the project
- Public videos only. No DRM bypass, no login or paywall bypass, no cookie reading.
- One home for every value: colours, sizes and timings live at the top of `extension/popup/popup.css`; facts shown in About live in `extension/src/about.js`.
- Hover changes colour only. Motion is for presses, first appearance and real loading, and it respects the reduced motion setting.
- A bug fix goes with a test that fails without it.
- Never commit downloads, cookies, keys or real personal data. The sample data in `tests/` is invented.
