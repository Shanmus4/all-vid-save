import test from "node:test";
import assert from "node:assert/strict";
import * as j from "../extension/src/jobs-model.js";

const mk = (o = {}) => j.newJob({ id: "a", title: "t", site: "s", mode: "video", height: 720, url: "https://a.com/v", ...o });

test("progress then done", () => {
  const job = mk();
  assert.ok(j.applyMessage(job, { type: "progress", phase: "download", done: 50, total: 200, speed: 1e6, eta: 3 }));
  assert.equal(job.state, "running");
  assert.equal(j.fraction(job), 0.25);
  j.applyMessage(job, { type: "progress", phase: "download", done: 40, total: 200 }); // out of order: never goes back
  assert.equal(job.done, 50);
  j.applyMessage(job, { type: "progress", phase: "convert", step: "Merger" });
  assert.equal(job.state, "converting");
  j.applyMessage(job, { type: "done", path: "/x/a.mp4", name: "a.mp4", size: 10 });
  assert.equal(job.state, "done");
  assert.equal(j.fraction(job), 1);
});

test("finished jobs ignore late messages", () => {
  const job = mk();
  j.applyMessage(job, { type: "cancelled" });
  assert.equal(j.applyMessage(job, { type: "progress", phase: "download", done: 9, total: 10 }), false);
  assert.equal(job.state, "cancelled");
});

test("unknown size gives null fraction; bad numbers are ignored", () => {
  const job = mk();
  j.applyMessage(job, { type: "progress", phase: "download", done: "x", total: null, speed: NaN, eta: undefined });
  assert.equal(j.fraction(job), null);
  assert.equal(job.speed, null);
});

test("error keeps the plain message", () => {
  const job = mk();
  j.applyMessage(job, { type: "error", code: "drm", message: "Copy protected" });
  assert.deepEqual(job.error, { code: "drm", message: "Copy protected" });
});

test("duplicate detection", () => {
  const a = mk();
  assert.ok(j.findDuplicate([a], { url: "https://a.com/v", mode: "video", height: 720 }));
  assert.equal(j.findDuplicate([a], { url: "https://a.com/v", mode: "mp3", height: null }), undefined);
  assert.equal(j.findDuplicate([a], { url: "https://a.com/v", mode: "video", height: 1080 }), undefined);
  j.applyMessage(a, { type: "done", path: "p", name: "n" });
  assert.equal(j.findDuplicate([a], { url: "https://a.com/v", mode: "video", height: 720 }), undefined); // may download again
});

test("trim drops oldest finished first, never a running one", () => {
  const list = [];
  for (let i = 0; i < j.MAX_JOBS + 5; i++) {
    const x = mk({ id: "j" + i }); x.createdAt = i;
    if (i > 0) x.state = "done";
    list.push(x);
  }
  const out = j.trim(list);
  assert.equal(out.length, j.MAX_JOBS);
  assert.ok(out.some((x) => x.id === "j0")); // oldest but still queued
});

test("markInterrupted", () => {
  const a = mk(), b = mk({ id: "b" });
  j.applyMessage(b, { type: "done", path: "p", name: "n" });
  assert.equal(j.markInterrupted([a, b]), true);
  assert.equal(a.state, "error");
  assert.equal(a.error.code, "interrupted");
  assert.equal(b.state, "done");
});

test("speed and eta text", () => {
  assert.equal(j.formatSpeed(2.5e6), "2.5 MB/s");
  assert.equal(j.formatSpeed(0), "");
  assert.equal(j.formatEta(30), "30 s left");
  assert.equal(j.formatEta(150), "3 min left");
  assert.equal(j.formatEta(-1), "");
});

test("a playlist job tracks which item is running and restarts the bar for each item", async () => {
  const { newJob, applyMessage, fraction } = await import("../extension/src/jobs-model.js");
  const j = newJob({ id: "p1", title: "Mix", site: "x", mode: "mkv", height: null, url: "https://a.com/l", playlist: true });
  applyMessage(j, { type: "progress", phase: "download", done: 50, total: 100, index: 1, count: 3 });
  assert.equal(fraction(j), 0.5);
  applyMessage(j, { type: "progress", phase: "download", done: 5, total: 100, index: 2, count: 3 });
  assert.deepEqual([j.index, j.count, fraction(j)], [2, 3, 0.05]);
  applyMessage(j, { type: "done", path: "/x/Mix/001.mkv", name: "Mix", size: 9, count: 3 });
  assert.equal(j.count, 3);
  assert.equal(j.state, "done");
});

test("a single video job ignores playlist fields", async () => {
  const { newJob, applyMessage } = await import("../extension/src/jobs-model.js");
  const j = newJob({ id: "s1", title: "One", site: "x", mode: "video", height: 720, url: "https://a.com/v" });
  applyMessage(j, { type: "progress", phase: "download", done: 5, total: 10, index: 2, count: 3 });
  assert.equal(j.index, null);
});

test("playlist remembers each finished video and reports overall progress", () => {
  const job = mk({ playlist: true });
  j.applyMessage(job, { type: "progress", phase: "download", index: 1, count: 4, item: "One", done: 50, total: 100 });
  assert.equal(job.item, "One");
  assert.equal(j.overall(job), 0.125); // 0 finished + half of the first, out of 4
  j.applyMessage(job, { type: "progress", phase: "download", index: 2, count: 4, item: "Two", done: 10, total: 100 });
  assert.deepEqual(job.finished, [{ i: 1, t: "One" }]);
  j.applyMessage(job, { type: "progress", phase: "download", index: 2, count: 4, item: "Two", done: 20, total: 100 });
  assert.equal(job.finished.length, 1); // the same item twice is not listed twice
  j.applyMessage(job, { type: "done", path: "/x", name: "list", size: 5, count: 4 });
  assert.equal(j.overall(job), 1);
  assert.deepEqual(job.finished.map((f) => f.t), ["One", "Two"]);
  assert.equal(j.overall(mk()), null); // a single video has no overall bar
});
