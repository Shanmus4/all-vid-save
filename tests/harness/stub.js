// Fake Chrome for looking at the popup in a normal page. Sample data only (public test names).
const cards = [
  { id: "c1", url: "https://example.org/media/big_buck_bunny.m3u8", kind: "hls", source: "network", size: null, poster: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 54'%3E%3Crect width='96' height='54' fill='%23345'/%3E%3Cpolygon points='0,54 40,10 70,40 96,22 96,54' fill='%2379a'/%3E%3C/svg%3E", duration: 596, referer: "https://example.org/watch", pageUrl: "https://example.org/watch", title: "Big Buck Bunny", role: "main" },
  { id: "c2", url: "https://example.org/media/clip.mp4", kind: "file", source: "network", size: 18400000, poster: null, duration: 42, referer: "https://example.org/watch", pageUrl: "https://example.org/watch", title: "A very long title for a clip that keeps going on and on so we can see how two lines clamp nicely in the card" },
  { id: "c3", url: "https://example.org/protected", kind: "page", source: "page", size: null, poster: null, duration: null, referer: null, pageUrl: "https://example.org/watch", title: "Protected show" },
  { id: "c4", url: "https://example.org/podcast.mp3", kind: "audio", source: "network", size: 5100000, poster: null, duration: 300, referer: null, pageUrl: "https://example.org/watch", title: "podcast" },
  { id: "c5", url: "https://example.org/side-a.mp4", kind: "file", source: "dom", size: 2400000, poster: null, duration: 12, referer: null, pageUrl: "https://example.org/watch", title: "Up next: cat jumps", role: "minor" },
  { id: "c6", url: "https://example.org/side-b.mp4", kind: "file", source: "dom", size: 3100000, poster: null, duration: 15, referer: null, pageUrl: "https://example.org/watch", title: "Up next: dog runs", role: "minor" },
];
// the Reddit + Vimeo case: one hidden player card plus three streams of the same video
cards.push(
  { id: "d1", url: "https://example.org/watch", kind: "page", source: "page", size: null, poster: null, duration: 384, referer: null, pageUrl: "https://example.org/watch", title: "Six minutes of a dude bumping into his cousin", role: "main", twinOf: null },
  { id: "d2", url: "https://v.example.net/master.m3u8", kind: "hls", source: "network", size: null, poster: null, duration: null, referer: null, pageUrl: "https://example.org/watch", title: "master", role: "main", twinOf: "d1" },
  { id: "d3", url: "https://v.example.net/manifest.mpd", kind: "dash", source: "network", size: null, poster: null, duration: null, referer: null, pageUrl: "https://example.org/watch", title: "manifest", role: "main", twinOf: "d1" },
  { id: "d4", url: "https://v.example.net/clip.mp4", kind: "file", source: "network", size: 542, poster: null, duration: null, referer: null, pageUrl: "https://example.org/watch", title: "clip", role: "main", twinOf: "d1" },
);
if (new URLSearchParams(location.search).get("s") === "clip") cards.unshift({ id: "k1", url: "http://127.0.0.1:8766/sample.mp4", kind: "file", source: "network", size: 431776, poster: null, duration: 20, referer: null, pageUrl: "https://example.org/watch", title: "Hover me (sample clip)", role: "main", twinOf: null });
cards.push(
  { id: "pl1", url: "https://example.org/playlist/7", kind: "playlist", source: "page", size: null, poster: null, duration: null, referer: null, pageUrl: "https://example.org/watch", title: "playlist", role: "main", twinOf: null },
  { id: "em1", url: "https://player.vimeo.com/video/123", kind: "page", source: "page", size: null, poster: null, duration: 95, referer: null, pageUrl: "https://example.org/watch", title: "media", role: "main", twinOf: null, embed: true },
);
const infos = {
  pl1: { playlist: true, title: "Year in Search (unofficial)", count: 19, thumbnail: null, total_duration: 14400, items: [], has_video: true, has_audio: true, heights: [] },
  em1: { title: "Opening keynote", duration: 95, thumbnail: null, has_video: true, has_audio: true, heights: [{ h: 1440, size: null }, { h: 1080, size: 80e6 }, { h: 720, size: 40e6 }, { h: 480, size: null }, { h: 360, size: null }, { h: 240, size: null }] },
  d1: { title: "Six minutes of a dude bumping into his cousin", duration: 384, thumbnail: null, has_video: true, has_audio: true, heights: [{ h: 720, size: 90e6 }, { h: 480, size: 50e6 }] },
  d2: { title: "master", duration: 384, has_video: true, has_audio: true, heights: [{ h: 720, size: null }] },
  d3: { title: "manifest", duration: 384, has_video: true, has_audio: true, heights: [{ h: 720, size: null }] },
  d4: { title: "clip", duration: 384, has_video: true, has_audio: true, heights: [] },
  c1: { title: "Big Buck Bunny", duration: 596, thumbnail: null, has_video: true, has_audio: true, audio_sizes: { m4a: 9e6, mp3: 18e6 }, heights: [{ h: 2160, size: 900e6, sizes: { video: 900e6, mkv: 610e6 }, kinds: { video: "original", mkv: "remux" } }, { h: 1080, size: 210e6, sizes: { video: 210e6, mkv: 150e6 }, kinds: { video: "original", mkv: "remux" } }, { h: 720, size: 110e6, sizes: { video: 165e6, mkv: 80e6 }, est: true, estMkv: true, kinds: { video: "recode", mkv: "recode" } }, { h: 480, size: 55e6, sizes: { video: 55e6, mkv: 55e6 }, kinds: { video: "original", mkv: "original" } }] },
  c2: { title: "clip", duration: 42, has_video: true, has_audio: true, heights: [] },
  k1: { title: "Hover me (sample clip)", duration: 20, has_video: true, has_audio: true, heights: [] },
  c4: { title: "podcast", duration: 300, has_video: false, has_audio: true, heights: [] },
};
// Store pictures: invented clips and drawn thumbnails, so no real video frame or brand appears in the store images.
const storeScene = ["store", "storejobs"].includes(new URLSearchParams(location.search).get("s"));
if (storeScene) {
  const art = (a, b, shape) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='320' height='180' fill='url(#g)'/>${shape}</svg>`);
  const posters = {
    lake: art("#f7c59f", "#4d6a8f", "<circle cx='230' cy='62' r='26' fill='#fff3d6'/><path d='M0 120 L70 72 L130 112 L200 64 L320 130 L320 180 L0 180Z' fill='#2f4560'/><rect y='128' width='320' height='52' fill='#27384d' opacity='.55'/>"),
    market: art("#ffd36e", "#e0628a", "<rect x='40' y='84' width='70' height='60' fill='#fff' opacity='.85'/><rect x='130' y='70' width='70' height='74' fill='#fff' opacity='.7'/><rect x='220' y='92' width='60' height='52' fill='#fff' opacity='.85'/><rect y='144' width='320' height='36' fill='#7a2e55' opacity='.6'/>"),
    talk: art("#b9a7f5", "#2b2a55", "<circle cx='160' cy='72' r='26' fill='#f3e8ff'/><path d='M104 160 Q160 96 216 160Z' fill='#f3e8ff'/>"),
  };
  cards.length = 0;
  cards.push(
    { id: "s1", url: "https://example.org/media/lake-timelapse.m3u8", kind: "hls", source: "network", size: null, poster: posters.lake, duration: 222, referer: null, pageUrl: "https://example.org/watch", title: "Lake at sunrise (time lapse)", role: "main", twinOf: null },
    { id: "s2", url: "https://example.org/media/market-walk.mp4", kind: "file", source: "network", size: 96e6, poster: posters.market, duration: 154, referer: null, pageUrl: "https://example.org/watch", title: "Evening market walk", role: "main", twinOf: null },
    { id: "s3", url: "https://example.org/media/talk-audio.mp3", kind: "audio", source: "network", size: 31e6, poster: posters.talk, duration: 1960, referer: null, pageUrl: "https://example.org/watch", title: "Design talk (audio)", role: "main", twinOf: null });
  const k = (v, m) => ({ video: v, mkv: m });
  Object.assign(infos, {
    s1: { title: "Lake at sunrise (time lapse)", duration: 222, thumbnail: null, has_video: true, has_audio: true, audio_sizes: { m4a: 3.4e6, mp3: 3.6e6 }, audio_kinds: { m4a: "original", mp3: "recode" },
      heights: [{ h: 1080, size: 210e6, sizes: k(210e6, 190e6), kinds: k("original", "remux") }, { h: 720, size: 120e6, sizes: k(120e6, 110e6), kinds: k("original", "remux") }, { h: 480, size: 62e6, sizes: k(62e6, 58e6), kinds: k("original", "remux") }] },
    s2: { title: "Evening market walk", duration: 154, thumbnail: null, has_video: true, has_audio: true, audio_sizes: { m4a: 2.4e6, mp3: 2.5e6 }, audio_kinds: { m4a: "original", mp3: "recode" },
      heights: [{ h: 720, size: 96e6, sizes: k(96e6, 88e6), kinds: k("original", "remux") }, { h: 480, size: 48e6, sizes: k(48e6, 44e6), kinds: k("original", "remux") }] },
    s3: { title: "Design talk (audio)", duration: 1960, thumbnail: null, has_video: false, has_audio: true, heights: [], audio_sizes: { m4a: 31e6, mp3: 31e6 }, audio_kinds: { m4a: "original", mp3: "original" } },
  });
}
const q = new URLSearchParams(location.search);
const scenario = q.get("s") || "normal";
let jobs = scenario === "storejobs" ? [
  { id: "t1", title: "Lake at sunrise (time lapse)", mode: "video", height: 1080, state: "running", done: 126e6, total: 210e6, speed: 6.4e6, eta: 13, site: "example.org", createdAt: 3, thumb: null },
  { id: "t2", title: "Evening market walk", mode: "mkv", height: 720, state: "done", size: 88e6, path: "/x/a.mkv", name: "a.mkv", site: "example.org", kind: "remux", createdAt: 2 },
  { id: "t3", title: "Design talk (audio)", mode: "mp3", height: null, state: "done", size: 31e6, path: "/x/a.mp3", name: "a.mp3", site: "example.org", createdAt: 1 },
] : scenario === "jobs" ? [
  { id: "j1", title: "Big Buck Bunny", mode: "video", height: 1080, state: "running", done: 84e6, total: 210e6, speed: 3.2e6, eta: 40, createdAt: 5 },
  { id: "j2", title: "Merging parts", mode: "video", height: 720, state: "converting", convert: true, kind: "recode", done: 1, total: 1, createdAt: 4 },
  { id: "j3", title: "Podcast episode", mode: "mp3", height: null, state: "done", size: 5100000, path: "/x/a.mp3", name: "a.mp3", createdAt: 3 },
  { id: "j4", title: "Secret show", mode: "video", height: 720, state: "error", error: { code: "drm", message: "This video is copy protected (DRM). All Vid Save cannot save it." }, createdAt: 2 },
  { id: "j5", title: "Unknown size", mode: "video", height: null, state: "running", done: 3e6, total: null, createdAt: 1 },
  { id: "j6", title: "MasterChef USA Season 13 | Full Episodes", mode: "mkv", height: 1080, state: "running", playlist: true, index: 3, count: 5, item: "Episode 3", done: 220e6, total: 1000e6, speed: 13.4e6, eta: 59, createdAt: 6,
    items: [{ i: 1, t: "Episode 1: Auditions", state: "done", size: 820e6 }, { i: 2, t: "Episode 2: Mystery Box", state: "done", size: 790e6 }, { i: 3, t: "Episode 3: The Finale Challenge", state: "running" },
      { i: 4, t: "Episode 4", d: 2640, state: "queued" }, { i: 5, t: "Episode 5: Gone", state: "error", message: "The video is not available any more." }, { i: 6, t: "Episode 6", state: "skipped" }] },
  { id: "j7", title: "Road trip mix", mode: "video", height: 720, state: "done", playlist: true, index: 12, count: 12, size: 640e6, path: "/x/Road trip mix", name: "Road trip mix", createdAt: 0,
    items: [{ i: 1, t: "Day one", state: "done", size: 300e6 }, { i: 2, t: "Day two", state: "done", size: 340e6 }] },
  { id: "j8", title: "A paused clip", url: "https://example.org/media/clip.mp4", mode: "video", height: 720, state: "paused", done: 30e6, total: 90e6, createdAt: 7 },
] : [];
let settings = { bySite: false, playlistFolder: true, quality: 1080, format: "video", badge: true };
const delay = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const ok = (data) => ({ ok: true, data });
const fail = (code, message) => ({ ok: false, error: { code, message } });

const handlers = {
  cards: async () => scenario === "blocked" ? ok({ supported: true, blocked: true, cards: [] }) : scenario === "empty" ? ok({ supported: true, cards: [] }) : scenario === "unsupported" ? ok({ supported: false, cards: [] }) : ok({ supported: true, cards }),
  preview: async () => fail("failed", "No preview in the test page"),
  probe: async ({ url }) => {
    const c = cards.find((x) => x.url === url);
    await delay(storeScene ? 120 : c.id === "c1" ? 700 : 300);
    if (scenario === "nohelper" && ["page", "playlist"].includes(c.kind)) return fail("no_helper", "This video needs the optional helper program, which is not installed. See the README for how to add it.");
    if (c.id === "c3") return fail("drm", "This video is copy protected (DRM). All Vid Save cannot save it.");
    return ok(infos[c.id]);
  },
  hello: async () => scenario === "nohelper" ? fail("no_helper", "no helper") : ok({ version: "0.1.0", tools: { ytdlp: { version: "2026.12.12" }, ffmpeg: { version: "9.1" } } }),
  jobs: async () => ok(jobs),
  settings: async () => ok(settings),
  saveSettings: async ({ settings: s }) => { settings = s; return ok(s); },
  download: async ({ item, mode, height }) => { jobs = [{ id: "n" + jobs.length, title: item.title, mode, height: height ?? null, state: "queued", done: 0, total: null, createdAt: Date.now() }, ...jobs]; return ok({ duplicate: false }); },
  cancel: async ({ id }) => { const j = jobs.find((x) => x.id === id); if (j) j.state = "cancelled"; return ok(null); },
  remove: async ({ id }) => { jobs = jobs.filter((x) => x.id !== id); return ok(null); },
  clear: async () => { jobs = jobs.filter((j) => !["done", "error", "cancelled"].includes(j.state)); return ok(null); },
  pause: async ({ id }) => { const j = jobs.find((x) => x.id === id); if (j) j.state = "paused"; return ok(null); },
  resume: async ({ id }) => { const j = jobs.find((x) => x.id === id); if (j) j.state = "running"; return ok(null); },
  item: async ({ id, index, action }) => { const j = jobs.find((x) => x.id === id); const it = j?.items?.find((x) => x.i === index); if (it) it.state = action === "skip" ? "skipped" : "queued"; return ok(null); },
  retry: async () => ok(null), open: async () => ok(null), reveal: async () => ok(null),
};
window.chrome = {
  runtime: { id: "x", sendMessage: async (m) => handlers[m.type](m), getManifest: () => ({ version: "0.7.11" }) },
  tabs: { query: async () => [{ id: 1 }] },
  storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} }, onChanged: { addListener() {} } },
  windows: { create: async () => {} },
};

// Picture helper: ?open=quality | format | downloads | settings opens that part after the page has settled.
const openWhat = new URLSearchParams(location.search).get("open");
if (openWhat) setTimeout(() => {
  const click = (sel) => document.querySelector(sel)?.click();
  if (openWhat === "quality") click(".quality");
  else if (openWhat === "format") click(".fmt");
  else if (openWhat === "downloads") click("#tab-downloads");
  else if (openWhat === "settings") click("#btn-settings");
}, 900);
