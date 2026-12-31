import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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
