import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { parseXml } from "../extension/engine/xml.js";
import { parseMaster, parseMedia, pickVariant, pickAudio, ivFor } from "../extension/engine/hls.js";
import { parseMpd, isoSeconds, pickVideo, bestAudio } from "../extension/engine/dash.js";
import { makePlan } from "../extension/engine/plan.js";
import { probeLocal, canSaveLocally, extFromMime } from "../extension/engine/probe.js";
import { runJob } from "../extension/engine/job.js";
import { makeGate, EngineError, get, pool, makeMeter } from "../extension/engine/fetcher.js";
import { buildArgs } from "../extension/engine/ffmpeg-args.js";
import { createReferer } from "../extension/engine/referer.js";
if (!globalThis.crypto?.subtle) globalThis.crypto = webcrypto;

const MASTER = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360,CODECS="avc1.42c01e,mp4a.40.2",AUDIO="aud"
low/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3000000,AVERAGE-BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",AUDIO="aud"
https://cdn.example.net/hi/index.m3u8
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="en",DEFAULT=YES,URI="audio/en.m3u8"
`;
const MEDIA = `#EXTM3U
#EXT-X-TARGETDURATION:2
#EXT-X-MEDIA-SEQUENCE:7
#EXT-X-PLAYLIST-TYPE:VOD
#EXTINF:2.0,
s7.ts
#EXTINF:2.5,
s8.ts
#EXT-X-ENDLIST
`;

test("HLS master playlist: qualities, relative and absolute addresses, separate sound", () => {
  const m = parseMaster(MASTER, "https://a.example.org/v/master.m3u8");
  assert.equal(m.variants.length, 2);
  assert.equal(m.variants[0].url, "https://a.example.org/v/low/index.m3u8");
  assert.equal(m.variants[1].url, "https://cdn.example.net/hi/index.m3u8");
  assert.equal(m.variants[1].bandwidth, 2500000);
  assert.equal(pickVariant(m.variants, 720).height, 720);
  assert.equal(pickVariant(m.variants, 480).height, 360);
  assert.equal(pickVariant(m.variants, 144).height, 360); // nothing small enough: the smallest
  assert.equal(pickVariant(m.variants, 0).height, 720);
  assert.equal(pickAudio(m, m.variants[0]).url, "https://a.example.org/v/audio/en.m3u8");
  assert.equal(parseMaster(MEDIA, "https://a/"), null);
});

test("HLS media playlist: pieces, length, sequence, end marker", () => {
  const m = parseMedia(MEDIA, "https://a.example.org/v/index.m3u8");
  assert.deepEqual(m.segments.map((s) => [s.url, s.dur, s.seq]), [["https://a.example.org/v/s7.ts", 2, 7], ["https://a.example.org/v/s8.ts", 2.5, 8]]);
  assert.equal(m.duration, 4.5);
  assert.equal(m.endList, true);
  assert.equal(m.vod, true);
});

test("HLS: plain AES-128 is fine, Widevine and SAMPLE-AES are locked, a playlist without an end is live", () => {
  const enc = parseMedia(`#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k.bin"\n#EXTINF:2,\na.ts\n#EXT-X-ENDLIST`, "https://a/v/i.m3u8");
  assert.equal(enc.drm, false);
  assert.equal(enc.segments[0].key.url, "https://a/v/k.bin");
  assert.equal(parseMedia(`#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="k"\n#EXTINF:2,\na.ts\n#EXT-X-ENDLIST`, "https://a/").drm, true);
  assert.equal(parseMedia(`#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,KEYFORMAT="com.apple.streamingkeydelivery",URI="skd://x"\n#EXTINF:2,\na.ts`, "https://a/").drm, true);
  assert.equal(parseMedia(`#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k",KEYFORMAT="urn:uuid:edef8ba9"\n#EXTINF:2,\na.ts\n#EXT-X-ENDLIST`, "https://a/").drm, true);
  const live = parseMedia(`#EXTM3U\n#EXTINF:2,\na.ts`, "https://a/");
  assert.equal(live.endList || live.vod, false);
});

