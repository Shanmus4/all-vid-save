// Pure helpers: decide what counts as a video, tidy addresses, pick names. No Chrome APIs here, so they can be tested.
import { EDITION } from "./edition.js";

const SEGMENT_EXT = new Set(["ts", "m4s", "cmfv", "cmfa", "m4f", "mts", "aac_seg"]);
const FILE_EXT = new Set(["mp4", "m4v", "webm", "mov", "mkv", "flv", "avi", "ogv", "3gp", "wmv", "mpg", "mpeg"]);
const AUDIO_EXT = new Set(["mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "flac"]);
const HLS_MIME = /^(application\/(vnd\.apple\.mpegurl|x-mpegurl)|audio\/(x-)?mpegurl)$/;
const SEGMENT_MIME = /^(video\/mp2t|video\/iso\.segment|audio\/mp2t|application\/octet-stream-seg)$/;
const MIN_FILE_BYTES = 100 * 1000; // below this it is an ad pixel or a sound effect, not a video
// Sites that serve video in tiny chunks. The page address handles these through yt-dlp instead.
const CHUNK_HOSTS = /(^|\.)googlevideo\.com$/;
// A player's own stream pieces ("videoplayback") cannot be saved alone and always answer 403 outside the player.
const CHUNK_PATH = /\/videoplayback(\/|$)/i;

/** True for a raw piece of a site player's stream: never a video of its own. */
export function isPlayerChunk(url) {
  try {
    const u = new URL(url);
    return CHUNK_HOSTS.test(u.hostname) || CHUNK_PATH.test(u.pathname);
  } catch { return false; }
}

/** YouTube Studio edit pages (studio.youtube.com/video/ID/...) map to the public watch address, or null. */
export function studioWatchUrl(pageUrl) {
  try {
    const u = new URL(pageUrl);
    const m = u.hostname === "studio.youtube.com" && u.pathname.match(/^\/video\/([\w-]{6,20})(\/|$)/);
    return m ? "https://www.youtube.com/watch?v=" + m[1] : null;
  } catch { return null; }
}
// Names like seg-12.mp4, chunk_3.mp4, init.mp4 or frag7.mp4 are pieces of a longer video, not videos.
const SEGMENT_NAME = /(^|[^a-z])(seg|segment|chunk|frag|fragment|init)[-_]?\d*\.(mp4|m4v|webm)$/i;
const RANGE_PARAMS = ["range", "bytestart", "byteend", "rn", "rbuf", "bytes"];
export const MAX_ITEMS_PER_TAB = 60;

export function extOf(url) {
  try {
    const name = new URL(url).pathname.split("/").pop() || "";
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  } catch {
    return "";
  }
}

/** A picture the popup may show: a web address, or a small embedded jpeg/png/webp the page scan grabbed. */
export function isImageUrl(url) {
  return isHttp(url) || (typeof url === "string" && url.length < 80000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url));
}

export function isHttp(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url) && url.length < 4000;
}

/** Same media, different byte range or fragment = same key. */
export function dedupeKey(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const p of RANGE_PARAMS) u.searchParams.delete(p);
    return u.toString();
  } catch {
    return url;
  }
}

export function parseContentRange(value) {
  const m = /\/(\d+)\s*$/.exec(value || "");
  return m ? Number(m[1]) : null;
}

/**
 * Look at one response and return {kind, mime, size} or null when it is not a video worth listing.
 * kind: "hls" | "dash" | "smooth" | "file" | "audio"
 */
export function classify({ url, mime = "", size = null, resourceType = "", status = 200 }) {
  if (!isHttp(url) || (status && (status < 200 || status >= 300))) return null;
  if (isPlayerChunk(url) || !URL.canParse(url)) return null;
  const m = String(mime).split(";")[0].trim().toLowerCase();
  const ext = extOf(url);
  if (SEGMENT_EXT.has(ext) || SEGMENT_MIME.test(m)) return null;
  try {
    if (SEGMENT_NAME.test(new URL(url).pathname.split("/").pop() || "")) return null;
  } catch { /* classify already checked the address */ }
  if (m.startsWith("image/") || m.startsWith("text/html") || m.startsWith("font/") || m === "text/css") return null;

  let kind = null;
  if (ext === "m3u8" || HLS_MIME.test(m)) kind = "hls";
  else if (ext === "mpd" || m === "application/dash+xml") kind = "dash";
  else if (/\.ism\/manifest/i.test(url) || m === "application/vnd.ms-sstr+xml" || ext === "f4m") kind = "smooth";
  else if (m.startsWith("video/") || FILE_EXT.has(ext)) kind = "file";
  else if (m.startsWith("audio/") || AUDIO_EXT.has(ext)) kind = "audio";
  else if (resourceType === "media") kind = "file";
  if (!kind) return null;
  // a .mp4 name on an html or json reply is an error page, not a video
  if (m.startsWith("application/json") || m.startsWith("text/")) return null;
  if ((kind === "file" || kind === "audio") && size !== null && size < MIN_FILE_BYTES) return null;
  return { kind, mime: m, size };
}

