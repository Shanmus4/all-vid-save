// The lookup for a video the extension can read by itself: how long, how big, which qualities. Mirrors what the helper's lookup answers.
import { parseMaster, parseMedia } from "./hls.js";
import { parseMpd } from "./dash.js";
import { streamInfo, fileInfo, codecKinds } from "./info.js";
import { EngineError } from "./fetcher.js";
import { extOf } from "../src/media.js";

export const LOCAL_KINDS = Object.freeze(["hls", "dash", "file", "audio"]);
export const canSaveLocally = (kind) => LOCAL_KINDS.includes(kind);

const MIME_EXT = { "video/mp4": "mp4", "video/webm": "webm", "video/x-matroska": "mkv", "video/quicktime": "mov", "video/ogg": "ogv",
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/webm": "weba", "audio/wav": "wav", "audio/x-wav": "wav" };
export const extFromMime = (mime) => MIME_EXT[String(mime || "").split(";")[0].trim().toLowerCase()] || "";
export const fileExtOf = (url, mime) => extOf(url) || extFromMime(mime);

const DRM_TEXT = "This video is copy protected (DRM). All Vid Save cannot save it.";

async function probeHls(url, getText) {
  const text = await getText(url);
  const master = parseMaster(text, url);
  if (!master) {
    const media = parseMedia(text, url);
    if (media.drm) return streamInfo({ qualities: [], duration: media.duration, drm: true });
    const live = !(media.endList || media.vod);
    // A plain playlist has no qualities: only one stream. Whether it has a picture is not written down, so say yes.
    return streamInfo({ qualities: [], duration: media.duration, live });
  }
  const best = [...master.variants].sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0))[0];
  let duration = null, live = false, drm = false;
  try {
    const media = parseMedia(await getText(best.url), best.url);
    duration = media.duration || null; live = !(media.endList || media.vod); drm = media.drm;
  } catch (e) {
    if (e instanceof EngineError && ["login", "gone"].includes(e.code)) throw e; // the quality list is still worth showing
  }
  const audioBandwidth = 0; // the variant's own bandwidth already includes its sound
  const withHeight = master.variants.filter((v) => v.height);
  const kinds = master.variants.map((v) => codecKinds(v.codecs));
  const hasVideo = withHeight.length > 0 || kinds.some((k) => k.video);
  return streamInfo({ qualities: withHeight.map((v) => ({ height: v.height, bandwidth: v.bandwidth, audioBandwidth })), duration, live, drm, hasVideo });
}

async function probeDash(url, getText) {
  const mpd = parseMpd(await getText(url), url);
  if (!mpd) throw new EngineError("unsupported", "No downloadable video was found at this address.");
  const audioBw = Math.max(0, ...mpd.audio.map((a) => a.bandwidth || 0));
  return streamInfo({ qualities: mpd.video.map((v) => ({ height: v.height, bandwidth: v.bandwidth, audioBandwidth: audioBw })),
    duration: mpd.duration, live: mpd.live, drm: mpd.drm, hasVideo: mpd.video.length > 0, hasAudio: mpd.audio.length > 0 || mpd.video.length > 0 });
}

/** spec: {url, kind, mime, size, duration}. getText(url) fetches text. */
export async function probeLocal(spec, getText) {
  if (spec.kind === "hls") return probeHls(spec.url, getText);
  if (spec.kind === "dash") return probeDash(spec.url, getText);
  return fileInfo({ kind: spec.kind, ext: fileExtOf(spec.url, spec.mime), size: spec.size, duration: spec.duration });
}

export { DRM_TEXT };