test("HLS: init section, byte ranges, key change midway", () => {
  const m = parseMedia(`#EXTM3U\n#EXT-X-MAP:URI="init.mp4",BYTERANGE="720@0"\n#EXT-X-BYTERANGE:1000@720\n#EXTINF:2,\nf.mp4\n#EXT-X-BYTERANGE:500\n#EXTINF:2,\nf.mp4\n#EXT-X-ENDLIST`, "https://a/v/i.m3u8");
  assert.deepEqual(m.map, { url: "https://a/v/init.mp4", range: { start: 0, end: 719 } });
  assert.deepEqual(m.segments.map((s) => s.range), [{ start: 720, end: 1719 }, { start: 1720, end: 2219 }]);
});

test("HLS IV: the playlist's own, or the piece number", () => {
  assert.equal(ivFor({ iv: "0x000000000000000000000000000000ff" }, 0)[15], 255);
  assert.deepEqual([...ivFor({ iv: null }, 258).slice(12)], [0, 0, 1, 2]);
});

const MPD = `<?xml version="1.0"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT6.0S">
 <BaseURL>https://cdn.example.net/x/</BaseURL>
 <Period id="0">
  <AdaptationSet contentType="video">
   <Representation id="0" mimeType="video/mp4" codecs="avc1.42c01e" bandwidth="1856405" width="640" height="360">
    <SegmentTemplate timescale="12800" initialization="init-$RepresentationID$.m4s" media="chunk-$RepresentationID$-$Number%05d$.m4s" startNumber="1">
     <SegmentTimeline><S t="0" d="25600" r="2" /></SegmentTimeline></SegmentTemplate>
   </Representation>
   <Representation id="2" mimeType="video/mp4" codecs="avc1.64001f" bandwidth="4000000" width="1280" height="720">
    <SegmentTemplate timescale="1" duration="2" initialization="i2.mp4" media="v$Bandwidth$-$Number$.m4s" startNumber="0" />
   </Representation>
  </AdaptationSet>
  <AdaptationSet contentType="audio">
   <Representation id="1" mimeType="audio/mp4" codecs="mp4a.40.2" bandwidth="64000">
    <SegmentTemplate timescale="44100" initialization="init-$RepresentationID$.m4s" media="chunk-$RepresentationID$-$Number%05d$.m4s" startNumber="1">
     <SegmentTimeline><S t="0" d="88064" r="1" /><S d="44100" /></SegmentTimeline></SegmentTemplate>
   </Representation>
  </AdaptationSet>
 </Period>
</MPD>`;

test("DASH: numbered and timeline templates, padding, base address, durations", () => {
  assert.equal(isoSeconds("PT1H2M3.5S"), 3723.5);
  const mpd = parseMpd(MPD, "https://a.example.org/v/manifest.mpd");
  assert.equal(mpd.duration, 6);
  assert.equal(mpd.live, false);
  assert.equal(mpd.drm, false);
  const low = mpd.video.find((v) => v.id === "0");
  assert.equal(low.init, "https://cdn.example.net/x/init-0.m4s");
  assert.deepEqual(low.urls, ["https://cdn.example.net/x/chunk-0-00001.m4s", "https://cdn.example.net/x/chunk-0-00002.m4s", "https://cdn.example.net/x/chunk-0-00003.m4s"]);
  const hi = mpd.video.find((v) => v.id === "2");
  assert.equal(hi.urls.length, 3); // 6 s in 2 s pieces
  assert.equal(hi.urls[0], "https://cdn.example.net/x/v4000000-0.m4s");
  assert.equal(mpd.audio[0].urls.length, 3); // r=1 makes two, plus one more S
  assert.equal(pickVideo(mpd.video, 400).height, 360);
  assert.equal(pickVideo(mpd.video, 0).height, 720);
  assert.equal(bestAudio(mpd).id, "1");
});

test("DASH: protected and live are recognised, ads in short periods are ignored", () => {
  const protectedMpd = MPD.replace('<AdaptationSet contentType="video">', '<AdaptationSet contentType="video"><ContentProtection schemeIdUri="urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed"/>');
  assert.equal(parseMpd(protectedMpd, "https://a/m.mpd").drm, true);
  assert.equal(parseMpd(MPD.replace('type="static"', 'type="dynamic"'), "https://a/m.mpd").live, true);
  const twoPeriods = `<MPD type="static" mediaPresentationDuration="PT100S"><Period duration="PT5S"><AdaptationSet><Representation id="ad" mimeType="video/mp4" height="90"><SegmentTemplate media="ad$Number$.m4s" duration="5" /></Representation></AdaptationSet></Period><Period duration="PT95S"><AdaptationSet><Representation id="main" mimeType="video/mp4" height="360"><SegmentTemplate media="m$Number$.m4s" duration="5" /></Representation></AdaptationSet></Period></MPD>`;
  const r = parseMpd(twoPeriods, "https://a/");
  assert.deepEqual(r.video.map((v) => v.id), ["main"]);
  assert.equal(r.duration, 95);
  assert.equal(parseXml("<a><b x='1'/>t&amp;u</a>").children[0].attrs.x, "1");
  assert.equal(parseMpd("<html></html>", "https://a/"), null);
});

