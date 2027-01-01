// File names, made safe for macOS and Windows. Same rules as helper/avs_helper/validate.py clean_name.
const BAD = /[\x00-\x1f\x7f/\\:*?"<>|]/g;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;
const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: false });

export function cleanName(text, fallback, maxBytes = 150) {
  let t = (typeof text === "string" ? text : "").normalize("NFC").replace(BAD, " ").replace(/\s+/g, " ").trim().replace(/^[. ]+/, "");
  if (WINDOWS_RESERVED.test(t)) t = "_" + t;
  const raw = enc.encode(t);
  if (raw.length > maxBytes) t = dec.decode(raw.slice(0, maxBytes)).replace(/\uFFFD+$/, "").trimEnd();
  return t.replace(/[. ]+$/, "") || fallback;
}

export const DEFAULT_FOLDER = "AllVidSave"; // inside Downloads, when no other folder was picked. Same name as helper/avs_helper/validate.py DEFAULT_FOLDER.

/** The path Chrome's downloads API wants, inside the Downloads folder: AllVidSave[/site]/Name.ext */
export function savePath({ site, bySite, title, ext }) {
  const parts = [DEFAULT_FOLDER];
  if (bySite && site) parts.push(cleanName(String(site).toLowerCase().replace(/[^a-z0-9.-]/g, ""), "other", 60));
  parts.push(cleanName(title, "video") + "." + ext);
  return parts.join("/");
}

/** Long text cut in the middle, so the start and the end both stay visible: "Backup Dri…Videos 2027". */
export function middleTruncate(text, max = 30) {
  const t = String(text ?? "");
  if (t.length <= max) return t;
  const keep = Math.max(max - 1, 2);
  const head = Math.ceil(keep / 2);
  return t.slice(0, head) + "…" + t.slice(t.length - (keep - head));
}