/** Add an item to a tab's list. Returns true when the list changed. Keeps the newest MAX_ITEMS_PER_TAB. */
export function addItem(items, item) {
  const key = dedupeKey(item.url);
  const found = items.find((i) => i.key === key);
  if (found) {
    if (item.poster && !found.poster) found.poster = item.poster;
    if (item.title && !found.title) found.title = item.title;
    if (item.duration && !found.duration) found.duration = item.duration;
    if (item.size && (!found.size || item.size > found.size)) found.size = item.size;
    return false;
  }
  items.push({ ...item, key });
  if (items.length > MAX_ITEMS_PER_TAB) items.shift();
  return true;
}

const HASHY = /^[a-f0-9_-]{16,}$/i;
// File names that say nothing about the video. Seen in the wild: media.mp4, 20128621.mp4, index.m3u8, output.mp4.
const GENERIC_NAME = /^(index|master|main|playlist|manifest|video|videos|media|stream|chunklist|output|file|download|clip|movie|play|player|source|content|vid|v|hls|dash|mp4|default|original|sd|hd|high|low|medium|stream_?\d*)$/i;

/** True when a name tells a person nothing: empty, very short, only digits or a hash, or a stock word. */
export function isWeakName(name) {
  const t = String(name || "").replace(/\s+/g, " ").trim();
  if (t.length < 4) return true;
  const squeezed = t.replace(/[ _.-]/g, "");
  return /^\d+$/.test(squeezed) || HASHY.test(t.replace(/ /g, "")) || GENERIC_NAME.test(t);
}

/** A readable name for the video. */
export function pickTitle({ domTitle, url, pageTitle }) {
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  if (clean(domTitle).length > 2) return clean(domTitle).slice(0, 200);
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
    const base = clean(last.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_+]+/g, " "));
    if (!isWeakName(base)) return base.slice(0, 200);
  } catch {
    /* fall through to the page title */
  }
  return clean(pageTitle).slice(0, 200) || "video";
}

/** The name to save under: the card's own name, unless it is a stock word or number and the lookup found a real title. */
export function betterTitle(cardTitle, infoTitle) {
  const info = String(infoTitle || "").replace(/\s+/g, " ").trim();
  return isWeakName(cardTitle) && info && !isWeakName(info) ? info.slice(0, 200) : String(cardTitle || info || "video");
}

/** Short label for how the video reaches us: HLS, DASH, MP4, MP3, HTML5 (a player on the page), EMBED, PLAYLIST. */
export function tagOf({ kind, url, mime = "", source = "", embed = false, info = null }) {
  if (info?.playlist || kind === "playlist") return "PLAYLIST";
  if (kind === "hls") return "HLS";
  if (kind === "dash") return "DASH";
  if (kind === "smooth") return "MSS";
  if (kind === "page") return embed ? "EMBED" : "HTML5";
  const ext = extOf(url) || String(mime).split("/")[1]?.replace(/^x-/, "") || "";
  const known = /^[a-z0-9]{2,4}$/.test(ext) ? ext.toUpperCase() : "";
  return known || (kind === "audio" ? "AUDIO" : "FILE");
}

// Sites whose video is always locked (DRM). Same list idea as the helper; the popup uses it to say so at once.
const DRM_HOSTS = /(^|\.)(netflix|disneyplus|hulu|primevideo|max|hbomax|peacocktv|paramountplus|crunchyroll|hotstar|jiocinema|sonyliv|zee5|spotify|canalplus|dazn|viaplay)\.[a-z.]+$|^tv\.apple\.com$/i;

export function isDrmSite(url) {
  try { return DRM_HOSTS.test(new URL(url).hostname); } catch { return false; }
}

const YOUTUBE_HOSTS = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com)$/i;

/** True for an address this edition must not touch. Only the Chrome Web Store edition blocks anything (YouTube),
 *  because the store's rules do not allow YouTube downloads. The GitHub edition blocks nothing. */
export function isBlockedHere(url, edition = EDITION) {
  if (!edition.store) return false;
  try { return YOUTUBE_HOSTS.test(new URL(url).hostname); } catch { return false; }
}

const PLAYLIST_PATH = /\/(playlists?|sets|showcases?|albums?|series|courses?)\//i;

/** Playlist addresses worth trying for the open page. The helper decides whether they really are playlists. */
export function playlistUrls(pageUrl) {
  let u;
  try { u = new URL(pageUrl); } catch { return []; }
  if (!/^https?:$/.test(u.protocol)) return [];
  const host = u.hostname.replace(/^www\./, "");
  const out = [];
  const list = u.searchParams.get("list");
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host) && list && /^[\w-]{10,60}$/.test(list) && !/^RD/i.test(list)) {
    out.push("https://www.youtube.com/playlist?list=" + list); // RD lists are endless auto mixes: skipped
  } else if (/\/playlist(\/|$)/i.test(u.pathname) || PLAYLIST_PATH.test(u.pathname + "/")) {
    u.hash = "";
    out.push(u.toString());
  }
  return out;
}

