// Downloads ffmpeg-core.wasm (32 MB, too big for git) from the npm registry into extension/vendor/ffmpeg and checks its SHA-256.
// Run once after cloning: node tools/fetch-ffmpeg-core.mjs     The release zips already contain the file.
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "extension", "vendor", "ffmpeg");
const TARBALL = "https://registry.npmjs.org/@ffmpeg/core/-/core-0.12.10.tgz";
const WANTED = readFileSync(join(dir, "SHA256SUMS"), "utf8").split("\n").find((l) => l.endsWith("ffmpeg-core.wasm")).split(/\s+/)[0];
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const target = join(dir, "ffmpeg-core.wasm");

if (existsSync(target) && sha(target) === WANTED) { console.log("ffmpeg-core.wasm is already in place and matches."); process.exit(0); }
const tmp = mkdtempSync(join(tmpdir(), "avs-ffmpeg-"));
try {
  const res = await fetch(TARBALL);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  writeFileSync(join(tmp, "core.tgz"), Buffer.from(await res.arrayBuffer()));
  execFileSync("tar", ["-xzf", join(tmp, "core.tgz"), "-C", tmp, "package/dist/umd/ffmpeg-core.wasm"]);
  const got = join(tmp, "package", "dist", "umd", "ffmpeg-core.wasm");
  if (sha(got) !== WANTED) throw new Error("checksum does not match SHA256SUMS, file not used");
  writeFileSync(target, readFileSync(got));
  console.log("ffmpeg-core.wasm downloaded and verified.");
} finally { rmSync(tmp, { recursive: true, force: true }); }
