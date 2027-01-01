// Download jobs: a plain list of records and the rules for updating them. No Chrome APIs, so it is testable.
export const MAX_JOBS = 40;
export const FINISHED = new Set(["done", "error", "cancelled"]);
export const ACTIVE = new Set(["queued", "running", "converting", "paused"]);

/** Playlist videos as the job tracks them: [{i, t, u, d, state, size, message}]. i is the place in the playlist. */
export function itemsFrom(list) {
  if (!Array.isArray(list)) return null;
  const out = list.filter((x) => x && Number.isInteger(x.i) && typeof x.u === "string")
    .map((x) => ({ i: x.i, t: String(x.t || "").slice(0, 120), u: x.u, d: Number.isFinite(x.d) ? x.d : null, state: "queued", size: null, message: null }));
  return out.length ? out : null;
}

export function newJob({ id, title, site, mode, height, url, referer, thumb, playlist = false, items = null, now = Date.now() }) {
  return { id, title, site, mode, height: height ?? null, url, referer: referer || null, thumb: thumb || null,
    playlist: !!playlist, items: playlist ? itemsFrom(items) : null, expected: null, expectedDl: null, expectedDlEst: true, convert: false, nativeMkv: false, kind: null, totalEst: false, base: 0, cur: 0, curTotal: null, index: null, count: items?.length || null, item: null, finished: [],
    state: "queued", done: 0, total: null, speed: null, eta: null, path: null, name: null, size: null,
    error: null, createdAt: now };
}

/** Is the same thing already queued or running? Stops double clicks and double downloads. */
export function findDuplicate(jobs, { url, mode, height }) {
  return jobs.find((j) => !FINISHED.has(j.state) && j.url === url && j.mode === mode && (j.height ?? null) === (height ?? null));
}

/** Apply one helper message to a job. Returns true when something changed. */
export function applyMessage(job, msg) {
  if (!job || FINISHED.has(job.state)) return false; // a late progress line must not revive a finished job
  switch (msg.type) {
    case "queued":
      job.state = "queued";
      return true;
    case "paused":
      job.state = "paused"; job.speed = null; job.eta = null;
      return true;
    case "resumed":
      job.state = "running"; job.fresh = true; // the next number may start lower: that is the same file picking up, not a new one
      return true;
    case "item": {
      const it = job.items?.find((x) => x.i === msg.index);
      if (!it) return false;
      it.state = String(msg.state);
      if (msg.state === "done" && Number.isFinite(msg.size)) it.size = msg.size;
      it.message = msg.state === "error" ? String(msg.message || "Could not save this one.").slice(0, 160) : null;
      if (msg.state === "running") { job.index = it.i; job.item = it.t; job.done = 0; job.total = null; job.base = 0; job.cur = 0; job.curTotal = null; job.totalEst = false; }
      if (msg.state === "queued") { it.size = null; }
      return true;
    }
    case "progress":
      if (job.state === "paused") return false; // a late line must not undo a pause
      if (msg.phase === "convert") {
        job.state = "converting";
        job.eta = null; job.speed = null;
      } else {
        job.state = "running";
        if (job.playlist && Number.isFinite(msg.index) && Number.isFinite(msg.count)) {
          if (!job.items && msg.index !== job.index) { // a new item starts: the one before it is finished, and this one gets its own bar
            if (job.index && job.item) rememberFinished(job, job.index, job.item);
            job.done = 0; job.total = null; job.base = 0; job.cur = 0; job.curTotal = null;
          }
          job.index = msg.index; job.count = msg.count;
          if (msg.item) job.item = String(msg.item).slice(0, 120);
        }
        trackSize(job, msg);
        job.speed = Number.isFinite(msg.speed) ? msg.speed : null;
        job.eta = Number.isFinite(msg.eta) ? msg.eta : null;
      }
      return true;
    case "done":
      Object.assign(job, { state: "done", path: String(msg.path || ""), name: String(msg.name || ""), size: Number(msg.size) || null,
        dlId: Number.isInteger(msg.dlId) ? msg.dlId : null,
        rel: Array.isArray(msg.rel) ? msg.rel.map(String) : null, note: msg.note ? String(msg.note).slice(0, 160) : null,
        eta: null, speed: null });
      if (job.total) job.done = job.total;
      if (job.playlist && Number.isFinite(msg.count)) job.count = msg.count;
      if (job.playlist && !job.items && job.index && job.item) rememberFinished(job, job.index, job.item);
      if (job.items) job.count = job.items.filter((x) => x.state === "done").length;
      return true;
    case "error":
      job.state = "error";
      job.error = { code: String(msg.code || "failed"), message: String(msg.message || "The download failed.") };
      return true;
    case "cancelled":
      job.state = "cancelled";
      return true;
    default:
      return false;
  }
}

