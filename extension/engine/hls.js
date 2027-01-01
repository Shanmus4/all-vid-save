// HLS (.m3u8) reading. Pure text in, plain objects out.

export function absolute(ref, base) {
  try { return new URL(ref, base).toString(); } catch { return null; }
}

function attrs(line) {
  const out = {};
  for (const m of line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) out[m[1]] = m[2].replace(/^"|"$/g, "");
  return out;
}

const lines = (text) => String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** A master playlist lists the qualities. Returns {variants, audios} or null when the text is a media playlist. */
export function parseMaster(text, base) {
  const ls = lines(text);
  if (!ls[0]?.startsWith("#EXTM3U") || !ls.some((l) => l.startsWith("#EXT-X-STREAM-INF"))) return null;
  const variants = [], audios = [];
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (l.startsWith("#EXT-X-STREAM-INF:")) {
      const a = attrs(l.slice(l.indexOf(":") + 1));
      const uri = ls.slice(i + 1).find((x) => !x.startsWith("#"));
      const url = uri && absolute(uri, base);
      if (!url) continue;
      const res = /^(\d+)x(\d+)$/.exec(a.RESOLUTION || "");
      variants.push({ url, bandwidth: Number(a["AVERAGE-BANDWIDTH"] || a.BANDWIDTH) || null, width: res ? Number(res[1]) : null,
        height: res ? Number(res[2]) : null, codecs: a.CODECS || "", audio: a.AUDIO || null });
    } else if (l.startsWith("#EXT-X-MEDIA:")) {
      const a = attrs(l.slice(l.indexOf(":") + 1));
      if (a.TYPE === "AUDIO") audios.push({ group: a["GROUP-ID"] || "", url: a.URI ? absolute(a.URI, base) : null, def: a.DEFAULT === "YES", name: a.NAME || "" });
    }
  }
  return variants.length ? { variants, audios } : null;
}

const CLEAR_KEY_FORMATS = new Set(["", "identity"]);

/** A media playlist lists the pieces. Each segment says which key (if any) decrypts it. */
export function parseMedia(text, base) {
  const ls = lines(text);
  const out = { segments: [], map: null, endList: false, vod: false, drm: false, duration: 0, sequence: 0, unsupported: null };
  let dur = 0, range = null, key = null, lastEnd = 0, seq = 0;
  for (const l of ls) {
    if (l.startsWith("#EXT-X-MEDIA-SEQUENCE:")) { out.sequence = Number(l.split(":")[1]) || 0; seq = out.sequence; }
    else if (l.startsWith("#EXT-X-ENDLIST")) out.endList = true;
    else if (l.startsWith("#EXT-X-PLAYLIST-TYPE:VOD")) out.vod = true;
    else if (l.startsWith("#EXTINF:")) dur = Number(l.slice(8).split(",")[0]) || 0;
    else if (l.startsWith("#EXT-X-BYTERANGE:")) {
      const [len, off] = l.slice(17).split("@");
      const start = off !== undefined ? Number(off) : lastEnd;
      range = { start, end: start + Number(len) - 1 };
      lastEnd = range.end + 1;
    } else if (l.startsWith("#EXT-X-MAP:")) {
      const a = attrs(l.slice(11));
      const url = a.URI && absolute(a.URI, base);
      if (url) {
        const r = /^(\d+)(?:@(\d+))?$/.exec(a.BYTERANGE || "");
        out.map = { url, range: r ? { start: Number(r[2] || 0), end: Number(r[2] || 0) + Number(r[1]) - 1 } : null };
      }
    } else if (l.startsWith("#EXT-X-KEY:")) {
      const a = attrs(l.slice(11));
      if (a.METHOD === "NONE") key = null;
      else if (a.METHOD === "AES-128" && CLEAR_KEY_FORMATS.has(a.KEYFORMAT || "") && a.URI) key = { url: absolute(a.URI, base), iv: a.IV || null };
      else { out.drm = true; key = null; } // SAMPLE-AES, Widevine, FairPlay: locked video
    } else if (!l.startsWith("#")) {
      const url = absolute(l, base);
      if (url) {
        out.segments.push({ url, dur, range, key, seq });
        out.duration += dur;
      }
      dur = 0; range = null; seq++;
    }
  }
  if (!out.segments.length) out.unsupported = "empty";
  return out;
}

/** Best variant not taller than wanted (0 = tallest). Variants without a height sort by bandwidth. */
export function pickVariant(variants, height) {
  const sorted = [...variants].sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0));
  if (!height) return sorted[0] || null;
  return sorted.find((v) => (v.height || 0) <= height && v.height) || sorted[sorted.length - 1] || null;
}

/** The sound playlist that goes with a variant, or null when the sound is inside the variant. */
export function pickAudio(master, variant) {
  if (!variant?.audio) return null;
  const group = master.audios.filter((a) => a.group === variant.audio && a.url);
  return group.find((a) => a.def) || group[0] || null;
}

/** 16 byte IV: the playlist's own, or the segment number. */
export function ivFor(key, seq) {
  const out = new Uint8Array(16);
  if (key.iv) {
    const hex = key.iv.replace(/^0x/i, "").padStart(32, "0");
    for (let i = 0; i < 16; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  } else new DataView(out.buffer).setUint32(12, seq >>> 0);
  return out;
}
