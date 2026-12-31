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

// ---- main video versus small side videos ----
const dom = (src, area, extra = {}) => ({ src, width: 640, height: 360, duration: 60, area, inView: true, playing: false, preview: false, frameUrl: pageUrl, ...extra });

test("a big video is main and small side thumbnails are minor", () => {
  const cards = buildCards({
    netItems: [], pageUrl, pageTitle: "P",
    scans: [{ frameId: 0, result: [
      dom("https://example.org/side1.mp4", 200 * 112, { title: "Side one" }),
      dom("https://example.org/main.mp4", 900 * 506, { title: "Main", playing: true }),
      dom("https://example.org/side2.mp4", 200 * 112, { preview: true, title: "Side two" }),
    ] }],
  });
  assert.equal(cards[0].title, "Main");
  assert.equal(cards[0].role, "main");
  assert.deepEqual(cards.slice(1).map((c) => c.role), ["minor", "minor"]);
});

test("two equally big videos are both main", () => {
  const cards = buildCards({
    netItems: [], pageUrl, pageTitle: "P",
    scans: [{ frameId: 0, result: [dom("https://example.org/a.mp4", 600 * 340), dom("https://example.org/b.mp4", 580 * 330)] }],
  });
  assert.deepEqual(cards.map((c) => c.role), ["main", "main"]);
});

test("one video alone is always main, even when small", () => {
  const cards = buildCards({ netItems: [], pageUrl, pageTitle: "P", scans: [{ frameId: 0, result: [dom("https://example.org/a.mp4", 120 * 70)] }] });
  assert.equal(cards[0].role, "main");
});

test("when the page gives no size, nothing is pushed down", () => {
  const v = (src) => ({ src, width: 640, height: 360, duration: 30, frameUrl: pageUrl });
  const cards = buildCards({ netItems: [], pageUrl, pageTitle: "P", scans: [{ frameId: 0, result: [v("https://example.org/a.mp4"), v("https://example.org/b.mp4")] }] });
  assert.deepEqual(cards.map((c) => c.role), ["main", "main"]);
});

test("a main blob video makes the page card, a small blob does not", () => {
  const cards = buildCards({
    netItems: [], pageUrl, pageTitle: "P",
    scans: [{ frameId: 0, result: [
      dom("blob:small", 150 * 84, { blob: true, src: "" }),
      dom("blob:big", 800 * 450, { blob: true, src: "", playing: true }),
    ] }],
  });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].role, "main");
});

// ---- thumbnails (T17): every source of a picture, in order -------------------------------------
const DATA = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const vid = (extra = {}) => ({ src: "https://example.org/a.mp4", width: 640, height: 360, area: 230400, duration: 42, poster: "", ...extra });

test("thumbnail: the page's own poster wins over a grabbed frame", () => {
  const [c] = buildCards({ netItems: [net("https://example.org/a.mp4")], scans: [{ result: [vid({ poster: "https://example.org/p.jpg", frame: DATA })] }], pageUrl, pageTitle: "P" });
  assert.equal(c.poster, "https://example.org/p.jpg");
});

test("thumbnail: with no poster, a grabbed frame is used", () => {
  const [c] = buildCards({ netItems: [net("https://example.org/a.mp4")], scans: [{ result: [vid({ frame: DATA })] }], pageUrl, pageTitle: "P" });
  assert.equal(c.poster, DATA);
});

test("thumbnail: a hidden-address video (shadow player) gives its frame to the one bare card (the Reddit case)", () => {
  const [c] = buildCards({ netItems: [net("https://v.example.net/clip.mp4")], scans: [{ result: [{ src: "", blob: true, width: 640, height: 360, area: 230400, duration: 20, poster: "", frame: DATA, frameUrl: pageUrl }] }], pageUrl, pageTitle: "P" });
  assert.equal(c.poster, DATA);
});

test("thumbnail: with no poster and no frame, the page's shared picture fills the one main card", () => {
  const [c] = buildCards({ netItems: [net("https://v.example.net/clip.mp4")], scans: [{ result: [vid({ src: "", blob: true, pageImage: "https://example.org/og.jpg", frameUrl: pageUrl })] }], pageUrl, pageTitle: "P" });
  assert.equal(c.poster, "https://example.org/og.jpg");
});

test("thumbnail: the page picture is not stuck on every card when several videos exist", () => {
  const cards = buildCards({ netItems: [net("https://example.org/a.mp4"), net("https://example.org/b.mp4")],
    scans: [{ result: [vid({ pageImage: "https://example.org/og.jpg" }), vid({ src: "https://example.org/b.mp4", pageImage: "https://example.org/og.jpg" })] }], pageUrl, pageTitle: "P" });
  assert.ok(cards.every((c) => c.poster === null));
});

test("thumbnail: script or odd addresses are never accepted as a picture", () => {
  const [c] = buildCards({ netItems: [net("https://example.org/a.mp4")], scans: [{ result: [vid({ poster: "javascript:alert(1)", frame: "data:text/html;base64,AAAA" })] }], pageUrl, pageTitle: "P" });
  assert.equal(c.poster, null);
});

test("thumbnail: the Reddit case, a file seen only by the network gets the frame of the lone hidden player", () => {
  const cards = buildCards({ netItems: [net("https://v.example.net/clip.mp4", { duration: null })],
    scans: [{ result: [{ src: "", blob: true, width: 640, height: 360, area: 230400, duration: 20, poster: "", frame: DATA, frameUrl: pageUrl }] }], pageUrl, pageTitle: "P" });
  assert.ok(cards.length >= 1 && cards.every((c) => c.poster === DATA));
});

