// What the popup shows for a video that All Vid Save can save by itself (no helper): sizes, qualities, and what the saved file is.
// Pure functions: the manifests are read elsewhere (hls.js, dash.js) and handed in. Shapes match what the helper's lookup returns.
export const SPEAK_SECONDS_AUDIO = { mp3: 245000 / 8, m4a: 128000 / 8 }; // bytes per second: a rough size for sound only

const AUDIO_ONLY = /^(mp4a|opus|vorbis|flac|ac-3|ec-3|mp3)/i;
export function codecKinds(codecs) {
  const list = String(codecs || "").split(",").map((c) => c.trim()).filter(Boolean);
  if (!list.length) return { video: true, audio: true }; // not said: assume a normal video with sound
  return { video: list.some((c) => !AUDIO_ONLY.test(c)), audio: list.some((c) => AUDIO_ONLY.test(c)) };
}

const estimate = (bandwidth, seconds) => (bandwidth && seconds ? Math.round((bandwidth / 8) * seconds) : null);

function audioBits(duration, withKinds) {
  return {
    audio_sizes: { m4a: duration ? Math.round(duration * SPEAK_SECONDS_AUDIO.m4a) : null, mp3: duration ? Math.round(duration * SPEAK_SECONDS_AUDIO.mp3) : null },
    audio_kinds: withKinds,
  };
}

/** A stream of qualities (HLS variants or DASH videos) -> the list the popup expects. list: [{height, bandwidth, audioBandwidth?}] */
export function heightsFrom(list, duration) {
  const byHeight = new Map();
  for (const s of list) {
    if (!s.height) continue;
    const had = byHeight.get(s.height);
    if (!had || (s.bandwidth || 0) > (had.bandwidth || 0)) byHeight.set(s.height, s);
  }
  return [...byHeight.values()].sort((a, b) => b.height - a.height).slice(0, 30).map((s) => {
    const size = estimate((s.bandwidth || 0) + (s.audioBandwidth || 0), duration);
    return { h: s.height, size, sizes: { video: size, mkv: size }, dl: { video: size, mkv: size }, dlEst: { video: true, mkv: true },
      est: true, estMkv: true, kinds: { video: "remux", mkv: "remux" } };
  });
}

/** An HLS or DASH video. */
export function streamInfo({ qualities, duration, live = false, drm = false, hasVideo = true, hasAudio = true }) {
  return {
    title: null, duration: duration || null, thumbnail: null, uploader: null, site: null, is_live: live, drm, local: true,
    heights: hasVideo ? heightsFrom(qualities, duration) : [],
    ...audioBits(duration, { m4a: hasAudio ? "remux" : null, mp3: hasAudio ? "recode" : null }),
    kinds: hasVideo ? { video: "remux", mkv: "remux" } : null,
    has_video: hasVideo, has_audio: hasAudio, ext: null,
  };
}

const MP4_EXT = new Set(["mp4", "m4v", "mov"]);
const M4A_EXT = new Set(["m4a", "aac"]);

/** A plain file from a web address. kind: "file" (video) or "audio". */
export function fileInfo({ kind, ext, size, duration }) {
  const e = String(ext || "").toLowerCase();
  const video = kind !== "audio";
  return {
    title: null, duration: duration || null, thumbnail: null, uploader: null, site: null, is_live: false, drm: false, local: true,
    heights: [], size: size || null,
    kinds: video ? { video: MP4_EXT.has(e) ? "original" : "remux", mkv: e === "mkv" ? "original" : "remux" } : null,
    ...audioBits(duration, { m4a: M4A_EXT.has(e) ? "original" : "recode", mp3: e === "mp3" ? "original" : "recode" }),
    has_video: video, has_audio: true, ext: e || null,
  };
}

/** Does this save need no work at all? Then Chrome's own downloader fetches the file as it is. */
export function isDirect({ kind, ext, mode }) {
  const e = String(ext || "").toLowerCase();
  if (kind === "file") return (mode === "video" && (e === "mp4" || e === "m4v")) || (mode === "mkv" && e === "mkv");
  if (kind === "audio") return (mode === "mp3" && e === "mp3") || (mode === "m4a" && e === "m4a");
  return false;
}
