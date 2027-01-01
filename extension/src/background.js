// Background worker. Watches the network for video, answers the popup, runs downloads.
import { onHeaders, onCommitted, onHistory, readTab, dropTab, setBadge, updateTab } from "./tabs.js";
import { buildCards } from "./cards.js";
import { scanPage } from "./scan.js";
import { isBlockedHere, isScannablePage, visibleCardIds } from "./media.js";
import { hello, probe, preview } from "./helper.js";
import { lookupLocal } from "./engine-host.js";
import { canSaveLocally } from "../engine/probe.js";
import * as dl from "./downloads.js";
import { EDITION } from "./edition.js";
import { loadSettings, saveSettings } from "./settings.js";
import { reloadIfNewerOnDisk } from "./selfupdate.js";

// Listeners must be added right away, every time the worker starts.
chrome.webRequest.onHeadersReceived.addListener(onHeaders, { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other", "object"] }, ["responseHeaders"]);
chrome.webNavigation.onCommitted.addListener(onCommitted);
chrome.webNavigation.onHistoryStateUpdated.addListener(onHistory);
chrome.tabs.onRemoved.addListener((tabId) => dropTab(tabId));
// The popup keeps a port open while the folder window is shown. If the popup vanishes before saying "done", open the fallback window.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "folder-pick" || port.sender?.id !== chrome.runtime.id) return;
  let done = false;
  port.onMessage.addListener((m) => { if (m?.done === true) done = true; });
  port.onDisconnect.addListener(() => { if (!done) chrome.windows.create({ url: chrome.runtime.getURL("folder/choose.html"), type: "popup", width: 420, height: 260 }); });
});
reloadIfNewerOnDisk();
// A tab swapped for another (pre-rendered pages): the old tab's list must not live on.
chrome.tabs.onReplaced.addListener((added, removed) => dropTab(removed));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) {
    refreshBadges();
    if (changes.settings.oldValue?.ytCookies !== changes.settings.newValue?.ytCookies) probeCache.clear(); // the lookups may now succeed (or no longer should)
  }
});

async function refreshBadges() {
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id == null) continue;
    const st = await readTab(t.id);
    await setBadge(t.id, st.items.length);
  }
}

async function tabCards(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const url = tab.url || "";
  if (!isScannablePage(url)) return { supported: false, cards: [], pageUrl: url, pageTitle: tab.title || "" };
  if (isBlockedHere(url)) return { supported: true, blocked: true, cards: [], pageUrl: url, pageTitle: tab.title || "" };
  const st = await readTab(tabId);
  if (!st.pageUrl) await updateTab(tabId, (s) => { s.pageUrl = url; return true; });
  let scans = [];
  try {
    const res = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: scanPage });
    scans = res.map((r) => ({ frameId: r.frameId, result: r.result }));
  } catch {
    // Some frames or pages refuse scripts (store pages, PDFs). The network list still works.
  }
  const cards = buildCards({ netItems: st.items, scans, pageUrl: url, pageTitle: tab.title || "" });
  const shown = visibleCardIds(cards);
  await setBadge(tabId, cards.filter((c) => shown.has(c.id)).length);
  return { supported: true, cards, pageUrl: url, pageTitle: tab.title || "" };
}

// Details already looked up, newest last. Kept in memory and capped, so it can never fill the
// 10 MB session storage. shortcut: lost when the worker sleeps, then the lookup simply runs again.
const PROBE_CACHE_MAX = 80;
const FAIL_CACHE_MS = 30 * 1000;
const probeCache = new Map();
const probing = new Map();
function cacheGet(url) {
  const hit = probeCache.get(url);
  if (!hit) return null;
  if (hit.until && hit.until < Date.now()) { probeCache.delete(url); return null; }
  probeCache.delete(url); probeCache.set(url, hit); // refresh position
  return hit;
}
function cachePut(url, entry) {
  probeCache.delete(url);
  probeCache.set(url, entry);
  while (probeCache.size > PROBE_CACHE_MAX) probeCache.delete(probeCache.keys().next().value);
}
async function cachedProbe(url, referer, rest = {}) {
  const hit = cacheGet(url);
  if (hit) { if (hit.error) throw hit.error; return hit.info; }
  if (probing.has(url)) return probing.get(url);
  const { ytCookies } = await loadSettings();
  const look = canSaveLocally(rest.kind) ? lookupLocal({ url, referer, ...rest }) : probe(url, referer, !EDITION.store && ytCookies);
  const p = look
    .then((info) => { cachePut(url, { info }); return info; },
      (error) => { cachePut(url, { error, until: Date.now() + FAIL_CACHE_MS }); throw error; })
    .finally(() => probing.delete(url));
  probing.set(url, p);
  return p;
}

// Hover preview clips: a few small clips kept in memory so hovering the same card again is instant.
// shortcut: lost when the worker sleeps; a clip is about 0.5 MB so 8 of them stay far under any limit.
const CLIP_MAX = 8;
const clips = new Map();
const clipping = new Map();
async function cachedPreview(url, referer) {
  if (clips.has(url)) { const v = clips.get(url); clips.delete(url); clips.set(url, v); return v; }
  if (clipping.has(url)) return clipping.get(url);
  const p = preview(url, referer)
    .then((clip) => { clips.set(url, clip); while (clips.size > CLIP_MAX) clips.delete(clips.keys().next().value); return clip; })
    .finally(() => clipping.delete(url));
  clipping.set(url, p);
  return p;
}

// The store edition refuses YouTube addresses here too, so no path (a pasted card, an old job) can reach the helper with one.
const notHere = (url) => { if (isBlockedHere(url)) throw Object.assign(new Error("This version does not work with YouTube."), { code: "blocked" }); };

const handlers = {
  preview: ({ url, referer }) => { notHere(url); return cachedPreview(url, referer); },
  cards: ({ tabId }) => tabCards(tabId),
  probe: ({ url, referer, kind, mime, size, duration }) => { notHere(url); return cachedProbe(url, referer, { kind, mime, size, duration }); },
  download: (m) => { notHere(m.item?.url); return dl.download(m); },
  jobs: () => dl.list(),
  cancel: ({ id }) => dl.cancel(id),
  retry: ({ id }) => dl.retry(id),
  pause: ({ id }) => dl.pause(id),
  resume: ({ id }) => dl.resume(id),
  item: ({ id, index, action }) => dl.itemAction(id, index, action),
  remove: ({ id }) => dl.remove(id),
  clear: () => dl.clearFinished(),
  open: ({ id }) => dl.openJob(id, false),
  reveal: ({ id }) => dl.openJob(id, true),
  hello: () => hello(),
  holdFolder: () => holdFolder(),
  checkUpdate: () => reloadIfNewerOnDisk(),
  settings: () => loadSettings(),
  saveSettings: ({ settings }) => saveSettings(settings),
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || !Object.hasOwn(handlers, msg.type)) return false;
  Promise.resolve()
    .then(() => handlers[msg.type](msg))
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) => sendResponse({ ok: false, error: { code: e.code || "failed", message: e.message || "Something went wrong." } }));
  return true; // answer comes later
});