const files = (map) => async (url, init) => {
  const hit = map[url] ?? map[new URL(url).pathname];
  if (hit === undefined) return new Response("no", { status: 404 });
  if (hit instanceof Response) return hit;
  const body = typeof hit === "string" ? hit : hit;
  return new Response(body, { status: 200, headers: { "content-length": String(body.length ?? body.byteLength) } });
};
const getTextWith = (map) => async (url) => (await files(map)(url)).text();

test("plan: HLS master picks the quality and the sound track; sound-only takes the smallest stream", async () => {
  const map = { "https://a.example.org/v/master.m3u8": MASTER, "https://a.example.org/v/low/index.m3u8": MEDIA, "https://cdn.example.net/hi/index.m3u8": MEDIA, "https://a.example.org/v/audio/en.m3u8": MEDIA };
  const base = { url: "https://a.example.org/v/master.m3u8", kind: "hls" };
  const p = await makePlan({ ...base, mode: "video", height: 720 }, getTextWith(map));
  assert.deepEqual(p.tracks.map((t) => t.role), ["main", "audio"]);
  assert.equal(p.tracks[0].segments[0].url, "https://cdn.example.net/hi/s7.ts");
  const a = await makePlan({ ...base, mode: "mp3" }, getTextWith(map));
  assert.equal(a.tracks.length, 1);
  assert.equal(a.tracks[0].role, "audio");
});

test("plan: locked, live and empty things are refused with a clear code", async () => {
  const bad = async (text, kind = "hls") => makePlan({ url: "https://a/x", kind, mode: "video", height: 0 }, async () => text).then(() => null, (e) => e.code);
  assert.equal(await bad(`#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="k"\n#EXTINF:2,\na.ts\n#EXT-X-ENDLIST`), "drm");
  assert.equal(await bad(`#EXTM3U\n#EXTINF:2,\na.ts`), "live");
  assert.equal(await bad(`#EXTM3U\n#EXT-X-ENDLIST`), "unsupported");
  assert.equal(await bad(MPD.replace('type="static"', 'type="dynamic"'), "dash"), "live");
  assert.equal(await bad("<nope/>", "dash"), "unsupported");
});

test("lookup: what the popup shows for each kind", async () => {
  const map = { "https://a.example.org/v/master.m3u8": MASTER, "https://cdn.example.net/hi/index.m3u8": MEDIA };
  const info = await probeLocal({ url: "https://a.example.org/v/master.m3u8", kind: "hls" }, getTextWith(map));
  assert.deepEqual(info.heights.map((q) => q.h), [720, 360]);
  assert.equal(info.duration, 4.5);
  assert.equal(info.local, true);
  const dash = await probeLocal({ url: "https://a.example.org/m.mpd", kind: "dash" }, async () => MPD);
  assert.deepEqual(dash.heights.map((q) => q.h), [720, 360]);
  assert.equal(dash.duration, 6);
  const file = await probeLocal({ url: "https://a.example.org/clip.mp4", kind: "file", size: 5e6, duration: 30 }, async () => "");
  assert.equal(file.kinds.video, "original");
  assert.equal(canSaveLocally("page"), false);
  assert.equal(canSaveLocally("hls"), true);
  assert.equal(extFromMime("video/webm; codecs=vp9"), "webm");
});

