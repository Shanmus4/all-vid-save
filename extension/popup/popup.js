import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { createCard, renderEmpty } from "./videos.js";
import { jobCard, jobsEmpty, clearButton } from "./jobs.js";
import { renderSettings } from "./settings-panel.js";
import { FINISHED, ACTIVE } from "../src/jobs-model.js";
import { visibleCardIds } from "../src/media.js";
import { enter, leave, panelIn } from "./motion.js";
import { closeMenus } from "./menu.js";

const $ = (id) => document.getElementById(id);
const els = {
  tabVideos: $("tab-videos"), tabDownloads: $("tab-downloads"), count: $("dl-count"),
  panelVideos: $("panel-videos"), panelDownloads: $("panel-downloads"), panelSettings: $("panel-settings"),
  banner: $("banner"), videoList: $("video-list"), videoEmpty: $("video-empty"),
  minorBox: $("minor-box"), minorSum: $("minor-sum"), minorList: $("minor-list"),
  head: $("head"), headTitle: $("head-title"), headSub: $("head-sub"),
  jobList: $("job-list"), jobEmpty: $("job-empty"), settingsBtn: $("btn-settings"), syncBtn: $("btn-sync"), tabs: $("tabs"),
};
// two icons stacked in one button: the sliders turn into a cross while Settings is open
els.settingsBtn.append(h("span", { class: "swap" }, icon("sliders"), icon("x")));
els.syncBtn.append(icon("sync"));

let settings;
let tabId = null;
let view = "videos"; // videos | downloads | settings
const videoCards = new Map();
const jobCards = new Map();
const savingJobs = new Map(); // address -> the job that is saving it now, so "This page" can say so
let lastCards = [];
let lastSupported = true;
let lastBlocked = false;
const counts = { videos: 0, minors: 0, running: 0, jobs: 0 };
let pollTimer = null;

// The big line under the tabs says the one thing that matters on this view.
function paintHead() {
  els.head.hidden = view === "settings";
  let title, sub;
  if (view === "downloads") {
    title = counts.running ? `${counts.running} saving` : counts.jobs ? "All saved" : "Nothing saved yet";
    sub = "Files go to your Downloads folder";
  } else {
    const n = counts.videos;
    title = n ? `${n} video${n === 1 ? "" : "s"}` : lastBlocked ? "Not on YouTube" : "No videos yet";
    sub = n ? (counts.minors ? `on this page, and ${counts.minors} small` : "found on this page") : lastBlocked ? "Other sites work as usual" : "Press play, then reload";
  }
  els.headTitle.textContent = title;
  els.headSub.textContent = sub;
}

const ORDER = { videos: 0, downloads: 1 };
function show(next) {
  const before = view;
  view = next;
  closeMenus();
  const isSet = next === "settings";
  els.panelVideos.hidden = next !== "videos";
  els.panelDownloads.hidden = next !== "downloads";
  els.panelSettings.hidden = !isSet;
  els.tabs.hidden = isSet;
  els.syncBtn.hidden = isSet;
  els.tabs.style.setProperty("--i", next === "downloads" ? "1" : "0");
  els.settingsBtn.setAttribute("aria-expanded", String(isSet));
  els.settingsBtn.setAttribute("aria-label", isSet ? "Close settings" : "Settings");
  els.settingsBtn.title = isSet ? "Close" : "Settings";
  for (const [tab, name] of [[els.tabVideos, "videos"], [els.tabDownloads, "downloads"]]) {
    tab.setAttribute("aria-selected", String(next === name));
    tab.tabIndex = next === name ? 0 : -1;
  }
  paintHead();
  if (next !== before) {
    document.querySelector("main").scrollTop = 0; // each view opens at its top
    const panel = isSet ? els.panelSettings : next === "downloads" ? els.panelDownloads : els.panelVideos;
    panelIn(panel, isSet ? { dy: 14 } : before === "settings" ? { dy: -8 } : { dx: ORDER[next] > ORDER[before] ? 18 : -18 });
  }
  if (next === "downloads") loadJobs();
  schedule();
}

// ---- This page -------------------------------------------------------
// Decides which cards show (the same video reaches us several ways), where each sits, and the counts.
function arrange() {
  const entries = lastCards.map((c) => videoCards.get(c.id)?.entry()).filter(Boolean);
  const shown = visibleCardIds(entries);
  let main = 0, minor = 0;
  for (const card of lastCards) {
    const made = videoCards.get(card.id);
    if (!made) continue;
    const visible = shown.has(card.id);
    made.el.hidden = !visible;
    // The main video(s) sit on top. Small side videos wait in a closed group below.
    const home = card.role === "minor" ? els.minorList : els.videoList;
    if (made.el.parentNode !== home) home.append(made.el);
    if (visible) { if (card.role === "minor") minor++; else main++; }
  }
  counts.videos = main;
  counts.minors = minor;
  els.minorBox.hidden = !minor;
  els.minorSum.textContent = `${minor} small video${minor === 1 ? "" : "s"} (side or preview)`;
  paintHead();
  els.videoEmpty.replaceChildren();
  if (!main && !minor) renderEmpty(els.videoEmpty, { supported: lastSupported, blocked: lastBlocked, onRescan: sync });
}

