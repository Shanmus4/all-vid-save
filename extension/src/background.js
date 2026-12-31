// Background worker. Watches the network for video, answers the popup, runs downloads.
import { onHeaders, onCommitted, onHistory, readTab, dropTab, setBadge, updateTab } from "./tabs.js";
import { buildCards } from "./cards.js";
import { scanPage } from "./scan.js";
import { isScannablePage } from "./media.js";
import { hello, probe } from "./helper.js";
import * as dl from "./downloads.js";
import { loadSettings, saveSettings } from "./settings.js";

// Listeners must be added right away, every time the worker starts.
chrome.webRequest.onHeadersReceived.addListener(onHeaders, { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other", "object"] }, ["responseHeaders"]);
chrome.webNavigation.onCommitted.addListener(onCommitted);
chrome.webNavigation.onHistoryStateUpdated.addListener(onHistory);
chrome.tabs.onRemoved.addListener((tabId) => dropTab(tabId));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) refreshBadges();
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
  await setBadge(tabId, cards.length);
  return { supported: true, cards, pageUrl: url, pageTitle: tab.title || "" };
}

const probing = new Map();
async function cachedProbe(url, referer) {
  const key = "probe:" + url;
  const hit = (await chrome.storage.session.get(key))[key];
  if (hit) return hit;
  if (probing.has(key)) return probing.get(key);
  const p = probe(url, referer)
    .then(async (info) => { await chrome.storage.session.set({ [key]: info }); return info; })
    .finally(() => probing.delete(key));
  probing.set(key, p);
  return p;
}

const handlers = {
  cards: ({ tabId }) => tabCards(tabId),
  probe: ({ url, referer }) => cachedProbe(url, referer),
  download: (m) => dl.download(m),
  jobs: () => dl.list(),
  cancel: ({ id }) => dl.cancel(id),
  retry: ({ id }) => dl.retry(id),
  remove: ({ id }) => dl.remove(id),
  clear: () => dl.clearFinished(),
  open: ({ id }) => dl.openJob(id, false),
  reveal: ({ id }) => dl.openJob(id, true),
  hello: () => hello(),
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
