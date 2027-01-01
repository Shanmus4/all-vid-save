import test from "node:test";
import assert from "node:assert/strict";
import * as m from "../extension/src/media.js";
import { cleanSettings, pickHeight, DEFAULTS } from "../extension/src/settings.js";

const c = (o) => m.classify({ status: 200, ...o });

test("classify: streams and files", () => {
  assert.equal(c({ url: "https://a.com/x/master.m3u8" }).kind, "hls");
  assert.equal(c({ url: "https://a.com/x?id=1", mime: "application/vnd.apple.mpegurl; charset=utf-8" }).kind, "hls");
  assert.equal(c({ url: "https://a.com/m.mpd" }).kind, "dash");
  assert.equal(c({ url: "https://a.com/v.mp4", size: 5e6 }).kind, "file");
  assert.equal(c({ url: "https://a.com/v", mime: "video/webm", size: null }).kind, "file");
  assert.equal(c({ url: "https://a.com/s.mp3", size: 3e6 }).kind, "audio");
  assert.equal(c({ url: "https://a.com/blob", resourceType: "media" }).kind, "file");
});

test("classify: real names that merely contain segment-like letters stay listed", () => {
  for (const name of ["segway-ride.mp4", "initial-test.mp4", "my-chunky-cat.mp4", "inside.mp4"]) {
    assert.equal(c({ url: "https://a.com/" + name, size: 5e6 })?.kind, "file", name);
  }
});

test("classify: things that are not videos", () => {
  for (const o of [
    { url: "https://a.com/seg1.ts" }, { url: "https://a.com/a.m4s" },
    { url: "https://a.com/v", mime: "video/mp2t" },
    { url: "https://a.com/logo.png", mime: "image/png" },
    { url: "https://a.com/seg-12.mp4", size: 5e6 },           // a piece of a longer video
    { url: "https://a.com/path/chunk_3.mp4", size: 5e6 },
    { url: "https://a.com/init.mp4", size: 5e6 },
    { url: "https://a.com/v.mp4", size: 500 },               // tiny: ad pixel
    { url: "https://a.com/v.mp4", mime: "text/html" },        // error page named .mp4
    { url: "https://a.com/v.mp4", status: 404 },
    { url: "https://a.com/v.mp4", status: 301 },
    { url: "https://rr1.googlevideo.com/videoplayback?mime=video%2Fmp4", mime: "video/mp4", size: 9e6 },
    { url: "file:///a.mp4" }, { url: "blob:https://a.com/1" }, { url: "javascript:1" }, { url: "" },
    { url: "https://a.com/data.json", mime: "application/json" },
  ]) assert.equal(c(o), null, JSON.stringify(o));
});

test("dedupeKey ignores ranges and hashes", () => {
  assert.equal(m.dedupeKey("https://a.com/v.mp4?range=0-99#t=5"), "https://a.com/v.mp4");
  assert.notEqual(m.dedupeKey("https://a.com/v.mp4?id=1"), m.dedupeKey("https://a.com/v.mp4?id=2"));
  assert.equal(m.dedupeKey("not a url"), "not a url");
});

test("parseContentRange", () => {
  assert.equal(m.parseContentRange("bytes 0-99/5000"), 5000);
  assert.equal(m.parseContentRange("bytes 0-99/*"), null);
  assert.equal(m.parseContentRange(undefined), null);
});

test("addItem dedupes, merges details, caps size", () => {
  const items = [];
  assert.equal(m.addItem(items, { url: "https://a.com/v.mp4?range=0-1", size: 10 }), true);
  assert.equal(m.addItem(items, { url: "https://a.com/v.mp4?range=2-3", size: 20, poster: "https://a.com/p.jpg" }), false);
  assert.equal(items.length, 1);
  assert.equal(items[0].size, 20);
  assert.equal(items[0].poster, "https://a.com/p.jpg");
  for (let i = 0; i < 100; i++) m.addItem(items, { url: "https://a.com/" + i + ".mp4" });
  assert.equal(items.length, m.MAX_ITEMS_PER_TAB);
  assert.ok(items.at(-1).url.endsWith("/99.mp4"));
});

