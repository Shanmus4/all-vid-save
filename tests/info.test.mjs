import test from "node:test";
import assert from "node:assert/strict";
import { heightsFrom, streamInfo, fileInfo, isDirect, codecKinds } from "../extension/engine/info.js";
import { cleanName, savePath } from "../extension/src/names.js";

test("qualities: one entry per height, tallest first, the richest stream wins, sizes from bandwidth and length", () => {
  const list = heightsFrom([{ height: 720, bandwidth: 2e6 }, { height: 1080, bandwidth: 5e6 }, { height: 720, bandwidth: 3e6 }, { height: null, bandwidth: 9e6 }], 100);
  assert.deepEqual(list.map((q) => q.h), [1080, 720]);
  assert.equal(list[1].size, 37500000); // 3 Mbit/s for 100 s
  assert.equal(list[0].kinds.video, "remux");
  assert.equal(heightsFrom([{ height: 480, bandwidth: 1e6, audioBandwidth: 128000 }], 10)[0].size, Math.round((1128000 / 8) * 10));
  assert.equal(heightsFrom([{ height: 480 }], 10)[0].size, null);
});

test("a stream with only sound has no heights and no video formats", () => {
  const info = streamInfo({ qualities: [], duration: 60, hasVideo: false });
  assert.equal(info.has_video, false);
  assert.deepEqual(info.heights, []);
  assert.equal(info.audio_kinds.mp3, "recode");
});

test("codec strings tell picture from sound; silence on the matter means a normal video", () => {
  assert.deepEqual(codecKinds("avc1.64001f,mp4a.40.2"), { video: true, audio: true });
  assert.deepEqual(codecKinds("mp4a.40.2"), { video: false, audio: true });
  assert.deepEqual(codecKinds("avc1.4d401e"), { video: true, audio: false });
  assert.deepEqual(codecKinds(""), { video: true, audio: true });
});

test("plain files: what is original and what is repacked", () => {
  assert.deepEqual(fileInfo({ kind: "file", ext: "mp4" }).kinds, { video: "original", mkv: "remux" });
  assert.deepEqual(fileInfo({ kind: "file", ext: "webm" }).kinds, { video: "remux", mkv: "remux" });
  assert.deepEqual(fileInfo({ kind: "file", ext: "mkv" }).kinds, { video: "remux", mkv: "original" });
  assert.equal(fileInfo({ kind: "audio", ext: "mp3" }).audio_kinds.mp3, "original");
  assert.equal(fileInfo({ kind: "audio", ext: "ogg" }).audio_kinds.mp3, "recode");
  assert.equal(fileInfo({ kind: "audio", ext: "mp3" }).has_video, false);
  assert.equal(fileInfo({ kind: "file", ext: "mp4", duration: 100 }).audio_sizes.mp3, 3062500);
});

test("only a file that already is the wanted format is handed straight to Chrome's downloader", () => {
  assert.equal(isDirect({ kind: "file", ext: "mp4", mode: "video" }), true);
  assert.equal(isDirect({ kind: "file", ext: "mp4", mode: "mkv" }), false);
  assert.equal(isDirect({ kind: "file", ext: "mkv", mode: "mkv" }), true);
  assert.equal(isDirect({ kind: "file", ext: "webm", mode: "video" }), false);
  assert.equal(isDirect({ kind: "audio", ext: "mp3", mode: "mp3" }), true);
  assert.equal(isDirect({ kind: "audio", ext: "mp3", mode: "m4a" }), false);
  assert.equal(isDirect({ kind: "hls", ext: "m3u8", mode: "video" }), false);
});

test("file names are safe on Mac and Windows", () => {
  assert.equal(cleanName("a/b\\c:d*e?\"f<g>h|i", "x"), "a b c d e f g h i");
  assert.equal(cleanName("../../etc", "x"), "etc");
  assert.equal(cleanName("...", "fb"), "fb");
  assert.equal(cleanName("CON", "x"), "_CON");
  assert.equal(cleanName("Movie. ", "x"), "Movie");
  assert.equal(cleanName(null, "video"), "video");
  assert.ok(new TextEncoder().encode(cleanName("日本語".repeat(100), "x")).length <= 150);
  assert.equal(savePath({ site: "Example.org", bySite: true, title: "My clip", ext: "mp4" }), "AllVidSave/example.org/My clip.mp4");
  assert.equal(savePath({ site: "a/b", bySite: false, title: "../t", ext: "mkv" }), "AllVidSave/t.mkv"); // a title can never climb out of the folder
  assert.equal(savePath({ site: "a/b", bySite: true, title: "t", ext: "mkv" }), "AllVidSave/ab/t.mkv");
});

test("middleTruncate keeps the start and the end, and leaves short text alone", async () => {
  const { middleTruncate } = await import("../extension/src/names.js");
  assert.equal(middleTruncate("Videos", 30), "Videos");
  const out = middleTruncate("My very long external drive folder name for videos 2027", 30);
  assert.equal(out.length, 30);
  assert.ok(out.startsWith("My very long ") && out.endsWith("videos 2027") && out.includes("…"), out);
  assert.equal(middleTruncate(undefined), "");
});
