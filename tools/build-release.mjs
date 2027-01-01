// Packs the two download-and-go zips for GitHub Releases: one for macOS, one for Windows.
// Run: node tools/build-release.mjs      Output in dist/ (not in git): all-vid-save-macos-<version>.zip, all-vid-save-windows-<version>.zip
// all-vid-save-extension-<version>.zip is the main download: only the extension, no helper, no installer. It saves plain files, HLS and DASH by itself.
// The macOS and Windows zips add the optional helper (yt-dlp and ffmpeg) with a double click installer, for YouTube and sites whose player hides the video.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(join(root, "extension", "manifest.json"), "utf8")).version;
if (!existsSync(join(root, "extension", "vendor", "ffmpeg", "ffmpeg-core.wasm"))) { console.error("ffmpeg-core.wasm is missing. Run: node tools/fetch-ffmpeg-core.mjs"); process.exit(1); }

const START = {
  extension: `All Vid Save ${version}

1. Unzip this file and keep the folder somewhere you will not delete.
2. In Chrome open chrome://extensions and switch on Developer mode (top right).
3. Click Load unpacked and pick the unzipped folder.
4. Pin All Vid Save from the puzzle icon, open a page with a video and press play, then click the icon.

Nothing else to install. It saves plain video files and HLS or DASH streams by itself.
YouTube and sites whose player hides the video need the optional helper: get the Mac or Windows zip from the same Releases page.
Full guide: https://github.com/Shanmus4/all-vid-save#readme
`,
  macos: `All Vid Save ${version} for Mac (with the optional helper)

This zip is for YouTube and sites whose player hides the video. For everything else the plain extension zip is enough.

1. Double click "Install on Mac.command".
   If the Mac says it cannot be opened: right click the file, choose Open, then Open again.
2. Wait for "Done" (about a minute; it downloads the video tools into your own user folder, no password asked).
3. In Chrome open chrome://extensions, switch on Developer mode, click Load unpacked and pick the folder the installer shows.

Full guide, troubleshooting and removal: https://github.com/Shanmus4/all-vid-save#readme
`,
  windows: `All Vid Save ${version} for Windows (with the optional helper)

This zip is for YouTube and sites whose player hides the video. For everything else the plain extension zip is enough.

1. Double click "Install on Windows.bat" and type 1.
   If Windows shows a blue "protected your PC" box: click More info, then Run anyway.
2. Wait for "Done" (a few minutes; it downloads about 200 MB of video tools into your own user folder, no administrator rights needed).
3. In Chrome open chrome://extensions, switch on Developer mode, click Load unpacked and pick the folder the installer shows.

The Windows installer has not been tested on a real Windows PC yet. If something fails, please open an issue.
Full guide, troubleshooting and removal: https://github.com/Shanmus4/all-vid-save#readme
`,
};

const PER_OS = {
  macos: { files: [["installer/install_mac.sh", "install/install_mac.sh"], ["installer/Install on Mac.command", "Install on Mac.command"]],
           helper: ["avs_helper", "run_helper.sh", "install_helper.sh", "extension_id.txt"] },
  windows: { files: [["installer/install_windows.ps1", "install/install_windows.ps1"], ["installer/Install on Windows.bat", "Install on Windows.bat"]],
             helper: ["avs_helper", "run_helper.bat", "extension_id.txt"] },
};

const work = mkdtempSync(join(tmpdir(), "avs-release-"));
try {
  mkdirSync(join(root, "dist"), { recursive: true });
  {
    const stage = join(work, "extension", "AllVidSave-extension");
    mkdirSync(stage, { recursive: true });
    cpSync(join(root, "extension"), join(stage, "extension"), { recursive: true });
    writeFileSync(join(stage, "START HERE.txt"), START.extension);
    const out = join(root, "dist", `all-vid-save-extension-${version}.zip`);
    if (existsSync(out)) rmSync(out);
    execFileSync("zip", ["-X", "-r", "-q", out, "AllVidSave-extension"], { cwd: join(work, "extension") });
    console.log(`Wrote ${relative(root, out)}`);
  }
  for (const [os, spec] of Object.entries(PER_OS)) {
    const top = `AllVidSave-${os}`;
    const stage = join(work, os, top);
    mkdirSync(join(stage, "install"), { recursive: true });
    cpSync(join(root, "extension"), join(stage, "extension"), { recursive: true });
    mkdirSync(join(stage, "helper"));
    for (const f of spec.helper) cpSync(join(root, "helper", f), join(stage, "helper", f), { recursive: true });
    for (const [from, to] of spec.files) {
      cpSync(join(root, from), join(stage, to));
      if (/\.(sh|command)$/.test(to)) chmodSync(join(stage, to), 0o755);
    }
    if (os === "macos") chmodSync(join(stage, "helper", "run_helper.sh"), 0o755);
    writeFileSync(join(stage, "START HERE.txt"), os === "windows" ? START[os].replace(/\n/g, "\r\n") : START[os]);
    execFileSync("find", [stage, "(", "-name", "__pycache__", "-o", "-name", ".DS_Store", ")", "-prune", "-exec", "rm", "-rf", "{}", "+"]);
    const out = join(root, "dist", `all-vid-save-${os}-${version}.zip`);
    if (existsSync(out)) rmSync(out);
    execFileSync("zip", ["-X", "-r", "-q", out, top], { cwd: join(work, os) });
    console.log(`Wrote ${relative(root, out)}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
