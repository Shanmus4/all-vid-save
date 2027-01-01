// One save, start to finish, inside the extension. No browser-only calls here: everything it needs comes in through `deps`,
// so the whole flow can be tested in Node with a fake network and a fake converter.
import { EngineError, getBlob, getBytes, getText, makeMeter, messageFor, pool, waitIfPaused } from "./fetcher.js";
import { makePlan, AUDIO_MODES } from "./plan.js";
import { ivFor } from "./hls.js";
import { isDirect } from "./info.js";

export const PARALLEL = 4;          // pieces fetched at the same time for one save
export const MAX_CONVERT_BYTES = 5.0e8; // the built in converter keeps its work in memory: above this the helper must do it
const TOO_BIG = "This video is too large for the built in converter. The optional helper program can save it.";

async function decrypt(bytes, key, seq, cache, deps, signal) {
  let k = cache.get(key.url);
  if (!k) {
    k = (async () => {
      const raw = await getBytes(key.url, { signal, fetchImpl: deps.fetch });
      if (raw.length !== 16) throw new EngineError("drm", "This video is locked with a key that is not a plain one. All Vid Save cannot save it.");
      return crypto.subtle.importKey("raw", raw, "AES-CBC", false, ["decrypt"]);
    })();
    cache.set(key.url, k);
  }
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv: ivFor(key, seq) }, await k, bytes));
  } catch {
    throw new EngineError("failed", "A piece of this video could not be unlocked.");
  }
}

/** Fetch every piece of one track and join them into one Blob. */
async function fetchTrack(track, ctx) {
  const { deps, signal, gate, meter } = ctx;
  const opts = { signal, gate, meter, fetchImpl: deps.fetch };
  if (track.whole) {
    const { blob, total } = await getBlob(track.segments[0].url, opts);
    ctx.total = ctx.total + (total || blob.size) - ctx.pending;
    return blob;
  }
  const keys = new Map();
  const one = async (seg) => {
    await waitIfPaused(gate, signal);
    if (!seg.key) return (await getBlob(seg.url, { ...opts, range: seg.range })).blob;
    const { blob } = await getBlob(seg.url, { signal, gate, fetchImpl: deps.fetch, range: seg.range }); // counted after it is unlocked
    const plain = await decrypt(new Uint8Array(await blob.arrayBuffer()), seg.key, seg.seq, keys, deps, signal);
    meter.add(blob.size);
    return new Blob([plain]);
  };
  const head = track.init ? [await one(track.init)] : [];
  let finished = 0, bytes = 0;
  const parts = await pool(track.segments, PARALLEL, async (seg) => {
    const b = await one(seg);
    finished++; bytes += b.size;
    ctx.guess((bytes / finished) * track.segments.length);
    return b;
  }, signal);
  return new Blob([...head, ...parts]);
}

const audioExt = { mp3: "mp3", m4a: "m4a" };

/**
 * spec: {id, url, referer, kind, mode, height, ext, duration, size}
 * deps: {fetch, convert({inputs,mode}) -> {blob, ext}, save({blob, ext}) -> {path, name, size}}
 * ctl:  {signal, gate, emit(msg)}
 */
export async function runJob(spec, deps, ctl) {
  const { signal, gate, emit } = ctl;
  const getT = (url) => getText(url, { signal, fetchImpl: deps.fetch });
  await deps.onHosts?.([spec.url]);
  const plan = await makePlan(spec, getT);
  await deps.onHosts?.(plan.tracks.flatMap((t) => [t.init?.url, ...t.segments.map((s) => s.url)].filter(Boolean)));
  signal.throwIfAborted();

  const direct = spec.kind !== "hls" && spec.kind !== "dash" && isDirect({ kind: spec.kind, ext: plan.tracks[0].ext, mode: spec.mode });
  const estimate = spec.size || null;
  const ctx = { deps, signal, gate, total: estimate || 0, pending: estimate || 0, meter: null,
    guess(n) { if (n) ctx.total = Math.max(ctx.total, Math.round(n)); } };
  let last = 0;
  ctx.meter = makeMeter((done, speed) => {
    const total = ctx.total > done ? ctx.total : null;
    emit({ type: "progress", phase: "download", done, total, speed: speed > 0 ? speed : null,
      eta: total && speed > 0 ? (total - done) / speed : null, est: true });
    last = done;
  });

  const blobs = [];
  for (const t of plan.tracks) blobs.push({ track: t, blob: await fetchTrack(t, ctx) });
  ctx.meter.flush();
  signal.throwIfAborted();

  let out;
  if (direct) out = { blob: blobs[0].blob, ext: plan.tracks[0].ext };
  else {
    const size = blobs.reduce((n, b) => n + b.blob.size, 0);
    if (size > MAX_CONVERT_BYTES) throw new EngineError("toobig", TOO_BIG);
    emit({ type: "progress", phase: "convert" });
    const inputs = blobs.map((b, i) => ({ name: `in${i}.${b.track.ext}`, blob: b.blob, role: b.track.role }));
    out = await deps.convert({ inputs, mode: spec.mode, signal });
  }
  signal.throwIfAborted();
  return deps.save(out);
}

export { AUDIO_MODES, audioExt, messageFor };
