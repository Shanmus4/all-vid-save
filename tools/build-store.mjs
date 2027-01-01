// Packs the Chrome Web Store zip from extension/. Needs only Node and the Mac's own `zip`.
// Run: node tools/build-store.mjs      Output in dist/ (not in git): all-vid-save-store-<version>.zip (upload to the store)
// and all-vid-save-helper-<version>.zip (attach to the GitHub release).
// The store edition differs from the GitHub one in three ways, all done here and nowhere else:
//   1. extension/src/edition.js says store: true (YouTube is left out, as the store requires)
//   2. manifest.json loses the "key" line (the store gives the extension its own ID)
//   3. nothing else: no code is minified or changed, so reviewers read the same files as GitHub readers
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "extension", "manifest.json"), "utf8"));
const version = manifest.version;
if (!existsSync(join(root, "extension", "vendor", "ffmpeg", "ffmpeg-core.wasm"))) { console.error("ffmpeg-core.wasm is missing. Run: node tools/fetch-ffmpeg-core.mjs"); process.exit(1); }
const work = mkdtempSync(join(tmpdir(), "avs-store-"));
const stage = join(work, "extension");
try {
  cpSync(join(root, "extension"), stage, { recursive: true });
  const edition = join(stage, "src", "edition.js");
  const src = readFileSync(edition, "utf8");
  if (!src.includes("{ store: false }")) throw new Error("edition.js does not hold the GitHub edition line");
  writeFileSync(edition, src.replace("{ store: false }", "{ store: true }"));
  const m = JSON.parse(readFileSync(join(stage, "manifest.json"), "utf8"));
  delete m.key;
  writeFileSync(join(stage, "manifest.json"), JSON.stringify(m, null, 2) + "\n");

  const files = [];
  (function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(relative(stage, p)); } })(stage);
  const stray = files.filter((f) => /(^|\/)\.|\.(map|md|log)$/.test(f));
  if (stray.length) throw new Error("stray files in the package: " + stray.join(", "));

  mkdirSync(join(root, "dist"), { recursive: true });
  const out = join(root, "dist", `all-vid-save-store-${version}.zip`);
  if (existsSync(out)) rmSync(out);
  execFileSync("zip", ["-X", "-r", "-q", out, "."], { cwd: stage });
  console.log(`Wrote ${relative(root, out)} (${files.length} files, version ${version})`);

  // The helper for the Mac, to attach to the GitHub release: people who install from the store still need it.
  const helperStage = join(work, "AllVidSave-helper");
  mkdirSync(helperStage);
  for (const f of ["avs_helper", "run_helper.sh", "install_helper.sh", "extension_id.txt"]) cpSync(join(root, "helper", f), join(helperStage, f), { recursive: true });
  execFileSync("find", [helperStage, "-name", "__pycache__", "-type", "d", "-prune", "-exec", "rm", "-rf", "{}", "+"]);
  const helperZip = join(root, "dist", `all-vid-save-helper-${version}.zip`);
  if (existsSync(helperZip)) rmSync(helperZip);
  execFileSync("zip", ["-X", "-r", "-q", helperZip, "AllVidSave-helper"], { cwd: work });
  console.log(`Wrote ${relative(root, helperZip)}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