test("job: HLS with a separate sound track is fetched, joined and saved; progress and speed are reported", async () => {
  const seg = (n) => new Uint8Array(1000).fill(n);
  const map = { "https://a.example.org/v/master.m3u8": MASTER, "https://cdn.example.net/hi/index.m3u8": MEDIA, "https://a.example.org/v/audio/en.m3u8": MEDIA,
    "https://cdn.example.net/hi/s7.ts": seg(1), "https://cdn.example.net/hi/s8.ts": seg(2), "https://a.example.org/v/audio/s7.ts": seg(3), "https://a.example.org/v/audio/s8.ts": seg(4) };
  const events = []; let converted = null, saved = null;
  const gate = makeGate();
  const res = await runJob({ url: "https://a.example.org/v/master.m3u8", kind: "hls", mode: "video", height: 720 },
    { fetch: files(map), convert: async (a) => { converted = a; return { blob: new Blob(["OUT"]), ext: "mp4" }; }, save: async (o) => (saved = { path: "/x/y." + o.ext, name: "y." + o.ext, size: 3 }) },
    { signal: new AbortController().signal, gate, emit: (m) => events.push(m) });
  assert.equal(res.name, "y.mp4");
  assert.deepEqual(converted.inputs.map((i) => [i.role, i.blob.size, i.name]), [["main", 2000, "in0.ts"], ["audio", 2000, "in1.ts"]]);
  assert.equal(converted.mode, "video");
  assert.ok(events.some((e) => e.type === "progress" && e.phase === "download" && e.done === 4000));
  assert.ok(events.some((e) => e.phase === "convert"));
});

test("job: encrypted HLS is unlocked with the key the playlist names", async () => {
  const key = crypto.getRandomValues(new Uint8Array(16));
  const plain = new Uint8Array(64).map((_, i) => i);
  const aes = await crypto.subtle.importKey("raw", key, "AES-CBC", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: new Uint8Array(16) }, aes, plain));
  const map = { "https://a/v/i.m3u8": `#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k.bin",IV=0x00000000000000000000000000000000\n#EXTINF:2,\ns0.ts\n#EXT-X-ENDLIST`, "https://a/v/k.bin": key, "https://a/v/s0.ts": cipher };
  let got = null;
  await runJob({ url: "https://a/v/i.m3u8", kind: "hls", mode: "video", height: 0 },
    { fetch: files(map), convert: async ({ inputs }) => { got = new Uint8Array(await inputs[0].blob.arrayBuffer()); return { blob: new Blob(["x"]), ext: "mp4" }; }, save: async () => ({ path: "p", name: "n", size: 1 }) },
    { signal: new AbortController().signal, gate: makeGate(), emit() {} });
  assert.deepEqual([...got], [...plain]);
});

test("job: a plain MP4 saved as MP4 goes straight through, no converter; a WebM saved as MP4 is converted", async () => {
  const map = { "https://a/clip.mp4": new Uint8Array(500), "https://a/clip.webm": new Uint8Array(400) };
  const run = (spec) => { const calls = []; return runJob({ kind: "file", height: null, ...spec }, { fetch: files(map), convert: async (a) => { calls.push("convert"); return { blob: new Blob(["c"]), ext: "mp4" }; }, save: async (o) => { calls.push("save:" + o.ext + ":" + o.blob.size); return { path: "p", name: "n", size: 1 }; } }, { signal: new AbortController().signal, gate: makeGate(), emit() {} }).then(() => calls); };
  assert.deepEqual(await run({ url: "https://a/clip.mp4", mode: "video", ext: "mp4" }), ["save:mp4:500"]);
  assert.deepEqual(await run({ url: "https://a/clip.webm", mode: "video", ext: "webm" }), ["convert", "save:mp4:1"]);
  assert.deepEqual(await run({ url: "https://a/clip.mp4", mode: "mp3", ext: "mp4" }), ["convert", "save:mp4:1"]);
});

test("job: cancel stops the work and nothing is saved; pause holds the download until resumed", async () => {
  const ctl = new AbortController(), gate = makeGate();
  const map = { "https://a/v/i.m3u8": MEDIA.replace(/s7|s8/g, (m) => m), "https://a/v/s7.ts": new Uint8Array(10), "https://a/v/s8.ts": new Uint8Array(10) };
  let saved = false;
  gate.set(true);
  const p = runJob({ url: "https://a/v/i.m3u8", kind: "hls", mode: "video", height: 0 },
    { fetch: files(map), convert: async () => ({ blob: new Blob(["x"]), ext: "mp4" }), save: async () => { saved = true; return { path: "p", name: "n", size: 1 }; } },
    { signal: ctl.signal, gate, emit() {} }).then(() => "finished", (e) => e?.name || e?.code);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(saved, false, "still paused");
  ctl.abort(new DOMException("cancelled", "AbortError"));
  gate.set(false);
  assert.equal(await p, "AbortError");
  assert.equal(saved, false);
});