/** The numbers under the bar must not jump. A video is often two downloads (picture, then sound), and a site's
 *  total is often only a guess that changes every second. So: count the streams together, keep the first guess of
 *  a stream until it proves too small, and prefer the whole size the card showed before saving. */
function trackSize(job, msg) {
  const cur = Number.isFinite(msg.done) ? msg.done : job.cur || 0;
  if (job.fresh) job.fresh = false;
  else if (cur < (job.cur || 0) * 0.5) job.base = (job.base || 0) + (job.curTotal || job.cur || 0); // a new stream started
  job.cur = cur;
  job.done = Math.max(job.done || 0, (job.base || 0) + cur);
  if (Number.isFinite(msg.total) && msg.total > 0) {
    const keep = msg.est && job.curTotal && job.curTotal >= cur;
    if (!keep) job.curTotal = msg.total;
  }
  if (job.expectedDl && !job.playlist) { job.total = Math.max(job.expectedDl, job.done); job.totalEst = job.expectedDlEst !== false; }
  else if (job.curTotal) { job.total = Math.max((job.base || 0) + job.curTotal, job.done); job.totalEst = !!msg.est || job.totalEst; }
}

export const MAX_FINISHED_NAMES = 200;
function rememberFinished(job, index, title) {
  job.finished ??= []; // jobs saved by an older version have no list yet
  if (job.finished.some((f) => f.i === index)) return;
  job.finished.push({ i: index, t: String(title).slice(0, 80) });
  if (job.finished.length > MAX_FINISHED_NAMES) job.finished.shift();
}

/** Playlist overall progress 0..1: videos already finished plus the share of the one running. Null when not a playlist. */
export function overall(job) {
  if (!job.playlist || !job.count) return null;
  if (job.state === "done") return 1;
  const own = fraction(job) ?? 0;
  if (job.items) { // skipped videos are not part of the work any more
    const all = job.items.filter((x) => x.state !== "skipped");
    if (!all.length) return 0;
    const finished = all.filter((x) => x.state === "done" || x.state === "error").length;
    return Math.min(1, (finished + (all.some((x) => x.state === "running") ? own : 0)) / all.length);
  }
  return Math.min(1, Math.max(0, ((job.index || 1) - 1 + own) / job.count));
}

/** Bytes of a playlist saved so far, and a rough total guessed from the videos already saved. */
export function playlistSizes(job) {
  const list = job.items || [];
  const saved = list.filter((x) => x.state === "done" && x.size);
  const sum = saved.reduce((a, x) => a + x.size, 0) + (list.some((x) => x.state === "running") ? job.done || 0 : 0);
  const left = list.filter((x) => x.state !== "skipped").length;
  const guess = saved.length ? Math.round((saved.reduce((a, x) => a + x.size, 0) / saved.length) * left) : null;
  return { sum, guess };
}

/** 0..1, or null when the size is not known. */
export function fraction(job) {
  if (job.state === "done") return 1;
  if (!job.total) return null;
  return Math.min(1, Math.max(0, job.done / job.total));
}

/** Keep the list short: newest first, finished ones dropped first when over the limit. */
export function trim(jobs) {
  const list = [...jobs].sort((a, b) => b.createdAt - a.createdAt);
  while (list.length > MAX_JOBS) {
    const i = list.findLastIndex((j) => FINISHED.has(j.state));
    if (i < 0) break;
    list.splice(i, 1);
  }
  return list;
}

/** After a browser restart nothing is running any more. */
export function markInterrupted(jobs, reason = { code: "interrupted", message: "This download was interrupted. Try again." }) {
  let changed = false;
  for (const j of jobs) {
    if (!FINISHED.has(j.state)) { j.state = "error"; j.error = { ...reason }; changed = true; }
  }
  return changed;
}

export function formatSpeed(bps) {
  if (!Number.isFinite(bps) || bps <= 0) return "";
  return (bps >= 1e6 ? (bps / 1e6).toFixed(1) + " MB/s" : Math.round(bps / 1e3) + " KB/s");
}

export function formatEta(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "";
  if (sec < 60) return Math.ceil(sec) + " s left";
  if (sec < 3600) return Math.ceil(sec / 60) + " min left";
  return Math.floor(sec / 3600) + " h " + Math.ceil((sec % 3600) / 60) + " min left";
}
