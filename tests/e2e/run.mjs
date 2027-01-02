// End to end check of the built in saver in a real Chromium. Not part of `node --test` (it needs ffmpeg and a browser).
// Run: node tests/e2e/run.mjs            Serves generated test clips, loads the extension, saves each one, checks the files with ffprobe.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, createReadStream } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CHROMIUM = process.env.AVS_CHROMIUM || join(homedir(), "Library/Caches/ms-playwright/chromium-1243/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
const EXT_ID = "peejmajbappjlnhkeobogbcjhckbjmcg";
const work = mkdtempSync(join(tmpdir(), "avs-e2e-"));
const site = join(work, "site"), profile = join(work, "profile"), dl = join(work, "Downloads");
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };

execFileSync("bash", [join(root, "tests/e2e/make-site.sh"), site], { stdio: "pipe", timeout: 300000 });
mkdirSync(join(profile, "Default"), { recursive: true });
mkdirSync(dl, { recursive: true });
writeFileSync(join(profile, "Default", "Preferences"), JSON.stringify({ download: { default_directory: dl, prompt_for_download: false }, savefile: { default_directory: dl } }));

const MIME = { ".html": "text/html; charset=utf-8", ".mp4": "video/mp4", ".webm": "video/webm", ".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t", ".mpd": "application/dash+xml", ".m4s": "video/iso.segment", ".bin": "application/octet-stream" };
const seen = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  seen.push({ path, referer: req.headers.referer || "" });
  const file = join(site, path);
  if (!file.startsWith(site) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  const size = statSync(file).size, range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
  const head = { "content-type": MIME[extname(file)] || "application/octet-stream", "accept-ranges": "bytes" };
  if (range) { const s = +range[1], e = range[2] ? +range[2] : size - 1; res.writeHead(206, { ...head, "content-range": `bytes ${s}-${e}/${size}`, "content-length": e - s + 1 }); createReadStream(file, { start: s, end: e }).pipe(res); }
  else { res.writeHead(200, { ...head, "content-length": size }); createReadStream(file).pipe(res); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const chrome = spawn(CHROMIUM, ["--headless=new", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  `--load-extension=${join(root, "extension")}`, "--disable-features=DisableLoadExtensionCommandLineSwitch", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const port = await new Promise((resolve, reject) => {
  let buf = "";
  const t = setTimeout(() => reject(new Error("browser did not start: " + buf.slice(-400))), 30000);
  chrome.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(buf); if (m) { clearTimeout(t); resolve(m[1]); } });
});
const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let nextId = 1; const waiting = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { const { ok, bad } = waiting.get(d.id); waiting.delete(d.id); d.error ? bad(new Error(d.error.message)) : ok(d.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((ok, bad) => { const id = nextId++; waiting.set(id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function page(url) {
  // Open a blank tab, attach, then navigate: attaching after the page has loaded sometimes loses the session.
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Page.enable", {}, sessionId);
  await cdp("Page.navigate", { url }, sessionId);
  const self = { targetId, run: async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "script error"); return r.result.value; } };
  for (let i = 0; i < 60; i++) { // wait until the address has really loaded
    await new Promise((r) => setTimeout(r, 250));
    if (url.startsWith("chrome-extension") ? true : (await self.run("location.href + '|' + document.readyState").catch(() => "")).startsWith(url.split("#")[0]) && (await self.run("document.readyState")) === "complete") break;
  }
  return self;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(300); } };

let exitCode = 0;
try {
  const ui = await page(`chrome-extension://${EXT_ID}/popup/popup.html`);
  await sleep(1500);
  const ask = (msg) => ui.run(`chrome.runtime.sendMessage(${JSON.stringify(msg)})`);
  const manifest = await ui.run("chrome.runtime.getManifest().version");
  check("extension loaded in a real browser", !!manifest, "version " + manifest);
  const head = await ui.run("document.getElementById('head-title').textContent + ' | ' + document.getElementById('banner').children.length");
  check("the popup opens with no helper warning and no error", /No videos yet|Open a web page|video/i.test(head) && head.endsWith("| 0"), head);

  const set0 = (await ask({ type: "settings" })).data;
  const set1 = (await ask({ type: "saveSettings", settings: { ...set0, askWhere: true } })).data;
  await ask({ type: "saveSettings", settings: { ...set0, askWhere: false } });
  check("the ask-where-to-save setting is stored and switched off again", set0.askWhere === false && set1.askWhere === true, JSON.stringify({ before: set0.askWhere, after: set1.askWhere }));
  await ui.run("document.getElementById('btn-settings').click()");
  await sleep(500);
  const panel = await ui.run("['set-pick', 'set-ask', 'set-site', 'set-list'].map((id) => !!document.getElementById(id)).join() + '|' + document.getElementById('set-site').checked + '|' + document.getElementById('set-list').checked + '|' + !!document.getElementById('set-folder')");
  check("Settings: folder picker, ask switch, site folder off, playlist folder on, no folder name field", panel === "true,true,true,true|false|true|false", panel);
  await ui.run("document.getElementById('btn-settings').click()");

  const cases = [
    { name: "plain MP4 saved as MP4", kind: "file", path: "/clip.mp4", mode: "video", expect: { ext: "mp4", video: "h264", audio: "aac" }, direct: true },
    { name: "WebM saved as MP4", kind: "file", path: "/clip.webm", mode: "video", expect: { ext: "mp4", video: "vp9" } },
    { name: "plain MP4 saved as MKV", kind: "file", path: "/clip.mp4", mode: "mkv", expect: { ext: "mkv", video: "h264", audio: "aac" } },
    { name: "plain MP4 saved as MP3", kind: "file", path: "/clip.mp4", mode: "mp3", expect: { ext: "mp3", audio: "mp3", noVideo: true } },
    { name: "plain MP4 saved as M4A", kind: "file", path: "/clip.mp4", mode: "m4a", expect: { ext: "m4a", audio: "aac", noVideo: true } },
    { name: "HLS (master playlist) saved as MP4", kind: "hls", path: "/master.m3u8", mode: "video", height: 360, qualities: true, expect: { ext: "mp4", video: "h264", audio: "aac", seconds: 6 } },
    { name: "HLS saved as MKV", kind: "hls", path: "/hls/index.m3u8", mode: "mkv", expect: { ext: "mkv", video: "h264", seconds: 6 } },
    { name: "HLS saved as MP3", kind: "hls", path: "/hls/index.m3u8", mode: "mp3", expect: { ext: "mp3", audio: "mp3", noVideo: true } },
    { name: "encrypted HLS (AES-128) saved as MP4", kind: "hls", path: "/hlsenc/index.m3u8", mode: "video", expect: { ext: "mp4", video: "h264", audio: "aac", seconds: 6 } },
    { name: "DASH (separate picture and sound) saved as MP4", kind: "dash", path: "/dash/manifest.mpd", mode: "video", height: 360, qualities: true, expect: { ext: "mp4", video: "h264", audio: "aac", seconds: 6 } },
    { name: "DASH saved as M4A", kind: "dash", path: "/dash/manifest.mpd", mode: "m4a", expect: { ext: "m4a", audio: "aac", noVideo: true } },
  ];
  if (process.env.AVS_BIG) cases.push({ name: "large file saved as MKV", kind: "file", path: "/big.mp4", mode: "mkv", expect: { ext: "mkv", video: "h264", audio: "aac", seconds: Number(process.env.AVS_BIG_SECONDS || 40) } });
  for (const [n, c] of cases.entries()) {
    const url = base + c.path;
    const info = await ask({ type: "probe", url, referer: base + "/watch", kind: c.kind, mime: MIME[extname(c.path)] || "", size: null, duration: null });
    if (!info?.ok) { check(c.name + " (lookup)", false, JSON.stringify(info?.error)); continue; }
    if (c.qualities) check(c.name + " (lookup lists the 360p quality)", info.data.heights.some((q) => q.h === 360), JSON.stringify(info.data.heights.map((q) => q.h)));
    const item = { url, referer: base + "/watch", title: `Test ${n} ${c.name.split(" ")[0]}`, pageUrl: base + "/watch", site: "127.0.0.1", kind: c.kind, mime: MIME[extname(c.path)] || "", poster: null };
    const res = await ask({ type: "download", item, mode: c.mode, height: c.height, info: info.data });
    if (!res?.ok) { check(c.name + " (start)", false, JSON.stringify(res?.error)); continue; }
    const id = res.data.job.id;
    const job = await until(async () => { const j = (await ask({ type: "jobs" })).data.find((x) => x.id === id); return j && ["done", "error", "cancelled"].includes(j.state) ? j : null; }, 120000);
    if (!job || job.state !== "done") { check(c.name, false, JSON.stringify(job?.error || job?.state)); continue; }
    const file = job.path;
    let probe;
    try { probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name:format=duration,format_name", "-of", "json", file]).toString()); } catch (e) { check(c.name, false, "ffprobe could not read " + file); continue; }
    const v = probe.streams.find((s) => s.codec_type === "video"), a = probe.streams.find((s) => s.codec_type === "audio");
    const dur = Number(probe.format.duration);
    const ok = file.endsWith("." + c.expect.ext) && (!c.expect.video || v?.codec_name === c.expect.video) && (!c.expect.audio || a?.codec_name === c.expect.audio)
      && (!c.expect.noVideo || !v) && (!c.expect.seconds || Math.abs(dur - c.expect.seconds) < 0.8);
    check(c.name, ok, `${file.replace(dl, "<Downloads>")} ${v ? v.codec_name : "no picture"}+${a ? a.codec_name : "no sound"} ${dur.toFixed(1)}s`);
  }

  // A folder picked by the person: Chrome's private file system stands in for Finder or Explorer (same API, same saving code).
  const folderRes = await ui.run(`(async () => {
    const f = await import(chrome.runtime.getURL("src/folder.js"));
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("avs-e2e-pick", { create: true });
    await f.saveFolder(root);
    return await chrome.storage.local.get(f.INFO_KEY);
  })()`);
  check("a picked folder is remembered", folderRes?.folderInfo?.name === "avs-e2e-pick", JSON.stringify(folderRes));
  await ask({ type: "saveSettings", settings: { ...set0, bySite: true } });
  {
    const url = base + "/clip.mp4";
    const item = { url, referer: base + "/watch", title: "Into picked folder", pageUrl: base + "/watch", site: "127.0.0.1", kind: "file", mime: "video/mp4", poster: null };
    const res = await ask({ type: "download", item, mode: "mkv", info: null });
    const id = res?.data?.job?.id;
    const job = id && await until(async () => { const j = (await ask({ type: "jobs" })).data.find((x) => x.id === id); return j && ["done", "error", "cancelled"].includes(j.state) ? j : null; }, 120000);
    check("a save goes into the picked folder, in a folder for the site", job?.state === "done" && job.rel?.join("/") === "127.0.0.1/Into picked folder.mkv" && job.path === "avs-e2e-pick/127.0.0.1/Into picked folder.mkv", JSON.stringify(job?.rel || job?.error));
    const size = await ui.run(`(async () => { const f = await import(chrome.runtime.getURL("src/folder.js")); const r = await f.loadFolder(); const file = await f.readFromFolder(r, ${JSON.stringify(job?.rel || ["x"])}); return file ? file.size : -1; })()`);
    check("the saved file can be read back from the picked folder", size > 1000, String(size));
    const again = await ask({ type: "download", item: { ...item, title: "Into picked folder" }, mode: "mp3", info: null });
    check("a second save never replaces the first", again?.ok === true);
    const id2 = again?.data?.job?.id;
    await until(async () => { const j = (await ask({ type: "jobs" })).data.find((x) => x.id === id2); return j && ["done", "error"].includes(j.state); }, 120000);
    const names = await ui.run(`(async () => { const r = await (await navigator.storage.getDirectory()).getDirectoryHandle("avs-e2e-pick"); const d = await r.getDirectoryHandle("127.0.0.1"); const out = []; for await (const [n] of d.entries()) out.push(n); return out.sort().join("|"); })()`);
    check("the folder holds both files", names === "Into picked folder.mkv|Into picked folder.mp3", names);
  }
  await ui.run(`(async () => { const f = await import(chrome.runtime.getURL("src/folder.js")); await f.clearFolder(); await (await navigator.storage.getDirectory()).removeEntry("avs-e2e-pick", { recursive: true }); })()`);
  await ask({ type: "saveSettings", settings: { ...set0 } });
  check("Use Downloads again clears the picked folder", (await ui.run("chrome.storage.local.get('folderInfo').then((o) => !o.folderInfo)")) === true);

  // Finding videos on a real page: a <video> tag plus a stream the page fetches by script.
  writeFileSync(join(site, "watch.html"), `<!doctype html><title>Sample page</title><video id="v" src="/clip.mp4" muted width="320" controls></video>
<script>fetch("/master.m3u8").then(r => r.text()).then(() => fetch("/hls/index.m3u8"));</script>`);
  const pg = await page(base + "/watch.html");
  await sleep(2500);
  const all = await ui.run("chrome.tabs.query({}).then(t => t.map(x => x.id))");
  let found = null;
  for (const id of all) {
    const r = await ask({ type: "cards", tabId: id }).catch(() => null);
    if (r?.ok && r.data.pageUrl?.endsWith("/watch.html")) { found = r; break; }
  }
  const kinds = (found?.data?.cards || []).map((c) => c.kind).sort().join(",");
  check("a real page: the video tag and the stream it loads are both found", /file/.test(kinds) && /hls/.test(kinds), kinds);
  await cdp("Target.closeTarget", { targetId: pg.targetId });

  // Referer rule: the pieces of a stream were asked for with the page's address as Referer.
  const pieces = seen.filter((s) => /\.(ts|m4s)$/.test(s.path));
  check("stream pieces were requested with the page's address as Referer", pieces.length > 0 && pieces.every((s) => s.referer === base + "/watch"), `${pieces.length} requests`);

  // Cancel and pause: start a save, pause it, cancel it, and check nothing was saved.
  const before = readdirSync(dl, { recursive: true }).length;
  const item = { url: base + "/hlsenc/index.m3u8", referer: null, title: "Cancel me", pageUrl: base, site: "127.0.0.1", kind: "hls", mime: "", poster: null };
  const started = await ask({ type: "download", item, mode: "mkv", info: null });
  const cid = started.data.job.id;
  await ask({ type: "pause", id: cid });
  const paused = await until(async () => (await ask({ type: "jobs" })).data.find((x) => x.id === cid)?.state === "paused", 10000);
  await ask({ type: "cancel", id: cid });
  const cancelled = await until(async () => (await ask({ type: "jobs" })).data.find((x) => x.id === cid)?.state === "cancelled", 15000);
  await sleep(1500);
  check("pause then cancel: the job ends as cancelled and no file is saved", !!paused && !!cancelled && readdirSync(dl, { recursive: true }).length === before, `paused=${!!paused} cancelled=${!!cancelled}`);

  // A broken address ends in a plain error, not a hang.
  const bad = await ask({ type: "download", item: { ...item, url: base + "/missing.m3u8", title: "Missing" }, mode: "video", info: null });
  const badJob = await until(async () => { const j = (await ask({ type: "jobs" })).data.find((x) => x.id === bad.data.job.id); return j && j.state === "error" ? j : null; }, 30000);
  check("a missing video ends in a clear error", badJob?.error?.code === "gone", JSON.stringify(badJob?.error));

  // Self update: the installer leaves a newer extension folder next to the helper; the extension notices through the helper and reloads once.
  {
    const tree = join(work, "installed");
    mkdirSync(join(tree, "extension"), { recursive: true });
    execFileSync("cp", ["-R", join(root, "helper"), join(tree, "helper")]);
    // The real installer puts a private Python next to the helper (../python/bin/python3); the launcher never uses the Mac's own. Stand in for it here.
    mkdirSync(join(tree, "python", "bin"), { recursive: true });
    execFileSync("ln", ["-s", "/usr/bin/python3", join(tree, "python", "bin", "python3")]);
    writeFileSync(join(tree, "extension", "manifest.json"), JSON.stringify({ version: "99.0.0" }));
    mkdirSync(join(profile, "NativeMessagingHosts"), { recursive: true });
    writeFileSync(join(profile, "NativeMessagingHosts", "com.allvidsave.helper.json"), JSON.stringify({ name: "com.allvidsave.helper", description: "test", path: join(tree, "helper", "run_helper.sh"), type: "stdio", allowed_origins: [`chrome-extension://${EXT_ID}/`] }));
    // Real helper, real extension folder on disk. Only the final reload call is replaced by a recorder (reloading would end this test page).
    const t = await page(`chrome-extension://${EXT_ID}/popup/popup.html`);
    await t.run("chrome.storage.local.remove('avsUpdate')");
    const first = await t.run(`import(chrome.runtime.getURL("src/selfupdate.js")).then(async (m) => { let n = 0; const v = await m.reloadIfNewerOnDisk({ reload: () => n++ }); return JSON.stringify({ v, n }); })`);
    check("a newer extension folder on disk makes the extension reload itself", first === '{"v":"99.0.0","n":1}', first);
    await t.run("chrome.storage.local.set({ avsUpdate: { reloadedFor: '99.0.0', checkedAt: 0 } })");
    const second = await t.run(`import(chrome.runtime.getURL("src/selfupdate.js")).then(async (m) => { let n = 0; const v = await m.reloadIfNewerOnDisk({ reload: () => n++ }); return JSON.stringify({ v, n }); })`);
    check("it does not reload again for the same version", second === '{"v":null,"n":0}', second);
    await t.run("chrome.storage.local.set({ avsUpdate: { checkedAt: Date.now() } })");
    const third = await t.run(`import(chrome.runtime.getURL("src/selfupdate.js")).then(async (m) => { let n = 0; const v = await m.reloadIfNewerOnDisk({ reload: () => n++ }); return JSON.stringify({ v, n }); })`);
    check("it asks the helper at most every 5 minutes", third === '{"v":null,"n":0}', third);
    await cdp("Target.closeTarget", { targetId: t.targetId }).catch(() => {});
  }
} catch (e) {
  console.log("FAIL  runner crashed: " + (e.stack || e));
  results.push({ name: "runner", ok: false });
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  exitCode = failed ? 1 : 0;
  try { ws.close(); } catch {}
  chrome.kill("SIGTERM");
  server.close();
  await sleep(500);
  rmSync(work, { recursive: true, force: true });
}
process.exit(exitCode);
