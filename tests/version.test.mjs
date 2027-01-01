import { test } from "node:test";
import assert from "node:assert/strict";
import { isNewerVersion } from "../extension/src/version.js";

test("isNewerVersion compares dotted numbers, not text", () => {
  assert.equal(isNewerVersion("0.7.3", "0.7.2"), true);
  assert.equal(isNewerVersion("0.10.0", "0.9.9"), true); // 10 is more than 9, even though "1" sorts before "9"
  assert.equal(isNewerVersion("1.0", "0.9.9"), true);
  assert.equal(isNewerVersion("0.7.2", "0.7.2"), false);
  assert.equal(isNewerVersion("0.7.1", "0.7.2"), false);
  assert.equal(isNewerVersion("0.7.2.0", "0.7.2"), false);
});

test("isNewerVersion never says yes to junk", () => {
  for (const bad of [undefined, null, "", "abc", "0.7.x", "0.7.3-beta", "1..2"]) assert.equal(isNewerVersion(bad, "0.7.2"), false, String(bad));
  assert.equal(isNewerVersion("0.7.3", undefined), false);
});