test("pickTitle", () => {
  assert.equal(m.pickTitle({ domTitle: "  My  clip ", url: "https://a.com/x.mp4", pageTitle: "P" }), "My clip");
  assert.equal(m.pickTitle({ url: "https://a.com/Big_Buck_Bunny.mp4", pageTitle: "P" }), "Big Buck Bunny");
  assert.equal(m.pickTitle({ url: "https://a.com/9f8e7d6c5b4a39281716.mp4", pageTitle: "Page one" }), "Page one");
  assert.equal(m.pickTitle({ url: "https://a.com/master.m3u8", pageTitle: "Show 1" }), "Show 1");
  assert.equal(m.pickTitle({ url: "bad", pageTitle: "" }), "video");
  assert.equal(m.pickTitle({ url: "https://a.com/%E0%A4%A.mp4", pageTitle: "Q" }), "Q"); // bad escape must not throw
});

test("visibleCardIds: same length = one video, the page card wins", () => {
  const a = { id: 1, source: "network", kind: "hls", info: { duration: 100, heights: [{ h: 720 }] } };
  const b = { id: 2, source: "page", kind: "page", info: { duration: 100.9, heights: [{ h: 1080 }, { h: 720 }], thumbnail: "x" } };
  const d = { id: 3, source: "network", kind: "file", info: { duration: 300 } };
  const n = { id: 4, source: "network", kind: "file", info: {} };
  const n2 = { id: 5, source: "network", kind: "file", info: {} };
  assert.deepEqual([...m.visibleCardIds([a, b, d, n, n2])].sort(), [2, 3, 4, 5]);
});

test("visibleCardIds: audio is never merged into a video", () => {
  const v = { id: 1, kind: "file", duration: 60 }, a = { id: 2, kind: "audio", duration: 60 };
  assert.equal(m.visibleCardIds([v, a]).size, 2);
});

test("visibleCardIds: the Reddit-Vimeo case, three streams of one hidden player show as one card", () => {
  const page = { id: "p", source: "page", kind: "page", info: { duration: 384, heights: [{ h: 720 }] } };
  const hls = { id: "h", source: "network", kind: "hls", twinOf: "p" };
  const dash = { id: "d", source: "network", kind: "dash", twinOf: "p" };
  const file = { id: "f", source: "network", kind: "file", twinOf: "p" };
  assert.deepEqual([...m.visibleCardIds([page, hls, dash, file])], ["p"]);
  assert.deepEqual([...m.visibleCardIds([hls, page, file, dash])], ["p"]); // order does not matter
  // before the page card's details arrive, the streams stay hidden too (nothing flickers)
  assert.deepEqual([...m.visibleCardIds([{ ...page, info: null }, hls, dash, file])].length, 1);
});

test("visibleCardIds: if the player card fails, a working stream takes its place", () => {
  const page = { id: "p", source: "page", kind: "page", failed: true };
  const hls = { id: "h", source: "network", kind: "hls", twinOf: "p", info: { duration: 384, heights: [{ h: 720 }] } };
  assert.deepEqual([...m.visibleCardIds([page, hls])], ["h"]);
});

test("visibleCardIds: a stream with a clearly different length is a different video", () => {
  const page = { id: "p", source: "page", kind: "page", info: { duration: 384, heights: [] } };
  const other = { id: "o", source: "network", kind: "file", twinOf: "p", info: { duration: 20, heights: [] } };
  assert.equal(m.visibleCardIds([page, other]).size, 2);
});

