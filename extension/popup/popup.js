import { h, button, emptyState, send, toast } from "./dom.js";
import { createCard, renderEmpty } from "./videos.js";
import { jobCard, jobsEmpty, clearButton } from "./jobs.js";
import { renderSettings } from "./settings-panel.js";
import { icon } from "./dom.js";
import { FINISHED } from "../src/jobs-model.js";
import { numerals } from "./numerals.js";

const $ = (id) => document.getElementById(id);
const els = {
  tabVideos: $("tab-videos"), tabDownloads: $("tab-downloads"), count: $("dl-count"),
  panelVideos: $("panel-videos"), panelDownloads: $("panel-downloads"), panelSettings: $("panel-settings"),
  banner: $("banner"), videoList: $("video-list"), videoEmpty: $("video-empty"),
  minorBox: $("minor-box"), minorSum: $("minor-sum"), minorList: $("minor-list"),
  hero: $("hero"), heroLabel: $("hero-label"), heroNum: $("hero-num"),
  jobList: $("job-list"), jobEmpty: $("job-empty"), settingsBtn: $("btn-settings"), tabs: $("tabs"),
};
els.settingsBtn.append(icon("sliders"));

// The big number in the header: videos found on this page, or downloads running.
const hero = { videos: 0, running: 0, shown: null };
function paintHero() {
  const downloads = view === "downloads";
  const n = downloads ? hero.running : hero.videos;
  const label = downloads ? (n === 1 ? "download\nrunning" : "downloads\nrunning") : (n === 1 ? "video on\nthis page" : "videos on\nthis page");
  els.hero.dataset.view = view;
  els.heroLabel.textContent = label.replace("\n", " ");
  const key = view + ":" + n;
  if (hero.shown === key) return;
  hero.shown = key;
  els.heroNum.replaceChildren(numerals(n));
}

let settings;
let tabId = null;
let view = "videos"; // videos | downloads | settings
const videoCards = new Map();
const jobCards = new Map();
let pollTimer = null;

function show(next) {
  view = next;
  const isSet = next === "settings";
  els.panelVideos.hidden = next !== "videos";
  els.panelDownloads.hidden = next !== "downloads";
  els.panelSettings.hidden = !isSet;
  els.tabs.hidden = isSet;
  paintHero();
  els.tabs.style.setProperty("--i", next === "downloads" ? "1" : "0");
  els.settingsBtn.setAttribute("aria-pressed", String(isSet));
  for (const [tab, name] of [[els.tabVideos, "videos"], [els.tabDownloads, "downloads"]]) {
    tab.setAttribute("aria-selected", String(next === name));
    tab.tabIndex = next === name ? 0 : -1;
  }
  if (next === "downloads") loadJobs();
  schedule();
}

// ---- This page -------------------------------------------------------
async function loadVideos() {
  let res;
  try {
    res = await send("cards", { tabId });
  } catch (e) {
    els.videoList.replaceChildren();
    els.videoEmpty.replaceChildren(emptyState({ ico: "alert", title: "Could not look at this page", text: e.message,
      action: button("Try again", { cls: "btn small", onclick: loadVideos }) }));
    return;
  }
  const ids = new Set(res.cards.map((c) => c.id));
  for (const [id, c] of videoCards) if (!ids.has(id)) { c.el.remove(); videoCards.delete(id); }
  for (const card of res.cards) {
    let made = videoCards.get(card.id);
    if (made) made.update(card);
    else {
      made = createCard(card, settings, () => loadJobs());
      made.el.style.setProperty("--n", Math.min(videoCards.size, 6));
      videoCards.set(card.id, made);
    }
    // The main video(s) sit on top. Small side videos wait in a closed group below.
    const home = card.role === "minor" ? els.minorList : els.videoList;
    if (made.el.parentNode !== home) home.append(made.el);
  }
  const minors = res.cards.filter((c) => c.role === "minor").length;
  els.minorBox.hidden = !minors;
  els.minorSum.textContent = `${minors} small video${minors === 1 ? "" : "s"} on this page (side or preview)`;
  hero.videos = res.cards.length;
  paintHero();
  els.videoEmpty.replaceChildren();
  if (!res.cards.length) renderEmpty(els.videoEmpty, { supported: res.supported, onRescan: loadVideos });
}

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
  const active = jobs.filter((j) => !FINISHED.has(j.state)).length;
  hero.running = active;
  paintHero();
  els.count.hidden = !active;
  els.count.textContent = String(active);
  const ids = new Set(jobs.map((j) => j.id));
  for (const [id, c] of jobCards) if (!ids.has(id)) { c.el.remove(); jobCards.delete(id); }
  let prev = null;
  for (const j of jobs) {
    let c = jobCards.get(j.id);
    if (c) c.update(j);
    else { c = jobCard(j, loadJobs); c.el.style.setProperty("--n", Math.min(jobCards.size, 6)); jobCards.set(j.id, c); }
    if (prev ? prev.nextSibling !== c.el : els.jobList.firstChild !== c.el) els.jobList.insertBefore(c.el, prev ? prev.nextSibling : els.jobList.firstChild);
    prev = c.el;
  }
  els.jobEmpty.replaceChildren(...(jobs.length ? (jobs.some((j) => FINISHED.has(j.state)) ? [h("div", { style: "margin-top:12px;text-align:center" }, clearButton(loadJobs))] : []) : [jobsEmpty()]));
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
els.settingsBtn.addEventListener("click", () => {
  if (view === "settings") return show("videos");
  renderSettings(els.panelSettings, settings, { onChange: (s) => (settings = s), onClose: () => show("videos") });
  show("settings");
});

// ---- Start -------------------------------------------------------------
(async function init() {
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
