import test from "node:test";
import assert from "node:assert/strict";
import { buildCards } from "../extension/src/cards.js";

const pageUrl = "https://example.org/watch";
const net = (url, extra = {}) => ({ url, key: url, kind: "file", mime: "video/mp4", size: 5e6, source: "network", referer: pageUrl, ...extra });

test("two network videos give two cards with different ids", () => {
  const cards = buildCards({ netItems: [net("https://example.org/a.mp4"), net("https://example.org/b.mp4")], scans: [], pageUrl, pageTitle: "Page" });
  assert.equal(cards.length, 2);
  assert.notEqual(cards[0].id, cards[1].id);
});

test("a page scan adds poster and duration to the matching network item", () => {
  const cards = buildCards({
    netItems: [net("https://example.org/a.mp4")],
    scans: [{ frameId: 0, result: [{ src: "https://example.org/a.mp4", width: 640, height: 360, duration: 42, poster: "https://example.org/p.jpg", title: "My clip" }] }],
    pageUrl, pageTitle: "Page",
  });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].duration, 42);
  assert.equal(cards[0].poster, "https://example.org/p.jpg");
  assert.equal(cards[0].title, "My clip");
});

test("a blob video becomes one page card for yt-dlp", () => {
  const cards = buildCards({
    netItems: [],
    scans: [{ frameId: 0, result: [{ src: "blob:https://example.org/x", blob: true, width: 640, height: 360, duration: 30, frameUrl: pageUrl }] }],
    pageUrl, pageTitle: "Page",
  });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].kind, "page");
  assert.equal(cards[0].url, pageUrl);
});

test("two blob videos in one page still give one page card, not duplicates", () => {
  const v = { src: "blob:x", blob: true, width: 640, height: 360, duration: 30, frameUrl: pageUrl };
  const cards = buildCards({ netItems: [], scans: [{ frameId: 0, result: [v, v] }], pageUrl, pageTitle: "P" });
  assert.equal(cards.length, 1);
});

test("tiny hidden videos without duration are ignored", () => {
  const cards = buildCards({ netItems: [], scans: [{ frameId: 0, result: [{ src: "https://example.org/t.mp4", width: 1, height: 1, duration: 0 }] }], pageUrl, pageTitle: "P" });
  assert.equal(cards.length, 0);
});

test("a blob video with a non web frame address falls back to the page address", () => {
  const cards = buildCards({ netItems: [], scans: [{ frameId: 2, result: [{ src: "blob:x", blob: true, width: 300, height: 200, duration: 5, frameUrl: "about:srcdoc" }] }], pageUrl, pageTitle: "P" });
  assert.equal(cards[0].url, pageUrl);
});

test("empty and null scan results do not crash", () => {
  const cards = buildCards({ netItems: [], scans: [{ frameId: 0, result: null }, { frameId: 1, result: [null] }], pageUrl, pageTitle: "P" });
  assert.deepEqual(cards, []);
});
