// Download manager: owns the list of jobs, talks to the helper, keeps the list in storage.
import { startJob, cancelJob, pauseJob, resumeJob, itemJob, onHelperMessage, openPath } from "./helper.js";
import { newJob, itemsFrom, findDuplicate, applyMessage, trim, markInterrupted, FINISHED } from "./jobs-model.js";
import { loadSettings, pickHeight } from "./settings.js";
import { isHttp, kindOf } from "./media.js";
import { EDITION } from "./edition.js";
import { startLocal, pauseLocal, resumeLocal, cancelLocal, onEngineMessage } from "./engine-host.js";
import { canSaveLocally, fileExtOf } from "../engine/probe.js";

const VIDEO_MODES = ["video", "mkv"];
const MODES = [...VIDEO_MODES, "mp3", "m4a"];

let jobs = [];
let flushTimer = null;
const ready = chrome.storage.local.get("jobs").then((o) => {
  jobs = Array.isArray(o.jobs) ? o.jobs : [];
  // If this worker was restarted the helper is gone too, so nothing unfinished is really running.
  if (markInterrupted(jobs)) flush();
});

export const whenReady = () => ready;

function flush() {
  clearTimeout(flushTimer);
  flushTimer = null;
  jobs = trim(jobs);
  return chrome.storage.local.set({ jobs }).catch((e) => console.error("save jobs failed", e));
}

function scheduleFlush() {
  if (!flushTimer) flushTimer = setTimeout(flush, 400);
}

// Messages from both savers (the helper program and the built in one) update the same job list.
// Errors after which the helper program (if it is installed) may still manage: the built in converter is smaller than yt-dlp and ffmpeg.
const HELPER_MAY_HELP = new Set(["toobig", "ffmpeg", "unsupported", "failed"]);

function onMessage(msg) {
  if (msg.type === "disconnected") {
    let changed = false;
    for (const id of msg.lost || []) {
      const j = jobs.find((x) => x.id === id);
      if (j && applyMessage(j, { type: "error", code: msg.code, message: msg.message })) changed = true;
    }
    if (changed) flush();
    return;
  }
  const j = jobs.find((x) => x.id === msg.id);
  if (j?.local && msg.type === "error" && HELPER_MAY_HELP.has(msg.code) && !j.triedHelper) {
    // Try once with the helper. If it is not installed, the first (plainer) error is the one the person sees.
    j.triedHelper = true; j.local = false; j.firstError = { code: msg.code, message: msg.message };
    j.state = "queued"; j.done = 0; j.total = null; j.base = 0; j.cur = 0; j.curTotal = null;
    loadSettings().then((s) => launch(j, s)).then(flush);
    return;
  }
  if (j?.firstError && msg.type === "error" && msg.code === "no_helper") Object.assign(msg, j.firstError);
  if (!j || !applyMessage(j, msg)) return;
  if (FINISHED.has(j.state)) flush(); else scheduleFlush();
}
onHelperMessage(onMessage);
onEngineMessage(onMessage);


function siteOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function launch(job, settings) {
  if (job.local) return startLocal(job, settings);
  try {
    startJob(job.id, {
      url: job.url, referer: job.referer || undefined, mode: job.mode, height: job.height ?? undefined, playlist: job.playlist || undefined,
      title: job.title, bySite: settings.bySite, site: job.site, playlistFolder: settings.playlistFolder,
      items: job.items?.map(({ i, t, u }) => ({ i, t, u })),
      cookies: (!EDITION.store && settings.ytCookies) || undefined, nativeMkv: job.nativeMkv || undefined,
    });
  } catch (e) {
    const first = job.firstError; // the built in saver failed first and the helper is not there: say what went wrong in the first place
    applyMessage(job, { type: "error", code: first?.code || e.code || "no_helper", message: first?.message || e.message });
  }
}

