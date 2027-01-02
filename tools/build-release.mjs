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
  macos: `All Vid Save ${version} for Mac (optional helper)

Most sites work with the plain extension zip. This zip adds YouTube and players that hide their video.

1. Easiest: open the Terminal app, paste this one line and press Return (it downloads and installs by itself, nothing is blocked):
   curl -fsSL https://github.com/Shanmus4/all-vid-save/releases/latest/download/install-mac.sh | bash
   Or double click "Install on Mac.command". If the Mac says "Not Opened" (Apple could not verify it), press Done, then
   System Settings, Privacy & Security, Open Anyway, and double click the file again.
2. Wait until it says "installed" (about a minute the first time; no password asked).
3. First time only: in Chrome open chrome://extensions, switch on Developer mode, press Load unpacked. Finder has opened on the folder "AllVidSave-extension" (in your home folder) and its path is copied: in Chrome's window press Command+Shift+G, then Command+V, then Return, then Select.

Updating: paste the same line again (or download the newer zip and double click "Install on Mac.command"). The extension updates itself within a few minutes.
Removing: double click "Remove from Mac.command".
More help: https://github.com/Shanmus4/all-vid-save#readme
`,
  windows: `All Vid Save ${version} for Windows (optional helper)

Most sites work with the plain extension zip. This zip adds YouTube and players that hide their video.

1. Double click "Install on Windows.bat".
   If Windows shows a blue "protected your PC" box: click More info, then Run anyway.
2. Wait until it says "installed" (a few minutes the first time; it downloads about 200 MB into your own user folder, no administrator rights).
3. First time only: in Chrome open chrome://extensions, switch on Developer mode, click Load unpacked and pick the folder it shows.

Updating: download the newer zip and double click "Install on Windows.bat" again. The extension updates itself within a few minutes.
Removing: double click "Remove from Windows.bat".
This installer has not been tested on a real Windows PC yet. If something fails, please open an issue.
More help: https://github.com/Shanmus4/all-vid-save#readme
`,
};

const PER_OS = {
  macos: { files: [["installer/install_mac.sh", "install/install_mac.sh"], ["installer/Install on Mac.command", "Install on Mac.command"], ["installer/Remove from Mac.command", "Remove from Mac.command"]],
           helper: ["avs_helper", "run_helper.sh", "install_helper.sh", "extension_id.txt"] },
  windows: { files: [["installer/install_windows.ps1", "install/install_windows.ps1"], ["installer/Install on Windows.bat", "Install on Windows.bat"], ["installer/Remove from Windows.bat", "Remove from Windows.bat"]],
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
  // The one line installer for the Mac (see installer/get_mac.sh). Attached to the release under a fixed name so the link never changes.
  const get = join(root, "dist", "install-mac.sh");
  cpSync(join(root, "installer", "get_mac.sh"), get);
  chmodSync(get, 0o755);
  console.log(`Wrote ${relative(root, get)}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
