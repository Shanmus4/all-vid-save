import test from "node:test";
import assert from "node:assert/strict";
import { scanPage } from "../extension/src/scan.js";

// Chrome copies only the source text of scanPage into the page: no imports, no neighbouring functions.
// Rebuilding it from text here is what catches "works in tests, crashes in the page".
const standalone = () => new Function("return (" + scanPage.toString() + ")")();

function fakePage({ videos = [], meta = [], links = [], ld = [], frames = [], audios = [] } = {}) {
  const box = { width: 640, height: 360, top: 0, left: 0, bottom: 360, right: 640 };
  const el = (o) => ({ getBoundingClientRect: () => box, getAttribute: (k) => o[k] ?? null, querySelectorAll: () => [], closest: () => null, ...o });
  const all = [...videos.map((v) => ({ localName: "video", ...el(v) }))];
  globalThis.document = {
    baseURI: "https://site.test/page",
    querySelectorAll: (q) => {
      if (q === "*") return all;
      if (q.includes("og:video")) return meta;
      if (q.includes("mpegURL")) return links;
      if (q.includes("ld+json")) return ld;
      if (q.includes("iframe")) return frames;
      if (q === "audio") return audios;
      return [];
    },
    querySelector: () => null,
    createElement: () => ({ getContext: () => null }),
  };
  globalThis.location = { href: "https://site.test/page" };
  globalThis.innerHeight = 800;
  globalThis.innerWidth = 1000;
}

test("scanPage runs standalone on an empty page", () => {
  fakePage();
  assert.deepEqual(standalone()(), []);
});

test("scanPage standalone reads a video tag", () => {
  fakePage({ videos: [{ currentSrc: "https://cdn.test/a.mp4", src: "https://cdn.test/a.mp4", poster: "", duration: 30, videoWidth: 640, videoHeight: 360, readyState: 4,
    paused: true, ended: false, muted: false, loop: false, controls: true, clientWidth: 640, clientHeight: 360 }] });
  const out = standalone()();
  assert.equal(out.length, 1);
  assert.equal(out[0].src, "https://cdn.test/a.mp4");
});

test("scanPage standalone reads og:video, JSON-LD, player frames and audio", () => {
  fakePage({
    meta: [{ content: "https://cdn.test/og.mp4" }],
    ld: [{ textContent: JSON.stringify({ "@type": "VideoObject", name: "From markup", duration: "PT1M5S", contentUrl: "https://cdn.test/ld.mp4" }) }],
    frames: [{ getAttribute: (k) => (k === "src" ? "https://player.vimeo.com/video/99" : k === "title" ? "Talk" : null), getBoundingClientRect: () => ({ width: 480, height: 270, top: 0, bottom: 270 }) },
      { getAttribute: (k) => (k === "src" ? "https://ads.test/frame" : null), getBoundingClientRect: () => ({ width: 300, height: 250, top: 0, bottom: 250 }) }],
    audios: [{ currentSrc: "https://cdn.test/a.mp3", getAttribute: () => null, querySelectorAll: () => [], duration: 120 }],
  });
  const out = standalone()();
  const srcs = out.map((o) => o.src).sort();
  assert.deepEqual(srcs, ["https://cdn.test/a.mp3", "https://cdn.test/ld.mp4", "https://cdn.test/og.mp4", "https://player.vimeo.com/video/99"]);
  const ld = out.find((o) => o.src.endsWith("ld.mp4"));
  assert.equal(ld.title, "From markup");
  assert.equal(ld.duration, 65);
  assert.equal(out.find((o) => o.src.includes("vimeo")).embed, true);
});
