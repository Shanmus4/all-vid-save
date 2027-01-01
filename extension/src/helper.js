// The line to the helper program (native messaging). One open connection, opened when needed, closed when idle.
const HOST = "com.allvidsave.helper";
const IDLE_MS = 30000;

let port = null;
let seq = 0;
let idleTimer = null;
const pending = new Map(); // request id -> {resolve, reject, timer}
const listeners = new Set(); // called with every helper message and {type:"disconnected"}
const active = new Set(); // download ids that are running (keeps the line open)

export function onHelperMessage(fn) {
  listeners.add(fn);
}

function emit(msg) {
  for (const fn of listeners) {
    try { fn(msg); } catch (e) { console.error("listener failed", e); }
  }
}

function plainDisconnectReason(text) {
  const t = String(text || "");
  if (/not found|forbidden|access|not allowed/i.test(t)) {
    return { code: "no_helper", message: "This video needs the optional helper program, which is not installed. See the README for how to add it." };
  }
  return { code: "helper_closed", message: "The helper program stopped. Try again." };
}

function connect() {
  if (port) return port;
  try {
    port = chrome.runtime.connectNative(HOST);
  } catch (e) {
    port = null;
    throw Object.assign(new Error("connect failed"), plainDisconnectReason(e.message));
  }
  const mine = port;
  mine.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;
    const p = pending.get(msg.id);
    if (p && msg.type !== "progress" && msg.type !== "queued") {
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.type === "error") p.reject(Object.assign(new Error(msg.message || "error"), { code: msg.code, message: msg.message }));
      else p.resolve(msg);
    }
    if (msg.type === "done" || msg.type === "error" || msg.type === "cancelled") active.delete(msg.id);
    emit(msg);
    armIdle();
  });
  mine.onDisconnect.addListener(() => {
    const reason = plainDisconnectReason(chrome.runtime.lastError?.message);
    if (port === mine) port = null;
    for (const [id, p] of pending) {
      clearTimeout(p.timer);
      p.reject(Object.assign(new Error(reason.message), reason));
      pending.delete(id);
    }
    const lost = [...active];
    active.clear();
    emit({ type: "disconnected", ...reason, lost });
  });
  return mine;
}

function armIdle() {
  clearTimeout(idleTimer);
  if (!port || pending.size || active.size) return;
  idleTimer = setTimeout(() => {
    if (port && !pending.size && !active.size) {
      const p = port;
      port = null; // detach first so the disconnect handler stays quiet
      try { p.disconnect(); } catch { /* already gone */ }
    }
  }, IDLE_MS);
}

/** Ask the helper something and wait for its one answer. */
export function request(msg, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let p;
    try { p = connect(); } catch (e) { return reject(e); }
    const id = "r" + ++seq + Date.now().toString(36);
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(Object.assign(new Error("The helper did not answer in time."), { code: "timeout", message: "The helper did not answer in time." }));
      armIdle();
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try {
      p.postMessage({ ...msg, id });
    } catch (e) {
      pending.delete(id);
      clearTimeout(timer);
      reject(Object.assign(new Error("helper write failed"), plainDisconnectReason(e.message)));
    }
  });
}

/** Start a download job. Progress comes back through onHelperMessage. */
export function startJob(jobId, fields) {
  const p = connect();
  active.add(jobId);
  clearTimeout(idleTimer);
  p.postMessage({ ...fields, type: "download", id: jobId });
}

export function pauseJob(jobId) { if (port) port.postMessage({ type: "pause", id: jobId }); }
export function resumeJob(jobId) { if (port) port.postMessage({ type: "resume", id: jobId }); }
export function itemJob(jobId, index, action) { if (port) port.postMessage({ type: "item", id: jobId, index, action }); }

export function cancelJob(jobId) {
  if (!port) return;
  port.postMessage({ type: "cancel", id: jobId });
}

export const probe = (url, referer, cookies) => request({ type: "probe", url, referer: referer || undefined, cookies: cookies || undefined }, 90000).then((m) => m.info);
export const preview = (url, referer) => request({ type: "preview", url, referer: referer || undefined }, 100000).then((m) => m.clip);
export const hello = () => request({ type: "hello" }, 8000);
export const openPath = (path, reveal) => request({ type: reveal ? "reveal" : "open", path }, 20000);
