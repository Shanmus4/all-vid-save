// Downloading pieces of a video from inside the extension. Retries, speed measuring, stop and pause.
export class EngineError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const STATUS_CODES = { 401: "login", 402: "login", 403: "blocked", 404: "gone", 410: "gone", 429: "botcheck" };
const STATUS_TEXT = {
  login: "This video needs a login or payment. All Vid Save only saves public videos.",
  blocked: "The site refused the download (403). Reload the page, play the video once, and try again.",
  gone: "The video is not available any more.",
  botcheck: "The site is asking this computer to prove it is not a robot, so it will not hand out the video right now. Try again in a while.",
  network: "Network problem. Check your connection and try again.",
};
export const messageFor = (code) => STATUS_TEXT[code] || "The download failed.";

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(signal.reason); }, { once: true });
});

/** Waits while paused. `gate` is {paused:boolean, wake:Promise|null}. Returns at once when not paused. */
export async function waitIfPaused(gate, signal) {
  while (gate?.paused) {
    signal?.throwIfAborted();
    await new Promise((resolve) => { gate.waiters.push(resolve); });
  }
}
export function makeGate() {
  const gate = { paused: false, waiters: [], set(p) { gate.paused = p; if (!p) { const w = gate.waiters.splice(0); w.forEach((f) => f()); } } };
  return gate;
}

/** One request with retries. Returns the Response (status ok). Aborts when `signal` fires. */
export async function get(url, { signal, range, tries = 4, fetchImpl = fetch } = {}) {
  let last = null;
  for (let attempt = 0; attempt < tries; attempt++) {
    signal?.throwIfAborted();
    try {
      const headers = range ? { Range: `bytes=${range.start}-${range.end}` } : undefined;
      const res = await fetchImpl(url, { signal, headers, redirect: "follow", cache: "no-store" });
      if (res.ok) return res;
      const code = STATUS_CODES[res.status];
      if (code && res.status !== 429) throw new EngineError(code, messageFor(code));
      last = new EngineError(res.status === 429 ? "botcheck" : "network", messageFor(res.status === 429 ? "botcheck" : "network"));
    } catch (e) {
      if (signal?.aborted) throw signal.reason;
      if (e instanceof EngineError && e.code !== "network") throw e;
      last = e instanceof EngineError ? e : new EngineError("network", messageFor("network"));
    }
    if (attempt < tries - 1) await sleep(400 * 2 ** attempt, signal);
  }
  throw last || new EngineError("network", messageFor("network"));
}

export async function getText(url, opts = {}) {
  const res = await get(url, opts);
  const text = await res.text();
  if (text.length > 20e6) throw new EngineError("unsupported", "This playlist file is far too large to be real.");
  return text;
}

export async function getBytes(url, opts = {}) {
  return new Uint8Array(await (await get(url, opts)).arrayBuffer());
}

/** Counts bytes and reports a steady speed, a few times a second. */
export function makeMeter(onTick, { every = 400, window = 4000 } = {}) {
  let done = 0, last = 0;
  const samples = [];
  return {
    add(n) {
      done += n;
      const now = Date.now();
      samples.push([now, done]);
      while (samples.length > 2 && now - samples[0][0] > window) samples.shift();
      if (now - last >= every) {
        last = now;
        const [t0, d0] = samples[0];
        const speed = now > t0 ? ((done - d0) / (now - t0)) * 1000 : null;
        onTick(done, speed);
      }
    },
    flush() { const [t0, d0] = samples[0] || [Date.now(), 0]; const now = Date.now(); onTick(done, now > t0 ? ((done - d0) / (now - t0)) * 1000 : null); },
    get done() { return done; },
  };
}

const SPILL = 16 * 1024 * 1024;
/** A whole file as a Blob, streamed, so progress is smooth and memory is handed to the browser as it goes. */
export async function getBlob(url, { signal, meter, gate, fetchImpl, range } = {}) {
  const res = await get(url, { signal, fetchImpl, range });
  const total = Number(res.headers.get("content-length")) || null;
  const reader = res.body.getReader();
  let blob = new Blob([]);
  let parts = [], held = 0;
  try {
    for (;;) {
      await waitIfPaused(gate, signal);
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); held += value.length;
      meter?.add(value.length);
      if (held >= SPILL) { blob = new Blob([blob, ...parts]); parts = []; held = 0; }
    }
  } catch (e) {
    reader.cancel().catch(() => {});
    if (signal?.aborted) throw signal.reason;
    throw e instanceof EngineError ? e : new EngineError("network", messageFor("network"));
  }
  return { blob: new Blob([blob, ...parts]), total };
}

/** Runs `worker(item, index)` for every item, `limit` at a time, and returns the results in order. The first failure stops the rest. */
export async function pool(items, limit, worker, signal) {
  const results = new Array(items.length);
  let next = 0, failed = null;
  const lane = async () => {
    while (!failed && next < items.length) {
      const i = next++;
      try { results[i] = await worker(items[i], i); } catch (e) { failed = failed || e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  if (failed) throw failed;
  signal?.throwIfAborted();
  return results;
}
