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
  pl1: { playlist: true, title: "Year in Search (unofficial)", count: 19, thumbnail: null, items: [], has_video: true, has_audio: true, heights: [] },
  em1: { title: "Opening keynote", duration: 95, thumbnail: null, has_video: true, has_audio: true, heights: [{ h: 1440, size: null }, { h: 1080, size: 80e6 }, { h: 720, size: 40e6 }, { h: 480, size: null }, { h: 360, size: null }, { h: 240, size: null }] },
  d1: { title: "Six minutes of a dude bumping into his cousin", duration: 384, thumbnail: null, has_video: true, has_audio: true, heights: [{ h: 720, size: 90e6 }, { h: 480, size: 50e6 }] },
  d2: { title: "master", duration: 384, has_video: true, has_audio: true, heights: [{ h: 720, size: null }] },
  d3: { title: "manifest", duration: 384, has_video: true, has_audio: true, heights: [{ h: 720, size: null }] },
  d4: { title: "clip", duration: 384, has_video: true, has_audio: true, heights: [] },
  c1: { title: "Big Buck Bunny", duration: 596, thumbnail: null, has_video: true, has_audio: true, heights: [{ h: 2160, size: 900e6 }, { h: 1080, size: 210e6 }, { h: 720, size: 110e6 }, { h: 480, size: 55e6 }] },
  c2: { title: "clip", duration: 42, has_video: true, has_audio: true, heights: [] },
  k1: { title: "Hover me (sample clip)", duration: 20, has_video: true, has_audio: true, heights: [] },
  c4: { title: "podcast", duration: 300, has_video: false, has_audio: true, heights: [] },
};
const q = new URLSearchParams(location.search);
const scenario = q.get("s") || "normal";
let jobs = scenario === "jobs" ? [
  { id: "j1", title: "Big Buck Bunny", mode: "video", height: 1080, state: "running", done: 84e6, total: 210e6, speed: 3.2e6, eta: 40, createdAt: 5 },
  { id: "j2", title: "Merging parts", mode: "video", height: 720, state: "converting", done: 1, total: 1, createdAt: 4 },
  { id: "j3", title: "Podcast episode", mode: "mp3", height: null, state: "done", size: 5100000, path: "/x/a.mp3", name: "a.mp3", createdAt: 3 },
  { id: "j4", title: "Secret show", mode: "video", height: 720, state: "error", error: { code: "drm", message: "This video is copy protected (DRM). All Vid Save cannot save it." }, createdAt: 2 },
  { id: "j5", title: "Unknown size", mode: "video", height: null, state: "running", done: 3e6, total: null, createdAt: 1 },
  { id: "j6", title: "Year in Search (unofficial)", mode: "mkv", height: 1080, state: "running", playlist: true, index: 3, count: 19, item: "Season 13 | Episode 3: The Finale Challenge", finished: [{ i: 1, t: "Season 13 | Episode 1" }, { i: 2, t: "Season 13 | Episode 2: Mystery Box" }], done: 20e6, total: 80e6, speed: 2.1e6, eta: 30, createdAt: 6 },
  { id: "j7", title: "Road trip mix", mode: "video", height: 720, state: "done", playlist: true, index: 12, count: 12, finished: [{ i: 1, t: "Day one" }, { i: 2, t: "Day two" }], size: 640e6, path: "/x/Road trip mix", name: "Road trip mix", createdAt: 0 },
] : [];
let settings = { folder: "AllVidSave", bySite: true, quality: 1080, format: "video", badge: true };
const delay = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const ok = (data) => ({ ok: true, data });
const fail = (code, message) => ({ ok: false, error: { code, message } });

const handlers = {
  cards: async () => scenario === "empty" ? ok({ supported: true, cards: [] }) : scenario === "unsupported" ? ok({ supported: false, cards: [] }) : ok({ supported: true, cards }),
  preview: async () => fail("failed", "No preview in the test page"),
  probe: async ({ url }) => {
    const c = cards.find((x) => x.url === url);
    await delay(c.id === "c1" ? 700 : 300);
    if (c.id === "c3") return fail("drm", "This video is copy protected (DRM). All Vid Save cannot save it.");
    return ok(infos[c.id]);
  },
  hello: async () => scenario === "nohelper" ? fail("no_helper", "The helper program is not set up. Open setup help.") : ok({ version: "0.1.0", tools: { ytdlp: { version: "2026.12.12" }, ffmpeg: { version: "9.1" } } }),
  jobs: async () => ok(jobs),
  settings: async () => ok(settings),
  saveSettings: async ({ settings: s }) => { settings = s; return ok(s); },
  download: async ({ item, mode, height }) => { jobs = [{ id: "n" + jobs.length, title: item.title, mode, height: height ?? null, state: "queued", done: 0, total: null, createdAt: Date.now() }, ...jobs]; return ok({ duplicate: false }); },
  cancel: async ({ id }) => { const j = jobs.find((x) => x.id === id); if (j) j.state = "cancelled"; return ok(null); },
  remove: async ({ id }) => { jobs = jobs.filter((x) => x.id !== id); return ok(null); },
  clear: async () => { jobs = jobs.filter((j) => !["done", "error", "cancelled"].includes(j.state)); return ok(null); },
  retry: async () => ok(null), open: async () => ok(null), reveal: async () => ok(null),
};
window.chrome = {
  runtime: { id: "x", sendMessage: async (m) => handlers[m.type](m), getManifest: () => ({ version: "0.2.2" }) },
  tabs: { query: async () => [{ id: 1 }] },
};