test("formatters", () => {
  assert.equal(m.formatBytes(1500000), "1.5 MB");
  assert.equal(m.formatBytes(120e6), "120 MB");
  assert.equal(m.formatBytes(0), "");
  assert.equal(m.formatBytes(NaN), "");
  assert.equal(m.formatDuration(61), "1:01");
  assert.equal(m.formatDuration(3725), "1:02:05");
  assert.equal(m.formatDuration(null), "");
});

test("settings are cleaned", () => {
  assert.deepEqual(cleanSettings(null), DEFAULTS);
  const s = cleanSettings({ folder: "../x", quality: 999, format: "exe", bySite: "yes", badge: false, ytCookies: true });
  assert.equal("folder" in s, false); // the folder is picked in Finder or Explorer now, not typed
  assert.equal(s.quality, 1080);
  assert.equal(s.format, "auto"); // junk falls back to the default
  assert.equal(cleanSettings({ format: "video" }).format, "auto"); // old default becomes "same as the website"
  assert.equal(cleanSettings({ format: "video", v: 2 }).format, "video"); // a choice made now is kept
  assert.equal(cleanSettings({ format: "mkv" }).format, "mkv");
  assert.equal(s.bySite, false); // "yes" is not a real true
  assert.equal(cleanSettings(null).bySite, false); // off unless asked for
  assert.equal(cleanSettings(null).playlistFolder, true); // on unless turned off
  assert.equal(cleanSettings({ playlistFolder: false }).playlistFolder, false);
  assert.equal(cleanSettings({ playlistFolder: "no" }).playlistFolder, true);
  assert.equal(s.badge, false);
  assert.equal(s.ytCookies, true);
  assert.equal(cleanSettings({ ytCookies: "yes" }).ytCookies, false); // off unless it is a real true
  assert.equal(cleanSettings(null).askWhere, false); // the save window is off unless asked for
  assert.equal(cleanSettings({ askWhere: true }).askWhere, true);
  assert.equal(cleanSettings({ askWhere: "yes" }).askWhere, false);
});

test("pickHeight", () => {
  const hs = [{ h: 2160 }, { h: 1080 }, { h: 720 }];
  assert.equal(pickHeight(hs, 1080), 1080);
  assert.equal(pickHeight(hs, 900), 720);
  assert.equal(pickHeight(hs, 0), 2160);
  assert.equal(pickHeight([{ h: 1080 }], 360), 1080);
  assert.equal(pickHeight([], 720), null);
});

test("weak names are spotted, real titles are not", () => {
  for (const w of ["media", "20128621", "index", "Master", "9f8e7d6c5b4a39281716", "v", "output", "ab"]) assert.equal(m.isWeakName(w), true, w);
  for (const ok of ["Big Buck Bunny", "Six minutes of a dude", "Episode 4"]) assert.equal(m.isWeakName(ok), false, ok);
});

test("betterTitle swaps a stock name for the real title from the lookup", () => {
  assert.equal(m.betterTitle("media", "Six minutes of a dude"), "Six minutes of a dude");
  assert.equal(m.betterTitle("20128621", "Real title"), "Real title");
  assert.equal(m.betterTitle("My clip", "Other"), "My clip");        // a good name is kept
  assert.equal(m.betterTitle("media", "index"), "media");           // a weak lookup title does not help
  assert.equal(m.betterTitle("", ""), "video");
});

test("pickTitle skips stock file names and falls back to the page title", () => {
  assert.equal(m.pickTitle({ url: "https://a.com/media.mp4", pageTitle: "Funny cat" }), "Funny cat");
  assert.equal(m.pickTitle({ url: "https://a.com/20128621.mp4", pageTitle: "Funny cat" }), "Funny cat");
  assert.equal(m.pickTitle({ url: "https://a.com/Big_Buck_Bunny.mp4", pageTitle: "P" }), "Big Buck Bunny");
});

