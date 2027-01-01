// DASH (.mpd) reading. Works out, for each picture and sound stream, the list of addresses to fetch.
import { parseXml, kid, kids } from "./xml.js";
import { absolute } from "./hls.js";

/** "PT1H2M3.5S" -> seconds */
export function isoSeconds(text) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(text || "");
  if (!m) return null;
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0);
}

function fill(template, vars) {
  return template.replace(/\$(\w*)(?:%0(\d+)d)?\$/g, (all, name, width) => {
    if (name === "") return "$";
    if (!(name in vars)) return all;
    const v = String(vars[name]);
    return width ? v.padStart(Number(width), "0") : v;
  });
}

const firstOf = (...els) => els.find(Boolean) || null;

function segmentsOf(rep, set, period, periodSeconds, baseUrl) {
  const tpl = firstOf(kid(rep, "SegmentTemplate"), kid(set, "SegmentTemplate"), kid(period, "SegmentTemplate"));
  const vars = { RepresentationID: rep.attrs.id || "", Bandwidth: rep.attrs.bandwidth || "" };
  if (tpl) {
    const scale = Number(tpl.attrs.timescale || 1) || 1;
    const mediaT = tpl.attrs.media;
    if (!mediaT) return null;
    const start = Number(tpl.attrs.startNumber ?? 1);
    const initT = tpl.attrs.initialization;
    const init = initT ? absolute(fill(initT, vars), baseUrl) : null;
    const urls = [];
    const timeline = kid(tpl, "SegmentTimeline");
    if (timeline) {
      let t = 0, n = start;
      for (const s of kids(timeline, "S")) {
        if (s.attrs.t !== undefined) t = Number(s.attrs.t);
        const d = Number(s.attrs.d), r = Number(s.attrs.r || 0);
        if (!(d > 0)) return null;
        const count = r < 0 ? Math.ceil((periodSeconds * scale - t) / d) : r + 1; // r=-1: repeat to the end of the period
        for (let i = 0; i < count; i++) { urls.push(absolute(fill(mediaT, { ...vars, Number: n++, Time: t }), baseUrl)); t += d; }
      }
    } else {
      const d = Number(tpl.attrs.duration);
      if (!(d > 0) || !periodSeconds) return null;
      const count = Math.ceil(periodSeconds / (d / scale));
      for (let i = 0; i < count; i++) urls.push(absolute(fill(mediaT, { ...vars, Number: start + i, Time: i * d }), baseUrl));
    }
    return { init, urls };
  }
  const list = firstOf(kid(rep, "SegmentList"), kid(set, "SegmentList"), kid(period, "SegmentList"));
  if (list) {
    const init = kid(list, "Initialization")?.attrs.sourceURL;
    return { init: init ? absolute(init, baseUrl) : null, urls: kids(list, "SegmentURL").map((s) => absolute(s.attrs.media || "", baseUrl)) };
  }
  return { init: null, urls: [], single: baseUrl }; // one whole file (on demand profile)
}

const isVideo = (mime, codecs) => /^video/.test(mime) || /(avc|hvc|hev|vp0?9|av01)/i.test(codecs);
const isAudio = (mime, codecs) => /^audio/.test(mime) || (!isVideo(mime, codecs) && /(mp4a|opus|ac-3|ec-3|vorbis|flac)/i.test(codecs));

/** Returns {live, drm, duration, video:[...], audio:[...]}. Each stream: {id, height, bandwidth, codecs, init, urls, single}. */
export function parseMpd(text, mpdUrl) {
  const root = parseXml(text);
  if (!root || root.name !== "MPD") return null;
  const total = isoSeconds(root.attrs.mediaPresentationDuration);
  const out = { live: root.attrs.type === "dynamic", drm: false, duration: total, video: [], audio: [] };
  const periods = kids(root, "Period");
  // Ads often sit in extra periods: use the longest one as the video itself.
  const lengths = periods.map((p) => isoSeconds(p.attrs.duration) ?? (periods.length === 1 ? total : null) ?? 0);
  const at = lengths.length ? lengths.indexOf(Math.max(...lengths)) : -1;
  const period = periods[at];
  if (!period) return out;
  const seconds = lengths[at];
  if (periods.length > 1) out.duration = seconds || out.duration;
  const rootBase = absolute(kid(root, "BaseURL")?.text.trim() || "", mpdUrl) || mpdUrl;
  const periodBase = absolute(kid(period, "BaseURL")?.text.trim() || "", rootBase) || rootBase;
  for (const set of kids(period, "AdaptationSet")) {
    if (kid(set, "ContentProtection") || kids(set, "Representation").some((r) => kid(r, "ContentProtection"))) out.drm = true;
    const setBase = absolute(kid(set, "BaseURL")?.text.trim() || "", periodBase) || periodBase;
    for (const rep of kids(set, "Representation")) {
      const mime = rep.attrs.mimeType || set.attrs.mimeType || set.attrs.contentType || "";
      const codecs = rep.attrs.codecs || set.attrs.codecs || "";
      const repBase = absolute(kid(rep, "BaseURL")?.text.trim() || "", setBase) || setBase;
      const segs = segmentsOf(rep, set, period, seconds, repBase);
      if (!segs) continue;
      const stream = { id: rep.attrs.id || "", bandwidth: Number(rep.attrs.bandwidth) || null, codecs, mime,
        height: Number(rep.attrs.height || set.attrs.height) || null, width: Number(rep.attrs.width || set.attrs.width) || null, ...segs };
      if (isVideo(mime, codecs)) out.video.push(stream);
      else if (isAudio(mime, codecs)) out.audio.push(stream);
    }
  }
  return out;
}

export const bestAudio = (mpd) => [...mpd.audio].sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0] || null;
export function pickVideo(streams, height) {
  const sorted = [...streams].sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0));
  if (!height) return sorted[0] || null;
  return sorted.find((v) => v.height && v.height <= height) || sorted[sorted.length - 1] || null;
}
