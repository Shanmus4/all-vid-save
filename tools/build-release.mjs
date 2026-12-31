// Packs the two download-and-go zips for GitHub Releases: one for macOS, one for Windows.
// Run: node tools/build-release.mjs      Output in dist/ (not in git): all-vid-save-macos-<version>.zip, all-vid-save-windows-<version>.zip
// Each zip holds the GitHub edition of the extension, the helper, that system's installer and a START HERE note.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(join(root, "extension", "manifest.json"), "utf8")).version;

const START = {
  macos: `All Vid Save ${version} for Mac

1. Double click "Install on Mac.command".
   If the Mac says it cannot be opened: right click the file, choose Open, then Open again.
2. Wait for "Done" (about a minute; it downloads the video tools into your own user folder, no password asked).
3. In Chrome open chrome://extensions, switch on Developer mode, click Load unpacked and pick the folder the installer shows.

Full guide, troubleshooting and removal: https://github.com/Shanmus4/all-vid-save#readme
`,
  windows: `All Vid Save ${version} for Windows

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
