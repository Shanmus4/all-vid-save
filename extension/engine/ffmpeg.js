// Joins and converts in the browser with ffmpeg.wasm (our own copy in vendor/ffmpeg, nothing is loaded from the internet).
// Runs inside the offscreen page. A fresh ffmpeg is started for every save and thrown away after it, so its memory is given back.
import { FFmpeg } from "../vendor/ffmpeg/index.js";
import { EngineError } from "./fetcher.js";
import { buildArgs } from "./ffmpeg-args.js";

const CORE = "vendor/ffmpeg/ffmpeg-core.js";
const WASM = "vendor/ffmpeg/ffmpeg-core.wasm";
async function start(signal) {
  const ff = new FFmpeg();
  signal?.addEventListener("abort", () => ff.terminate(), { once: true });
  await ff.load({ coreURL: chrome.runtime.getURL(CORE), wasmURL: chrome.runtime.getURL(WASM) });
  return ff;
}

/** Joins the tracks and returns {blob, ext}. Tries stream copy first, then a gentler route that re-encodes only the sound. */
export async function convert({ inputs, mode, signal, onProgress }) {
  const ff = await start(signal);
  try {
    let mounted = true;
    await ff.createDir("/in");
    try {
      await ff.mount("WORKERFS", { blobs: inputs.map((i) => ({ name: i.name, data: i.blob })) }, "/in"); // no copy of the inputs into memory
    } catch {
      mounted = false;
      for (const i of inputs) await ff.writeFile(`/in/${i.name}`, new Uint8Array(await i.blob.arrayBuffer()));
    }
    ff.on("progress", ({ progress }) => { if (Number.isFinite(progress)) onProgress?.(Math.max(0, Math.min(1, progress))); });
    for (const soft of [false, true]) {
      const { out, args } = buildArgs({ inputs, mode, soft });
      const code = await ff.exec(args);
      signal?.throwIfAborted();
      if (code === 0) {
        const data = await ff.readFile(out);
        if (data.length > 1000) return { blob: new Blob([data]), ext: out.split(".").pop() };
      }
      try { await ff.deleteFile(out); } catch { /* nothing was written */ }
      if (mode === "mkv" && soft) break;
    }
    throw new EngineError("ffmpeg", "The video pieces could not be joined. Try another quality.");
  } catch (e) {
    if (signal?.aborted) throw signal.reason;
    if (e instanceof EngineError) throw e;
    throw new EngineError("ffmpeg", /memory|alloc|abort/i.test(String(e)) ? "This video is too large for the built in converter." : "The video pieces could not be joined. Try another quality.");
  } finally {
    ff.terminate();
  }
}
