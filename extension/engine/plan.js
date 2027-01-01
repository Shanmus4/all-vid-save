// Works out what to fetch for one save: a list of tracks (picture, sound), each a list of pieces.
// Pure: the only thing it does is ask `getText` for playlists and manifests.
import { parseMaster, parseMedia, pickVariant, pickAudio } from "./hls.js";
import { parseMpd, pickVideo, bestAudio } from "./dash.js";
import { EngineError } from "./fetcher.js";
import { extOf } from "../src/media.js";

export const AUDIO_MODES = ["mp3", "m4a"];

const DRM_TEXT = "This video is copy protected (DRM). All Vid Save cannot save it.";
const LIVE_TEXT = "This is a live stream. It can be saved after it ends.";
const EMPTY_TEXT = "No downloadable video was found at this address.";

/** Extension of the pieces, so ffmpeg is told what it is reading. */
function pieceExt(track) {
  if (track.init) return "mp4";
  const e = extOf(track.segments[0]?.url || "");
  return ["ts", "aac", "mp3", "mp4", "m4s", "m4a", "webm", "vtt"].includes(e) ? (e === "m4s" ? "mp4" : e) : "ts";
}

function hlsTrack(role, media) {
  if (media.drm) throw new EngineError("drm", DRM_TEXT);
  if (!(media.endList || media.vod)) throw new EngineError("live", LIVE_TEXT);
  if (!media.segments.length) throw new EngineError("unsupported", EMPTY_TEXT);
  const track = { role, init: media.map, segments: media.segments, duration: media.duration };
  track.ext = pieceExt(track);
  return track;
}

export async function planHls(spec, getText) {
  const text = await getText(spec.url);
  const master = parseMaster(text, spec.url);
  const audioOnlyMode = AUDIO_MODES.includes(spec.mode);
  if (!master) {
    const media = parseMedia(text, spec.url);
    return { tracks: [hlsTrack("main", media)], duration: media.duration };
  }
  // For sound only, the smallest stream carries the same sound: do not download the big picture for it.
  const variant = audioOnlyMode
    ? [...master.variants].sort((a, b) => (a.bandwidth || 0) - (b.bandwidth || 0))[0]
    : pickVariant(master.variants, spec.height);
  const audioRef = pickAudio(master, variant);
  const tracks = [];
  let duration = 0;
  if (!(audioOnlyMode && audioRef)) {
    const media = parseMedia(await getText(variant.url), variant.url);
    const t = hlsTrack("main", media);
    tracks.push(t); duration = media.duration;
  }
  if (audioRef) {
    const media = parseMedia(await getText(audioRef.url), audioRef.url);
    tracks.push(hlsTrack("audio", media)); duration = duration || media.duration;
  }
  return { tracks, duration };
}

function dashTrack(role, stream) {
  const ext = /webm/i.test(stream.mime) ? "webm" : "mp4";
  if (stream.single) return { role, whole: true, segments: [{ url: stream.single }], ext };
  if (!stream.urls.length) throw new EngineError("unsupported", EMPTY_TEXT);
  return { role, init: stream.init ? { url: stream.init, range: null } : null, segments: stream.urls.map((url) => ({ url })), ext };
}

export async function planDash(spec, getText) {
  const mpd = parseMpd(await getText(spec.url), spec.url);
  if (!mpd) throw new EngineError("unsupported", EMPTY_TEXT);
  if (mpd.drm) throw new EngineError("drm", DRM_TEXT);
  if (mpd.live) throw new EngineError("live", LIVE_TEXT);
  const audioOnlyMode = AUDIO_MODES.includes(spec.mode);
  const video = audioOnlyMode ? null : pickVideo(mpd.video, spec.height);
  const audio = bestAudio(mpd);
  const tracks = [];
  if (video) tracks.push(dashTrack("main", video));
  if (audio) tracks.push(dashTrack(video ? "audio" : "main", audio));
  if (!tracks.length) throw new EngineError("unsupported", EMPTY_TEXT);
  return { tracks, duration: mpd.duration };
}

/** The extension a plain file is saved with when it is kept as it is. */
export const fileExt = (spec) => spec.ext || extOf(spec.url) || "mp4";

export function planFile(spec) {
  return { tracks: [{ role: "main", whole: true, segments: [{ url: spec.url }], ext: fileExt(spec) }], duration: spec.duration || null };
}

export async function makePlan(spec, getText) {
  if (spec.kind === "hls") return planHls(spec, getText);
  if (spec.kind === "dash") return planDash(spec, getText);
  return planFile(spec);
}
