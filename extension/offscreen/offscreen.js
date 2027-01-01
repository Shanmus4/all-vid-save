// The page where saves run: it can hold big files (Blob), start ffmpeg (Worker) and outlive the popup.
// The background worker starts, pauses and cancels jobs by message, and does what this page cannot (Chrome's downloads, header rules).
import { runJob } from "../engine/job.js";
import { makeGate, EngineError, messageFor } from "../engine/fetcher.js";
import { convert } from "../engine/ffmpeg.js";
import { loadFolder, folderAccess, writeIntoFolder } from "../src/folder.js";

const jobs = new Map(); // id -> {ctl: AbortController, gate}
const toWorker = (msg) => chrome.runtime.sendMessage({ target: "engine", ...msg }).catch(() => undefined);

const MIME = { mp4: "video/mp4", mkv: "video/x-matroska", webm: "video/webm", mov: "video/quicktime", mp3: "audio/mpeg", m4a: "audio/x-m4a",
  aac: "audio/aac", ogg: "audio/ogg", weba: "audio/webm", wav: "audio/wav", ogv: "video/ogg" };

let held = null; // the picked folder, kept open while this page lives so Chrome keeps the permission

/** The picked folder when saves may go into it right now: {root} or {lost: true} when one was picked but cannot be written. */
async function pickedFolder() {
  held ??= await loadFolder();
  if (!held) return null;
  return (await folderAccess(held)) === "granted" ? { root: held } : { lost: true };
}

async function save(id, { blob, ext }, spec) {
  const folder = spec.askWhere ? null : await pickedFolder();
  if (folder?.root) {
    const w = await writeIntoFolder(folder.root, { site: spec.site, bySite: spec.bySite, title: spec.title, ext, blob });
    return { path: w.path, name: w.name, size: w.size, rel: w.rel };
  }
  const data = await saveInDownloads(id, { blob, ext });
  if (folder?.lost) data.note = "Saved in Downloads: access to your chosen folder ended. Press Choose folder in Settings.";
  return data;
}

async function saveInDownloads(id, { blob, ext }) {
  // Chrome names a saved blob by its type, so the blob must carry the right one or the file would be saved as .txt
  const url = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: MIME[ext] || "application/octet-stream" }));
  try {
    const res = await toWorker({ type: "save", id, url, ext, size: blob.size });
    if (!res?.ok) throw new EngineError(res?.code || "failed", res?.message || "Could not save the file.");
    return res.data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function start(id, spec) {
  const ctl = new AbortController();
  const gate = makeGate();
  jobs.set(id, { ctl, gate });
  const emit = (msg) => toWorker({ type: "msg", msg: { ...msg, id } });
  try {
    const deps = {
      fetch: (...a) => fetch(...a),
      onHosts: (urls) => toWorker({ type: "hosts", id, urls }),
      convert: (args) => convert({ ...args, onProgress: (p) => emit({ type: "progress", phase: "convert", ratio: p }) }),
      save: (out) => save(id, out, spec),
    };
    const done = await runJob(spec, deps, { signal: ctl.signal, gate, emit });
    emit({ type: "done", path: done.path, name: done.name, size: done.size, dlId: done.dlId, rel: done.rel, note: done.note });
  } catch (e) {
    if (ctl.signal.aborted) emit({ type: "cancelled" });
    else emit({ type: "error", code: e.code || "failed", message: e.code ? e.message : messageFor("failed") });
  } finally {
    jobs.delete(id);
    toWorker({ type: "idle", busy: jobs.size });
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== "offscreen" || sender.id !== chrome.runtime.id) return false;
  if (msg.type === "hold") {
    pickedFolder().then((f) => sendResponse({ access: f?.root ? "granted" : f?.lost ? "lost" : "none" }), () => sendResponse({ access: "none" }));
    return true;
  }
  const job = jobs.get(msg.id);
  if (msg.type === "start") start(msg.id, msg.spec);
  else if (msg.type === "pause" && job) { job.gate.set(true); toWorker({ type: "msg", msg: { type: "paused", id: msg.id } }); }
  else if (msg.type === "resume" && job) { job.gate.set(false); toWorker({ type: "msg", msg: { type: "resumed", id: msg.id } }); }
  else if (msg.type === "cancel" && job) { job.gate.set(false); job.ctl.abort(new DOMException("cancelled", "AbortError")); }
  return false;
});
// A sleeping background worker would forget that these jobs are running. A message every 20 seconds keeps it awake while any job lives.
setInterval(() => { if (jobs.size) toWorker({ type: "ping" }); }, 20000);
toWorker({ type: "ready" });
