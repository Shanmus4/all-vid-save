// The background side of the built in saver: starts the offscreen page that runs a save, lets it save files
// with Chrome's own downloader, and gives the popup quick lookups for videos it can read by itself.
import { loadSettings } from "./settings.js";
import { savePath } from "./names.js";
import { createReferer } from "../engine/referer.js";
import { getText } from "../engine/fetcher.js";
import { probeLocal, fileExtOf } from "../engine/probe.js";

const PAGE = "offscreen/offscreen.html";
const CLOSE_AFTER_MS = 20000;
const listeners = new Set();
const meta = new Map();     // job id -> {title, site, referer, rule: Promise<{add, release}>|null}
const referer = createReferer();
let creating = null;
let closeTimer = null;

export const onEngineMessage = (fn) => listeners.add(fn);
const emit = (msg) => { for (const fn of listeners) { try { fn(msg); } catch (e) { console.error("listener failed", e); } } };

async function ensurePage() {
  clearTimeout(closeTimer);
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen.createDocument({ url: PAGE, reasons: ["BLOBS", "WORKERS"],
    justification: "Joins and converts video pieces with ffmpeg and holds the finished file until Chrome has saved it." })
    .catch((e) => { if (!/single offscreen/i.test(String(e))) throw e; })
    .finally(() => { creating = null; });
  await creating;
}

const toPage = (msg) => chrome.runtime.sendMessage({ target: "offscreen", ...msg }).catch(() => undefined);

export async function startLocal(job, settings) {
  meta.set(job.id, { title: job.title, site: job.site, referer: job.referer || null, rule: null });
  try {
    await ensurePage();
    await toPage({ type: "start", id: job.id, spec: {
      url: job.url, referer: job.referer || null, kind: job.src, mode: job.mode, height: job.height ?? null,
      ext: job.ext || "", size: job.expected || null, duration: job.duration || null, bySite: settings.bySite, title: job.title, site: job.site, askWhere: settings.askWhere } });
  } catch (e) {
    dropMeta(job.id);
    emit({ id: job.id, type: "error", code: "failed", message: "The built in saver could not start. Reload the extension and try again." });
  }
}
/** Ask the saver page to open the picked folder and keep it open (so Chrome keeps the permission while a save runs). */
export async function holdFolder() {
  await ensurePage();
  return (await toPage({ type: "hold" })) || { access: "none" };
}
export const pauseLocal = (id) => toPage({ type: "pause", id });
export const resumeLocal = (id) => toPage({ type: "resume", id });
export const cancelLocal = (id) => toPage({ type: "cancel", id });

function dropMeta(id) {
  const m = meta.get(id);
  meta.delete(id);
  m?.rule?.then((r) => r.release());
}

/** Wait until Chrome says the file is saved or the save failed. */
function finished(dlId) {
  return new Promise((resolve) => {
    const done = (d) => { chrome.downloads.onChanged.removeListener(on); resolve(d); };
    const on = (delta) => {
      if (delta.id !== dlId || !delta.state) return;
      if (delta.state.current === "complete" || delta.state.current === "interrupted") chrome.downloads.search({ id: dlId }).then(([d]) => done(d));
    };
    chrome.downloads.onChanged.addListener(on);
    chrome.downloads.search({ id: dlId }).then(([d]) => { if (d && (d.state === "complete" || d.state === "interrupted")) done(d); });
  });
}

async function saveFile({ id, url, ext, size }) {
  const m = meta.get(id);
  if (!m) return { ok: false, code: "failed", message: "This save was already stopped." };
  const settings = await loadSettings();
  const filename = savePath({ site: m.site, bySite: settings.bySite, title: m.title, ext });
  let dlId;
  try {
    dlId = await chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: settings.askWhere });
  } catch (e) {
    if (/cancel/i.test(e.message || "")) return { ok: false, code: "declined", message: "You closed the save window, so nothing was saved." };
    return { ok: false, code: "failed", message: "Chrome would not save the file: " + (e.message || "unknown reason") };
  }
  const d = await finished(dlId);
  if (!d || d.state !== "complete") {
    if (d?.error === "USER_CANCELED") return { ok: false, code: "declined", message: "You closed the save window, so nothing was saved." };
    const full = /DISK_FULL|NO_SPACE/i.test(d?.error || "");
    return { ok: false, code: full ? "disk" : "failed", message: full ? "Your disk is full." : "Chrome could not save the file." };
  }
  return { ok: true, data: { path: d.filename, name: d.filename.split(/[\\/]/).slice(-1)[0], size: d.fileSize > 0 ? d.fileSize : size, dlId } };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== "engine" || sender.id !== chrome.runtime.id) return false;
  if (msg.type === "msg") {
    emit(msg.msg);
    if (["done", "error", "cancelled"].includes(msg.msg.type)) dropMeta(msg.msg.id);
  } else if (msg.type === "save") {
    saveFile(msg).then(sendResponse);
    return true;
  } else if (msg.type === "hosts") {
    const m = meta.get(msg.id);
    if (m?.referer) {
      // one rule per job: it names the video's own hosts and is removed when the job ends
      m.rule = m.rule ? m.rule.then(async (r) => { await r.add(msg.urls); return r; }) : referer.use(msg.urls, m.referer);
    }
  } else if (msg.type === "idle" && msg.busy === 0) {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => chrome.offscreen.closeDocument().catch(() => {}), CLOSE_AFTER_MS);
  }
  return false;
});

/** Quick lookup for a video the extension can read by itself. Throws an error with a code, like the helper does. */
export async function lookupLocal({ url, referer: ref, kind, mime, size, duration }) {
  const rule = ref ? await referer.use([url], ref) : null;
  try {
    const getT = async (u) => { await rule?.add([u]); return getText(u, {}); };
    return await probeLocal({ url, kind, mime, size, duration }, getT);
  } finally {
    await rule?.release();
  }
}

export { fileExtOf };