test("duplicates: streams the page's own <video> does not explain are tagged as twins of a hidden main player", () => {
  const cards = buildCards({
    netItems: [net("https://v.example.net/a.m3u8", { kind: "hls" }), net("https://v.example.net/b.mpd", { kind: "dash" }), net("https://v.example.net/c.mp4")],
    scans: [{ result: [{ src: "", blob: true, width: 640, height: 360, area: 230400, duration: 384, frameUrl: "https://player.example.net/video/1" }] }],
    pageUrl, pageTitle: "P",
  });
  const page = cards.find((c) => c.kind === "page");
  assert.ok(page);
  const rest = cards.filter((c) => c !== page);
  assert.equal(rest.length, 3);
  assert.ok(rest.every((c) => c.twinOf === page.id));
});

test("duplicates: a stream the page's <video> accounts for is not a twin, and no twin tags without a hidden main player", () => {
  const cards = buildCards({
    netItems: [net("https://example.org/a.mp4"), net("https://example.org/other.mp4")],
    scans: [{ result: [{ src: "https://example.org/a.mp4", width: 640, height: 360, area: 230400, duration: 42 }] }],
    pageUrl, pageTitle: "P",
  });
  assert.ok(cards.every((c) => c.twinOf === null));
});

const sig = (src, extra = {}) => ({ src, blob: false, signal: true, area: 0, inView: false, playing: false, preview: false, poster: "", frame: "",
  pageImage: "", duration: null, width: 0, height: 0, title: "", frameUrl: pageUrl, ...extra });

test("a player in a frame becomes a page card tagged as an embed", () => {
  const cards = buildCards({ netItems: [], scans: [{ frameId: 0, result: [sig("https://player.vimeo.com/video/123", { embed: true, title: "Talk", area: 90000, width: 480, height: 270 })] }], pageUrl, pageTitle: "Page" });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].kind, "page");
  assert.equal(cards[0].embed, true);
  assert.equal(cards[0].url, "https://player.vimeo.com/video/123");
  assert.equal(cards[0].title, "Talk");
});

test("a metadata video address that is not media is ignored, a real media address is listed", () => {
  const none = buildCards({ netItems: [], scans: [{ frameId: 0, result: [sig("https://example.org/watch/123")] }], pageUrl, pageTitle: "Page" });
  assert.equal(none.length, 0);
  const some = buildCards({ netItems: [], scans: [{ frameId: 0, result: [sig("https://cdn.example.org/clip.mp4", { title: "From markup", duration: 61 })] }], pageUrl, pageTitle: "Page" });
  assert.equal(some.length, 1);
  assert.equal(some[0].title, "From markup");
  assert.equal(some[0].duration, 61);
});

test("a metadata address that the network already saw is not listed twice", () => {
  const cards = buildCards({ netItems: [net("https://cdn.example.org/clip.mp4")], scans: [{ frameId: 0, result: [sig("https://cdn.example.org/clip.mp4", { title: "T" })] }], pageUrl, pageTitle: "Page" });
  assert.equal(cards.length, 1);
});

test("a YouTube page with a list address also gets a playlist card", () => {
  const url = "https://www.youtube.com/watch?v=abc123&list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs";
  const cards = buildCards({ netItems: [], scans: [], pageUrl: url, pageTitle: "Page" });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].kind, "playlist");
  assert.equal(cards[0].url, "https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs");
});

test("a card from a locked streaming site, or a video the page locked with a browser key, is flagged drm", () => {
  const locked = buildCards({ netItems: [net("https://cdn.example.net/a.mpd", { kind: "dash" })], scans: [], pageUrl: "https://www.netflix.com/watch/1", pageTitle: "Show" });
  assert.equal(locked[0].drm, true);
  const keyed = buildCards({ netItems: [], scans: [{ frameId: 0, result: [{ src: "", blob: true, drm: true, width: 640, height: 360, duration: 60, frameUrl: pageUrl }] }], pageUrl, pageTitle: "Page" });
  assert.equal(keyed[0].drm, true);
  const plain = buildCards({ netItems: [net("https://example.org/a.mp4")], scans: [], pageUrl, pageTitle: "Page" });
  assert.equal(plain[0].drm, false);
});

test("a player stream piece in a video tag does not become a card; the page card stands in", () => {
  const page = "https://example.org/watch";
  const cards = buildCards({
    netItems: [],
    scans: [{ frameId: 0, result: [{ src: "https://cdn.example.net/videoplayback?id=1", width: 640, height: 360, duration: 30 }] }],
    pageUrl: page, pageTitle: "Page",
  });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].url, page);
  assert.ok(!cards.some((c) => /videoplayback/.test(c.url)));
});

test("a YouTube Studio page offers the watch address, not the Studio address", () => {
  const cards = buildCards({
    netItems: [],
    scans: [{ frameId: 0, result: [{ src: "blob:https://studio.youtube.com/x", blob: true, width: 640, height: 360, duration: 30, frameUrl: "https://studio.youtube.com/video/IcM6-y1itog/edit" }] }],
    pageUrl: "https://studio.youtube.com/video/IcM6-y1itog/edit", pageTitle: "Studio",
  });
  assert.deepEqual(cards.map((c) => c.url), ["https://www.youtube.com/watch?v=IcM6-y1itog"]);
});
