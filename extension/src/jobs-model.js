// Download jobs: a plain list of records and the rules for updating them. No Chrome APIs, so it is testable.
export const MAX_JOBS = 40;
export const FINISHED = new Set(["done", "error", "cancelled"]);

export function newJob({ id, title, site, mode, height, url, referer, thumb, playlist = false, now = Date.now() }) {
  return { id, title, site, mode, height: height ?? null, url, referer: referer || null, thumb: thumb || null,
    playlist: !!playlist, index: null, count: null, item: null, finished: [],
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
    case "progress":
      if (msg.phase === "convert") {
        job.state = "converting";
        job.eta = null; job.speed = null;
      } else {
        job.state = "running";
        if (job.playlist && Number.isFinite(msg.index) && Number.isFinite(msg.count)) {
          if (msg.index !== job.index) { // a new item starts: the one before it is finished, and this one gets its own bar
            if (job.index && job.item) rememberFinished(job, job.index, job.item);
            job.done = 0; job.total = null;
          }
          job.index = msg.index; job.count = msg.count;
          if (msg.item) job.item = String(msg.item).slice(0, 120);
        }
        if (Number.isFinite(msg.done)) job.done = Math.max(job.done || 0, msg.done);
        job.total = Number.isFinite(msg.total) && msg.total > 0 ? msg.total : job.total;
        job.speed = Number.isFinite(msg.speed) ? msg.speed : null;
        job.eta = Number.isFinite(msg.eta) ? msg.eta : null;
      }
      return true;
    case "done":
      Object.assign(job, { state: "done", path: String(msg.path || ""), name: String(msg.name || ""), size: Number(msg.size) || null,
        eta: null, speed: null });
      if (job.total) job.done = job.total;
      if (job.playlist && Number.isFinite(msg.count)) job.count = msg.count;
      if (job.playlist && job.index && job.item) rememberFinished(job, job.index, job.item);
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
  return Math.min(1, Math.max(0, ((job.index || 1) - 1 + own) / job.count));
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
