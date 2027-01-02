import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { EDITION } from "../extension/src/edition.js";

test("the repository always holds the GitHub edition; only the store build flips it", () => {
  assert.equal(EDITION.store, false);
  assert.match(readFileSync(new URL("../extension/src/edition.js", import.meta.url), "utf8"), /Object\.freeze\(\{ store: false \}\)/);
});

test("the store zip has YouTube switched off, no dev key, and the right icon", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync: read, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = fileURLToPath(new URL("..", import.meta.url));
  const version = JSON.parse(read(join(root, "extension/manifest.json"), "utf8")).version;
  execFileSync("node", [join(root, "tools/build-store.mjs")], { cwd: root, stdio: "pipe" });
  const out = mkdtempSync(join(tmpdir(), "avs-zipcheck-"));
  try {
    execFileSync("unzip", ["-q", join(root, `dist/all-vid-save-store-${version}.zip`), "-d", out]);
    assert.match(read(join(out, "src/edition.js"), "utf8"), /\{ store: true \}/);
    const m = JSON.parse(read(join(out, "manifest.json"), "utf8"));
    assert.equal(m.key, undefined);
    assert.ok(m.description.length <= 132);
    assert.ok(m.name.length <= 45);
    for (const p of Object.values(m.icons)) assert.ok(read(join(out, p)).length > 0);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("the macOS and Windows release zips each hold the extension, the helper, their own installer and a start note", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync: read, existsSync, statSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = fileURLToPath(new URL("..", import.meta.url));
  const version = JSON.parse(read(join(root, "extension/manifest.json"), "utf8")).version;
  execFileSync("node", [join(root, "tools/build-release.mjs")], { cwd: root, stdio: "pipe" });
  {
    const out = mkdtempSync(join(tmpdir(), "avs-relcheck-"));
    try {
      execFileSync("unzip", ["-q", join(root, `dist/all-vid-save-extension-${version}.zip`), "-d", out]);
      const top = join(out, "AllVidSave-extension");
      for (const f of ["START HERE.txt", "extension/manifest.json", "extension/vendor/ffmpeg/ffmpeg-core.wasm", "extension/engine/job.js", "extension/offscreen/offscreen.html"]) assert.ok(existsSync(join(top, f)), `extension zip is missing ${f}`);
      assert.equal(existsSync(join(top, "helper")), false, "the plain extension zip holds no helper");
    } finally { rmSync(out, { recursive: true, force: true }); }
  }
  const want = {
    macos: ["install/install_mac.sh", "Install on Mac.command", "Remove from Mac.command", "helper/run_helper.sh", "helper/install_helper.sh"],
    windows: ["install/install_windows.ps1", "Install on Windows.bat", "Remove from Windows.bat", "helper/run_helper.bat"],
  };
  for (const os of Object.keys(want)) {
    const out = mkdtempSync(join(tmpdir(), "avs-relcheck-"));
    try {
      execFileSync("unzip", ["-q", join(root, `dist/all-vid-save-${os}-${version}.zip`), "-d", out]);
      const top = join(out, `AllVidSave-${os}`);
      for (const f of ["START HERE.txt", "extension/manifest.json", "helper/avs_helper/main.py", "helper/extension_id.txt", ...want[os]]) {
        assert.ok(existsSync(join(top, f)), `${os} zip is missing ${f}`);
      }
      assert.match(read(join(top, "extension/src/edition.js"), "utf8"), /\{ store: false \}/, "release zips are the GitHub edition");
      assert.ok(JSON.parse(read(join(top, "extension/manifest.json"), "utf8")).key, "the fixed extension ID key must stay");
      assert.equal(existsSync(join(top, "helper/avs_helper/__pycache__")), false);
      if (os === "macos") assert.ok(statSync(join(top, "Install on Mac.command")).mode & 0o100, "the double click file must be executable");
      if (os === "windows") assert.match(read(join(top, "START HERE.txt"), "utf8"), /\r\n/, "Windows notes use Windows line breaks");
    } finally { rmSync(out, { recursive: true, force: true }); }
  }
});

test("the Windows installer pins the same Python as the launcher expects and only uses the user's own folders", () => {
  const ps = readFileSync(new URL("../installer/install_windows.ps1", import.meta.url), "utf8");
  assert.match(ps, /LOCALAPPDATA/);
  assert.match(ps, /HKCU:/);
  assert.doesNotMatch(ps, /HKLM|Run[Aa]s|-Verb/i, "no administrator rights");
  const bat = readFileSync(new URL("../helper/run_helper.bat", import.meta.url), "utf8");
  assert.match(bat, /\.\.\\python\\python\.exe/);
});

test("both installers end with the extension folder and a short first time / updating note, and ask nothing", () => {
  for (const [file, say] of [["install_windows.ps1", /Say "\s+\$ExtDst"/], ["install_mac.sh", /say "\s+\$SHOWN"/]]) {
    const text = readFileSync(new URL("../installer/" + file, import.meta.url), "utf8");
    const end = text.slice(text.lastIndexOf("is installed."));
    assert.match(end, say, file + " prints the extension folder");
    assert.match(end, /First time:/, file + " has first time steps");
    assert.match(end, /Updating:\s+nothing to do/, file + " says updating needs nothing");
    assert.match(end, /reload arrow/, file + " still says how to reload by hand");
    assert.ok(end.split("\n").length < 24, file + " keeps the ending short");
  }
  const bat = readFileSync(new URL("../installer/Install on Windows.bat", import.meta.url), "utf8");
  assert.doesNotMatch(bat, /set \/p/i, "the Windows installer asks no question");
  assert.doesNotMatch(bat, /-Remove/, "removing is a separate file");
  assert.match(readFileSync(new URL("../installer/Remove from Windows.bat", import.meta.url), "utf8"), /-Remove/);
  for (const f of ["install_windows.ps1", "install_mac.sh"]) {
    assert.match(readFileSync(new URL("../installer/" + f, import.meta.url), "utf8"), /only the extension and the helper are updated/, f + " skips the big downloads when the tools exist");
  }
});

test("the one line Mac installer is a valid script, Mac only, asks nothing, and the README line points at the release asset", () => {
  const script = readFileSync(new URL("../installer/get_mac.sh", import.meta.url), "utf8");
  assert.equal(spawnSync("bash", ["-n", fileURLToPath(new URL("../installer/get_mac.sh", import.meta.url))]).status, 0);
  assert.match(script, /uname -s/);
  assert.match(script, /trap 'rm -rf "\$tmp"' EXIT/);
  assert.doesNotMatch(script, /\bsudo\b|\bread -/);
  const line = "curl -fsSL https://github.com/Shanmus4/all-vid-save/releases/latest/download/install-mac.sh | bash";
  assert.ok(readFileSync(new URL("../README.md", import.meta.url), "utf8").includes(line), "README has the line");
  assert.ok(readFileSync(new URL("../tools/build-release.mjs", import.meta.url), "utf8").includes(line), "START HERE has the line");
});

test("the Mac helper brings its own Python, checked by checksum, and the extension goes in a visible folder", () => {
  const inst = readFileSync(new URL("../installer/install_mac.sh", import.meta.url), "utf8");
  assert.match(inst, /install_python/);
  assert.match(inst, /sha_of "\$tmp\/python\.tar\.gz"/, "Python is checked against its published checksum");
  assert.match(inst, /SHOWN="\$HOME\/AllVidSave-extension"/, "the extension folder is in the home folder, not in Library");
  assert.doesNotMatch(inst, /xcode-select/, "the installer no longer asks for the Mac's own Python");
  const run = readFileSync(new URL("../helper/run_helper.sh", import.meta.url), "utf8");
  assert.match(run, /\.\.\/python\/bin\/python3/);
  assert.doesNotMatch(run.replace(/^#.*$/gm, ""), /\/usr\/bin\/python3/, "never starts the Mac's own Python: that is what opens Apple's Python windows");
  assert.match(inst, /selftest/, "the installer starts the helper once before it says installed");
});