/** item: {url, referer, title, pageUrl, poster}. Returns the job (new or the one already running). */
export async function download({ item, mode, height, info, playlist, items }) {
  await ready;
  if (!item || !isHttp(item.url)) throw Object.assign(new Error("Not a web address."), { code: "bad_request" });
  if (!MODES.includes(mode)) mode = "video";
  playlist = playlist === true;
  const settings = await loadSettings();
  const h = VIDEO_MODES.includes(mode) ? (height ?? pickHeight(info?.heights, settings.quality) ?? (settings.quality || null)) : null;
  const dup = findDuplicate(jobs, { url: item.url, mode, height: h });
  if (dup) return { job: dup, duplicate: true };
  const id = "j" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const job = newJob({ id, title: String(item.title || "video").slice(0, 200), site: item.site || siteOf(item.pageUrl || item.url), mode,
    height: h, url: item.url, referer: isHttp(item.referer) ? item.referer : null, thumb: isHttp(item.poster) ? item.poster : null, playlist, items: playlist ? (items || info?.items) : null });
  const q = info?.heights?.find((x) => x.h === h) || info?.heights?.[0];
  job.expected = (VIDEO_MODES.includes(mode) ? q?.sizes?.[mode] ?? q?.size : info?.audio_sizes?.[mode]) || null; // for the card while nothing has downloaded yet
  job.expectedDl = (!playlist && VIDEO_MODES.includes(mode) ? q?.dl?.[mode] : null) || null; // what is downloaded, before any conversion
  job.expectedDlEst = !!q?.dlEst?.[mode];
  job.kind = kindOf(info, h, mode); // original | remux | recode: what the saved file is next to what the site serves
  job.convert = job.kind === "recode";
  job.nativeMkv = mode === "mkv" && job.kind === "original"; // the site has its own MKV: that file is saved as it is
  if (job.convert && job.expectedDl) job.expected = job.expectedDl; // while it downloads the card counts what is really coming down
  // Plain files, HLS and DASH are saved by the extension itself. Page addresses, playlists and other stream types need the helper.
  if (canSaveLocally(item.kind) && !playlist) Object.assign(job, { local: true, src: item.kind, mime: item.mime || "", ext: fileExtOf(item.url, item.mime), duration: item.duration || info?.duration || null });
  jobs.unshift(job);
  launch(job, settings);
  await flush();
  return { job, duplicate: false };
}

export async function list() {
  await ready;
  return jobs;
}

export async function cancel(id) {
  await ready;
  const j = jobs.find((x) => x.id === id);
  if (!j || FINISHED.has(j.state)) return;
  if (j.local) cancelLocal(id); else cancelJob(id);
  // If the helper never answers (it died), do not leave the card spinning.
  setTimeout(() => { if (!FINISHED.has(j.state)) { applyMessage(j, { type: "cancelled" }); flush(); } }, 6000);
}

export async function pause(id) {
  await ready;
  const j = jobs.find((x) => x.id === id);
  if (!j || !["running", "converting", "queued"].includes(j.state)) return;
  if (j.local) pauseLocal(id); else pauseJob(id);
}

export async function resume(id) {
  await ready;
  const j = jobs.find((x) => x.id === id);
  if (!j || j.state !== "paused") return;
  if (j.local) resumeLocal(id); else resumeJob(id);
}

/** One video of a playlist: skip it, or put a skipped or failed one back in line. */
export async function itemAction(id, index, action) {
  await ready;
  const j = jobs.find((x) => x.id === id);
  if (!j || FINISHED.has(j.state) || !j.items || !["skip", "retry"].includes(action)) return;
  itemJob(id, index, action);
}

export async function retry(id) {
  await ready;
  const old = jobs.find((x) => x.id === id);
  if (!old || !FINISHED.has(old.state) || old.state === "done") return null;
  jobs = jobs.filter((x) => x !== old);
  return download({ item: { url: old.url, referer: old.referer, title: old.title, pageUrl: old.referer || old.url, site: old.site, poster: old.thumb, kind: old.src, mime: old.mime },
    mode: old.mode, height: old.height, playlist: old.playlist, items: old.items?.map(({ i, t, u, d }) => ({ i, t, u, d })) });
}

export async function remove(id) {
  await ready;
  const j = jobs.find((x) => x.id === id);
  if (!j || !FINISHED.has(j.state)) return;
  jobs = jobs.filter((x) => x !== j);
  await flush();
}

export async function clearFinished() {
  await ready;
  jobs = jobs.filter((j) => !FINISHED.has(j.state));
  await flush();
}

export async function openJob(id, reveal) {
  await ready;
  const j = jobs.find((x) => x.id === id);
  if (!j || j.state !== "done" || !j.path) throw Object.assign(new Error("No file for this download."), { code: "gone" });
  if (j.rel) { // saved into the folder the person picked: Chrome cannot open it by itself, so a small player tab reads it back
    if (reveal) throw Object.assign(new Error("Open the folder you chose in Finder or Explorer."), { code: "gone" });
    await chrome.tabs.create({ url: chrome.runtime.getURL("folder/play.html?job=" + encodeURIComponent(j.id)) });
    return { type: "ok" };
  }
  if (j.local) { // saved by Chrome's own downloader: Chrome opens or shows it
    if (!Number.isInteger(j.dlId)) throw Object.assign(new Error("No file for this download."), { code: "gone" });
    const [d] = await chrome.downloads.search({ id: j.dlId });
    if (!d || !d.exists) throw Object.assign(new Error("That file is not in your Downloads folder any more."), { code: "gone" });
    if (reveal) chrome.downloads.show(j.dlId); else chrome.downloads.open(j.dlId);
    return { type: "ok" };
  }
  return openPath(j.path, reveal);
}