test("tagOf names how the video is delivered", () => {
  assert.equal(m.tagOf({ kind: "hls", url: "https://a.com/x.m3u8" }), "HLS");
  assert.equal(m.tagOf({ kind: "dash", url: "https://a.com/x.mpd" }), "DASH");
  assert.equal(m.tagOf({ kind: "file", url: "https://a.com/x.mp4" }), "MP4");
  assert.equal(m.tagOf({ kind: "file", url: "https://a.com/x.webm" }), "WEBM");
  assert.equal(m.tagOf({ kind: "audio", url: "https://a.com/x.mp3" }), "MP3");
  assert.equal(m.tagOf({ kind: "page", url: "https://a.com/w" }), "HTML5");
  assert.equal(m.tagOf({ kind: "page", url: "https://a.com/w", embed: true }), "EMBED");
  assert.equal(m.tagOf({ kind: "file", url: "https://a.com/stream", mime: "video/mp4" }), "MP4");
  assert.equal(m.tagOf({ kind: "file", url: "https://a.com/stream", mime: "" }), "FILE");
  assert.equal(m.tagOf({ kind: "page", url: "https://a.com/l", info: { playlist: true } }), "PLAYLIST");
  assert.equal(m.tagOf({ kind: "playlist", url: "https://a.com/l" }), "PLAYLIST");
});

test("playlistUrls finds playlist addresses and skips auto mixes", () => {
  assert.deepEqual(m.playlistUrls("https://www.youtube.com/watch?v=abc&list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs"), ["https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs"]);
  assert.deepEqual(m.playlistUrls("https://www.youtube.com/watch?v=abc&list=RDabcdefghijk"), []);
  assert.deepEqual(m.playlistUrls("https://www.youtube.com/watch?v=abc"), []);
  assert.deepEqual(m.playlistUrls("https://site.com/playlist/12"), ["https://site.com/playlist/12"]);
  assert.deepEqual(m.playlistUrls("https://site.com/post/12"), []);
  assert.deepEqual(m.playlistUrls("not a url"), []);
  assert.deepEqual(m.playlistUrls("chrome://settings"), []);
});

test("visibleCardIds drops a playlist card that is not a playlist", () => {
  const list = { id: "p", kind: "playlist", source: "page", duration: null, info: null, failed: false };
  assert.equal(m.visibleCardIds([list]).has("p"), true);                                  // still looking
  assert.equal(m.visibleCardIds([{ ...list, info: { playlist: true } }]).has("p"), true); // confirmed
  assert.equal(m.visibleCardIds([{ ...list, info: { title: "one video" } }]).has("p"), false);
  assert.equal(m.visibleCardIds([{ ...list, failed: true }]).has("p"), false);
  const v = { id: "v", kind: "file", source: "network", duration: 30, info: { duration: 30, heights: [] }, failed: false };
  assert.deepEqual([...m.visibleCardIds([{ ...list, info: { playlist: true } }, v])].sort(), ["p", "v"]); // never merged with a video
});

test("classify: smooth streaming and f4m manifests are listed", () => {
  assert.equal(c({ url: "https://a.com/show.ism/Manifest" }).kind, "smooth");
  assert.equal(c({ url: "https://a.com/x", mime: "application/vnd.ms-sstr+xml" }).kind, "smooth");
  assert.equal(c({ url: "https://a.com/x.f4m" }).kind, "smooth");
  assert.equal(m.tagOf({ kind: "smooth", url: "https://a.com/show.ism/Manifest" }), "MSS");
});

test("isDrmSite knows the locked streaming sites and nothing else", () => {
  for (const u of ["https://www.netflix.com/watch/1", "https://www.disneyplus.com/video/x", "https://www.primevideo.com/detail/x", "https://tv.apple.com/show/x", "https://open.spotify.com/track/x", "https://www.netflix.co.uk/x"]) assert.equal(m.isDrmSite(u), true, u);
  for (const u of ["https://example.org/watch", "https://notnetflix.example.com/a", "https://vimeo.com/1", "https://example.com/netflix.com/x", "bad"]) assert.equal(m.isDrmSite(u), false, u);
});

