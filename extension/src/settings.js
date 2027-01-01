// Settings live in chrome.storage.local, inside the extension. Everything is checked on the way in.
export const DEFAULTS = Object.freeze({
  folder: "AllVidSave",   // inside Downloads
  bySite: true,           // put each site in its own sub folder
  askWhere: false,        // show Chrome's save window for each video, so it can go to any folder (built in saver only)
  quality: 1080,          // 1080 | 720 | 480 | 360 | 0 (0 = highest available)
  format: "auto",         // auto (the format the website serves) | video (mp4) | mkv | mp3 | m4a
  badge: true,            // number on the toolbar icon
  v: 2,                   // settings version. 2: the default format became "auto"
  ytCookies: false,       // let yt-dlp use Chrome's YouTube sign-in, for YouTube addresses only (off unless the owner opts in)
});
const QUALITIES = [0, 2160, 1440, 1080, 720, 480, 360];
const FORMATS = ["auto", "video", "mkv", "mp3", "m4a"];

export function cleanSettings(raw) {
  const s = { ...DEFAULTS };
  if (!raw || typeof raw !== "object") return s;
  if (typeof raw.folder === "string") {
    const f = raw.folder.replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().replace(/^[. ]+/, "").slice(0, 60);
    if (f) s.folder = f;
  }
  if (typeof raw.bySite === "boolean") s.bySite = raw.bySite;
  if (typeof raw.askWhere === "boolean") s.askWhere = raw.askWhere;
  if (QUALITIES.includes(raw.quality)) s.quality = raw.quality;
  if (FORMATS.includes(raw.format)) s.format = raw.format;
  if (raw.v !== 2 && raw.format === "video") s.format = "auto"; // saved before "auto" existed: "video" was only the old default
  if (typeof raw.badge === "boolean") s.badge = raw.badge;
  if (typeof raw.ytCookies === "boolean") s.ytCookies = raw.ytCookies;
  return s;
}

/** Highest listed height that is not above the wanted one. Falls back to the lowest if all are higher. */
export function pickHeight(heights, want) {
  const hs = (heights || []).map((h) => h.h).filter(Number.isFinite).sort((a, b) => b - a);
  if (!hs.length) return null;
  if (!want) return hs[0];
  return hs.find((h) => h <= want) ?? hs[hs.length - 1];
}

export async function loadSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return cleanSettings(settings);
}

export async function saveSettings(raw) {
  const s = cleanSettings(raw);
  await chrome.storage.local.set({ settings: s });
  return s;
}