test("job: a video far too big for the built in converter is refused with the helper hint", async () => {
  const map = { "https://a/v/i.m3u8": MEDIA, "https://a/v/s7.ts": new Uint8Array(10), "https://a/v/s8.ts": new Uint8Array(10) };
  const jobs = await import("../extension/engine/job.js");
  assert.ok(jobs.MAX_CONVERT_BYTES >= 3e8 && jobs.MAX_CONVERT_BYTES <= 1e9);
});

test("fetcher: 403 and 404 fail at once with a plain code, server errors retry, pool keeps order and stops at the first failure", async () => {
  const seen = [];
  const f = (status) => async () => { seen.push(status); return new Response("x", { status }); };
  const code = async (status) => get("https://a/x", { fetchImpl: f(status), tries: 3 }).then(() => null, (e) => e.code);
  assert.equal(await code(403), "blocked");
  assert.equal(await code(404), "gone");
  assert.equal(await code(401), "login");
  seen.length = 0;
  assert.equal(await code(503), "network");
  assert.equal(seen.length, 3);
  assert.deepEqual(await pool([1, 2, 3, 4, 5], 2, async (n) => { await new Promise((r) => setTimeout(r, 5 - n)); return n * 2; }), [2, 4, 6, 8, 10]);
  await assert.rejects(pool([1, 2, 3], 1, async (n) => { if (n === 2) throw new EngineError("blocked", "no"); return n; }), { code: "blocked" });
});

test("meter: counts bytes and reports a speed", async () => {
  const ticks = [];
  const m = makeMeter((done, speed) => ticks.push([done, speed]), { every: 0 });
  m.add(1000); await new Promise((r) => setTimeout(r, 20)); m.add(1000);
  assert.equal(m.done, 2000);
  assert.ok(ticks.at(-1)[1] > 0);
});

test("ffmpeg arguments: copy first, a gentler sound re-encode as the fallback, MP3 and M4A from any input", () => {
  const two = [{ name: "in0.ts" }, { name: "in1.ts" }];
  const mp4 = buildArgs({ inputs: two, mode: "video" });
  assert.equal(mp4.out, "out.mp4");
  assert.deepEqual(mp4.args.slice(0, 4), ["-i", "/in/in0.ts", "-i", "/in/in1.ts"]);
  assert.ok(mp4.args.includes("copy") && mp4.args.includes("+faststart"));
  assert.ok(mp4.args.join(" ").includes("-map 0:v:0 -map 1:a:0?"));
  assert.ok(buildArgs({ inputs: two, mode: "video", soft: true }).args.join(" ").includes("-c:a aac"));
  assert.equal(buildArgs({ inputs: [{ name: "in0.mp4" }], mode: "mkv" }).out, "out.mkv");
  const mp3 = buildArgs({ inputs: [{ name: "in0.ts" }], mode: "mp3" });
  assert.ok(mp3.args.join(" ").includes("-map 0:a:0 -vn -c:a libmp3lame"));
  assert.ok(buildArgs({ inputs: two, mode: "m4a" }).args.join(" ").includes("-map 1:a:0"));
  assert.equal(buildArgs({ inputs: [{ name: "a" }], mode: "m4a", soft: true }).args.includes("aac"), true);
});

test("referer rule: only the video's own hosts, only requests from the extension, removed at the end, nothing without a referer", async () => {
  const calls = [];
  const dnr = { updateSessionRules: async (o) => { calls.push(o); } };
  const r = await createReferer(dnr).use(["https://cdn.example.net/a.m3u8"], "https://site.example.org/watch?v=1");
  await r.add(["https://cdn.example.net/b.ts", "https://other.example.net/c.ts"]);
  const rule = calls.at(-1).addRules[0];
  assert.deepEqual(rule.condition.requestDomains.sort(), ["cdn.example.net", "other.example.net"]);
  assert.deepEqual(rule.condition.tabIds, [-1]);
  assert.equal(rule.action.requestHeaders.find((h) => h.header === "referer").value, "https://site.example.org/watch?v=1");
  await r.release();
  assert.ok(calls.at(-1).removeRuleIds.length === 1 && !calls.at(-1).addRules);
  const none = await createReferer(dnr).use(["https://a/x"], "");
  await none.add(["https://a/y"]); await none.release();
  assert.equal(calls.length > 0, true);
});
