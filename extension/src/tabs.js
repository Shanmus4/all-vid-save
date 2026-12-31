// Per-tab list of videos seen on the network. Kept in chrome.storage.session so it survives the
// background worker going to sleep, and is wiped when the browser closes. Updates are queued per tab.
import { classify, addItem, parseContentRange, isHttp } from "./media.js";
import { loadSettings } from "./settings.js";

const memo = new Map();
const queues = new Map();
const k = (id) => "tab:" + id;

async function load(tabId) {
  if (memo.has(tabId)) return memo.get(tabId);
  const o = await chrome.storage.session.get(k(tabId));
  const st = o[k(tabId)] || { pageUrl: "", items: [] };
  memo.set(tabId, st);
  return st;
}

/** Run fn(state) after earlier updates for this tab. fn returns true when it changed the state. */
export function updateTab(tabId, fn) {
  const prev = queues.get(tabId) || Promise.resolve();
  const next = prev.then(async () => {
    const st = await load(tabId);
    const changed = await fn(st);
    if (changed) await chrome.storage.session.set({ [k(tabId)]: st });
    return st;
  });
  queues.set(tabId, next.catch(() => {}));
  return next;
}

export function readTab(tabId) {
  return updateTab(tabId, () => false);
}

export function dropTab(tabId) {
  // Wait for queued updates first, so a late write cannot bring a closed tab's list back.
  const prev = queues.get(tabId) || Promise.resolve();
  const done = prev.then(async () => {
    memo.delete(tabId);
    await chrome.storage.session.remove(k(tabId)).catch(() => {});
  });
  queues.set(tabId, done.catch(() => {}));
  return done;
}

export async function setBadge(tabId, count) {
  try {
    const { badge } = await loadSettings();
    const text = badge && count > 0 ? (count > 9 ? "9+" : String(count)) : "";
    await chrome.action.setBadgeText({ tabId, text });
    if (text) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#FF8A3D" });
      await chrome.action.setBadgeTextColor?.({ tabId, color: "#1A1A1A" });
    }
  } catch { /* the tab closed meanwhile */ }
}

export function headerMap(list) {
  const out = {};
  for (const h of list || []) if (h.name && typeof h.value === "string") out[h.name.toLowerCase()] = h.value;
  return out;
}

function sameDoc(a, b) {
  try {
    const x = new URL(a), y = new URL(b);
    return x.origin === y.origin && x.pathname === y.pathname && x.search === y.search;
  } catch {
    return a === b;
  }
}

export function onHeaders(d) {
  if (d.tabId < 0) return;
  const h = headerMap(d.responseHeaders);
  let size = d.statusCode === 206 ? parseContentRange(h["content-range"]) : Number(h["content-length"]);
  if (!Number.isFinite(size) || size <= 0) size = null;
  const c = classify({ url: d.url, mime: h["content-type"] || "", size, resourceType: d.type, status: d.statusCode });
  if (!c) return;
  updateTab(d.tabId, (st) => {
    const ref = [d.documentUrl, st.pageUrl].find(isHttp) || "";
    const changed = addItem(st.items, { url: d.url, kind: c.kind, mime: c.mime, size: c.size, source: "network", referer: ref });
    if (changed) setBadge(d.tabId, st.items.length);
    return changed;
  }).catch((e) => console.error("sniff failed", e));
}

export function onCommitted(d) {
  if (d.frameId !== 0) return;
  updateTab(d.tabId, (st) => { st.pageUrl = d.url; st.items = []; return true; })
    .then(() => setBadge(d.tabId, 0)).catch(() => {});
}

export function onHistory(d) {
  if (d.frameId !== 0) return;
  updateTab(d.tabId, (st) => {
    if (st.pageUrl && sameDoc(st.pageUrl, d.url)) { st.pageUrl = d.url; return false; }
    st.pageUrl = d.url;
    st.items = [];
    return true;
  }).then(() => setBadge(d.tabId, 0)).catch(() => {});
}