test("what the saved file is: words and the default format follow the site", async () => {
  const { kindWord, kindOf, siteFormat } = await import("../extension/src/media.js");
  assert.deepEqual(["original", "remux", "recode", null].map(kindWord), ["original", "repacked", "converted", ""]);
  const yt = { heights: [{ h: 1080, kinds: { video: "original", mkv: "remux" } }], audio_kinds: { m4a: "original", mp3: "recode" } };
  assert.equal(kindOf(yt, 1080, "video"), "original");
  assert.equal(kindOf(yt, 1080, "mkv"), "remux");
  assert.equal(kindOf(yt, 1080, "mp3"), "recode");
  assert.equal(siteFormat(yt), "video"); // MP4 original, MKV only repacked
  // a YouTube-like video: H.264 only up to 1080p. The default follows the quality on screen.
  const mixed = { heights: [{ h: 2160, kinds: { video: "recode", mkv: "remux" } }, { h: 1440, kinds: { video: "recode", mkv: "remux" } }, { h: 1080, kinds: { video: "original", mkv: "remux" } }, { h: 720, kinds: { video: "original", mkv: "remux" } }] };
  assert.equal(siteFormat(mixed, 2160), "mkv");
  assert.equal(siteFormat(mixed, 1440), "mkv");
  assert.equal(siteFormat(mixed, 1080), "video");
  assert.equal(siteFormat(mixed, 720), "video");
  assert.equal(siteFormat({ heights: [{ h: 720, kinds: { video: "recode", mkv: "original" } }] }, 720), "mkv");
  assert.equal(siteFormat({ heights: [{ h: 720, kinds: { video: "recode", mkv: "recode" } }] }, 720), "video"); // nothing is free: MP4
  assert.equal(siteFormat({ heights: [{ h: 720, kinds: { video: "original", mkv: "original" } }] }, 720), "video"); // a tie goes to MP4
  assert.equal(siteFormat(null), "video");
});

test("player stream pieces are never videos, whatever host serves them", () => {
  assert.equal(m.isPlayerChunk("https://rr3---sn-x.googlevideo.com/videoplayback?expire=1"), true);
  assert.equal(m.isPlayerChunk("https://cdn.example.net/videoplayback?id=1"), true);
  assert.equal(m.isPlayerChunk("https://a.com/my-videoplayback-notes.mp4"), false);
  assert.equal(c({ url: "https://cdn.example.net/videoplayback?id=1", mime: "video/mp4", size: 5e5 }), null);
});

test("a Studio edit page maps to the public watch address", () => {
  assert.equal(m.studioWatchUrl("https://studio.youtube.com/video/IcM6-y1itog/edit"), "https://www.youtube.com/watch?v=IcM6-y1itog");
  assert.equal(m.studioWatchUrl("https://www.youtube.com/watch?v=IcM6-y1itog"), null);
  assert.equal(m.studioWatchUrl("https://studio.youtube.com.evil.net/video/IcM6-y1itog/edit"), null);
});

test("the store edition leaves YouTube out; the GitHub edition blocks nothing", () => {
  const store = { store: true }, github = { store: false };
  for (const u of ["https://www.youtube.com/watch?v=abc", "https://youtu.be/abc", "https://studio.youtube.com/video/abc/edit", "https://www.youtube-nocookie.com/embed/abc", "https://rr3---sn-x.googlevideo.com/videoplayback"]) {
    assert.equal(m.isBlockedHere(u, store), true, u);
    assert.equal(m.isBlockedHere(u, github), false, u);
  }
  for (const u of ["https://vimeo.com/1", "https://notyoutube.com/x", "https://youtube.com.evil.net/x", "https://example.org/watch?v=youtube.com", "bad"]) assert.equal(m.isBlockedHere(u, store), false, u);
});