/**
 * Which cards to show. One video often reaches us several ways (the page's player, its HLS playlist, its DASH
 * manifest, a plain file), so the same video would be listed 2 to 4 times. Cards are the same video when their
 * lengths agree within 1.5 s. A card flagged twinOf (a network stream found on a page whose one main player hides
 * its address) is treated as the same video as that player until its own details say otherwise.
 * entries: [{id, source, kind, duration, info, failed, twinOf}]. Returns the set of ids to show.
 */
export function visibleCardIds(entries) {
  const dur = (e) => e.info?.duration ?? e.duration ?? null;
  const settled = (e) => !!e.info || !!e.failed;
  // A playlist card is only worth showing when the helper confirmed a real playlist.
  const dropped = (e) => e.kind === "playlist" && (e.failed || (e.info && !e.info.playlist));
  entries = entries.filter((e) => !dropped(e));
  const score = (e) => (e.failed ? -1e6 : 0) + (e.source === "page" ? 1000 : 0) + (e.info?.heights?.length || 0) * 10 + (e.info?.thumbnail ? 1 : 0);
  const same = (a, b) => {
    if (a.kind === "playlist" || b.kind === "playlist") return false;
    const da = dur(a), db = dur(b);
    if (a.twinOf === b.id || b.twinOf === a.id) {
      if (!settled(a) || !settled(b) || a.failed !== b.failed) return true; // not known yet, or only one side works
      return da == null || db == null || Math.abs(da - db) <= 1.5;
    }
    if (a.kind === "audio" || b.kind === "audio") return false;
    return da != null && db != null && Math.abs(da - db) <= 1.5;
  };
  const winners = [];
  for (const e of entries) {
    const at = winners.findIndex((w) => same(e, w));
    if (at < 0) winners.push(e);
    else if (score(e) > score(winners[at])) winners[at] = e;
  }
  return new Set(winners.map((w) => w.id));
}

// A video smaller than this share of the biggest one on the page is a side thumbnail, not the main video.
export const MINOR_SHARE = 0.25;
const MIN_MAIN_AREA = 160 * 90;

/**
 * Tell the main video from small side videos (suggestions, hover previews, ads).
 * Takes scan results, returns the same list best first, each with role "main" or "minor".
 * With one video, or when the page gives no size information, everything stays "main".
 */
export function rankVideos(list) {
  const weight = (v) => (v.area || 0) * (v.playing ? 1.5 : 1) * (v.inView ? 1.2 : 1);
  const ranked = list.map((v) => ({ ...v, weight: weight(v) })).sort((a, b) => b.weight - a.weight);
  const top = ranked[0]?.weight || 0;
  return ranked.map((v, i) => {
    const small = top > 0 && i > 0 && (v.weight < top * MINOR_SHARE || (v.area || 0) < MIN_MAIN_AREA || (v.preview && !v.playing));
    return { ...v, role: small ? "minor" : "main" };
  });
}

export function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1000 && i < units.length - 1) { n /= 1000; i++; }
  return (n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)) + " " + units[i];
}

export function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (x) => String(x).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/** Pages where there is nothing to look for. */
export function isScannablePage(url) {
  return isHttp(url);
}


/** What the saved file is, next to what the site serves. One place for the words, used on the cards and in Downloads.
 *  original: the file as the site serves it. repacked: same picture and sound in another wrapper (instant, nothing lost).
 *  converted: picture or sound re-encoded (takes time, changes the size). */
export const KIND_WORD = Object.freeze({ original: "original", remux: "repacked", recode: "converted" });
export const kindWord = (kind) => KIND_WORD[kind] || "";
/** The kind of one saved format at one quality, from a lookup result. */
export function kindOf(info, height, mode) {
  if (mode === "mp3" || mode === "m4a") return info?.audio_kinds?.[mode] || null;
  const q = info?.heights?.find((x) => x.h === height) || info?.heights?.[0];
  return (q?.kinds ?? info?.kinds)?.[mode] || null; // a plain file has no qualities: its kinds sit on the info itself
}
/** The default format "same as the website", worked out for the quality on screen: the format that needs the least
 *  work at that height (original, then repacked, then converted). A tie goes to MP4, which plays everywhere.
 *  The answer can differ by quality (YouTube: MP4 is original up to 1080p, MKV is the closer fit above it).
 *  MP4 when nothing is known. */
export function siteFormat(info, height = null) {
  const list = (info?.heights || []).filter((q) => q.kinds);
  const kinds = (list.find((x) => x.h === height) || list[0])?.kinds || info?.kinds;
  if (!kinds) return "video";
  const cost = { original: 0, remux: 1, recode: 2 };
  const score = (mode) => cost[kinds[mode]] ?? cost.recode;
  return score("mkv") < score("video") ? "mkv" : "video";
}