async function loadVideos() {
  let res;
  try {
    res = await send("cards", { tabId });
  } catch (e) {
    for (const c of videoCards.values()) c.destroy();
    videoCards.clear();
    els.videoList.replaceChildren();
    els.minorList.replaceChildren();
    els.videoEmpty.replaceChildren(emptyState({ ico: "alert", title: "Could not look at this page", text: e.message,
      action: button("Try again", { cls: "btn small", onclick: loadVideos }) }));
    return;
  }
  const ids = new Set(res.cards.map((c) => c.id));
  for (const [id, c] of videoCards) if (!ids.has(id)) { c.destroy(); leave(c.el); videoCards.delete(id); }
  for (const card of res.cards) {
    const made = videoCards.get(card.id);
    if (made) made.update(card);
    else {
      const fresh = createCard(card, settings, () => loadJobs(), arrange, () => show("downloads"));
      fresh.setJob(savingJobs.get(card.url));
      enter(fresh.el, videoCards.size);
      videoCards.set(card.id, fresh);
    }
  }
  lastCards = res.cards;
  lastSupported = res.supported;
  lastBlocked = !!res.blocked;
  arrange();
}

// Reload: look at the page again now, and retry cards whose lookup failed. The icon turns and the list softens
// only while this runs after a press, never during the quiet background refresh. It always shows for a moment,
// so a fast answer still reads as "done" and not as "nothing happened".
const RELOAD_MIN_MS = 650;
async function sync() {
  if (els.syncBtn.classList.contains("spin")) return;
  els.syncBtn.classList.add("spin");
  els.panelVideos.classList.add("refreshing");
  for (const made of videoCards.values()) made.recheck?.();
  const floor = new Promise((r) => setTimeout(r, RELOAD_MIN_MS));
  await Promise.all([loadVideos(), loadJobs(), floor]);
  els.syncBtn.classList.remove("spin");
  els.panelVideos.classList.remove("refreshing");
  toast(counts.videos ? `Found ${counts.videos} video${counts.videos === 1 ? "" : "s"}` : "No videos found yet");
}
els.syncBtn.addEventListener("click", sync);

async function checkHelper() {
  try {
    await send("hello");
    els.banner.replaceChildren();
  } catch (e) {
    if (e.code === "timeout" || e.code === "helper_closed") {
      els.banner.replaceChildren(h("div", { class: "banner", role: "alert" },
        h("h2", { text: "Helper is slow to start" }),
        h("p", { text: "The helper did not answer yet. Reopen this window in a moment." })));
      return;
    }
    els.banner.replaceChildren(h("div", { class: "banner", role: "alert" },
      h("h2", { text: "Helper program not found" }),
      h("p", { text: "Saving needs a small helper on this Mac. In Terminal, go to the All Vid Save project folder and run this once, then reopen this window:" }),
      h("code", { text: "bash helper/install_helper.sh" })));
  }
}

// ---- Downloads -------------------------------------------------------
async function loadJobs() {
  let jobs = [];
  try { jobs = await send("jobs"); } catch (e) { toast(e.message); return; }
  savingJobs.clear();
  for (const j of jobs) if (ACTIVE.has(j.state) && !savingJobs.has(j.url)) savingJobs.set(j.url, j);
  for (const c of videoCards.values()) c.setJob(savingJobs.get(c.url()));
  const active = jobs.filter((j) => !FINISHED.has(j.state)).length;
  counts.running = active;
  counts.jobs = jobs.length;
  paintHead();
  els.count.hidden = !active;
  els.count.textContent = String(active);
  const ids = new Set(jobs.map((j) => j.id));
  let gone = 0;
  for (const [id, c] of jobCards) if (!ids.has(id)) { leave(c.el, { delay: gone++ * 40 }); jobCards.delete(id); }
  let prev = null;
  for (const j of jobs) {
    let c = jobCards.get(j.id);
    if (c) c.update(j);
    else { c = jobCard(j, loadJobs); enter(c.el, jobCards.size); jobCards.set(j.id, c); }
    if (prev ? prev.nextSibling !== c.el : els.jobList.firstChild !== c.el) els.jobList.insertBefore(c.el, prev ? prev.nextSibling : els.jobList.firstChild);
    prev = c.el;
  }
  els.jobEmpty.replaceChildren(...(jobs.length ? (jobs.some((j) => FINISHED.has(j.state)) ? [h("div", { class: "foot" }, clearButton(loadJobs))] : []) : [jobsEmpty()]));
}

function schedule() {
  clearTimeout(pollTimer);
  if (view === "settings") return;
  pollTimer = setTimeout(async () => {
    if (view === "downloads") await loadJobs(); else { await loadJobs(); await loadVideos(); }
    schedule();
  }, view === "downloads" ? 700 : 2500);
}

// ---- Tabs and keyboard ---------------------------------------------------
els.tabVideos.addEventListener("click", () => show("videos"));
els.tabDownloads.addEventListener("click", () => show("downloads"));
els.tabs.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const next = view === "videos" ? "downloads" : "videos";
  show(next);
  (next === "videos" ? els.tabVideos : els.tabDownloads).focus();
  e.preventDefault();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && view === "settings" && !document.querySelector(".dd-menu:not(.closing)")) show("videos");
});
els.settingsBtn.addEventListener("click", () => {
  if (view === "settings") return show("videos");
  renderSettings(els.panelSettings, settings, { onChange: (s) => (settings = s), onClose: () => show("videos") });
  show("settings");
});

// ---- Start -------------------------------------------------------------
(async function init() {
  paintHead();
  try {
    settings = await send("settings");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id ?? null;
    if (tabId == null) throw new Error("No tab is open.");
  } catch (e) {
    els.videoEmpty.replaceChildren(emptyState({ ico: "alert", title: "Something went wrong", text: e.message }));
    return;
  }
  checkHelper();
  await Promise.all([loadVideos(), loadJobs()]);
  schedule();
})();
