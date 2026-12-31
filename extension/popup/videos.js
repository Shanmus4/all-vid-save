// "This page" tab: one card per video found on the open page.
import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { formatBytes, formatDuration, isHttp } from "../src/media.js";
import { pickHeight } from "../src/settings.js";
import { createQueue } from "../src/queue.js";

const BLOCKING = { drm: 1, login: 1, live: 1, playlist: 1 };
const KIND_LABEL = { hls: "Stream", dash: "Stream", file: "Video file", audio: "Audio file", page: "Video on this page" };

// Look up details two at a time so a page with many videos does not start many programs at once.
const probes = createQueue(2, ({ card, cb }) =>
  send("probe", { url: card.url, referer: card.referer }).then((info) => cb(info, null), (err) => cb(null, err)));

export function createCard(card, settings, onAdded) {
  const state = { card, info: null, err: null, mode: settings.format, height: null, busy: false };
  const thumb = h("div", { class: "thumb" }, icon("film"));
  const title = h("p", { class: "title" });
  const meta = h("p", { class: "meta" });
  const controls = h("div", { class: "controls" });
  const root = h("article", { class: "card" }, h("div", { class: "row" }, thumb, h("div", { class: "grow" }, title, meta)), controls);

  const setThumb = (url) => {
    if (!url || thumb.dataset.src === url) return;
    thumb.dataset.src = url;
    thumb.style.backgroundImage = `url("${url.replace(/["\\\n\r()]/g, encodeURIComponent)}")`;
    thumb.replaceChildren();
  };
  // Last resort when nothing gave a picture: show the first frame of the file itself. Plain files only
  // (streams cannot be shown this way). If the site blocks it, the film icon stays.
  const frameFromFile = (url) => {
    if (thumb.dataset.src || thumb.dataset.file === url) return;
    thumb.dataset.file = url;
    const v = h("video", { muted: true, preload: "metadata", playsinline: true, "aria-hidden": "true", class: "thumb-video" });
    v.muted = true;
    v.addEventListener("loadeddata", () => thumb.replaceChildren(v), { once: true });
    v.src = url + (url.includes("#") ? "" : "#t=0.5");
  };

  function draw() {
    const { card: c, info } = state;
    // The helper reports DRM and live streams as flags on a successful lookup: treat them like errors.
    const err = state.err
      || (info?.drm ? { code: "drm", message: "This video is copy protected (DRM). All Vid Save cannot save it." }
        : info?.is_live ? { code: "live", message: "This is a live stream. It can be saved after it ends." } : null);
    title.textContent = (info?.title && c.kind === "page" ? info.title : c.title) || "video";
    setThumb(c.poster || info?.thumbnail);
    if (c.kind === "file" && isHttp(c.url) && !c.poster && !info?.thumbnail) frameFromFile(c.url);
    const dur = formatDuration(info?.duration ?? c.duration);
    const best = info?.heights?.[0];
    const size = formatBytes(c.size || best?.size);
    const parts = [dur, size, KIND_LABEL[c.kind] || "Video"].filter(Boolean);
    meta.className = "meta";
    if (err && BLOCKING[err.code]) { meta.textContent = err.message; meta.classList.add("err"); }
    else meta.textContent = parts.join(" · ");

    controls.replaceChildren();
    if (err && BLOCKING[err.code]) return;
    const audioOnly = info && info.has_video === false;
    const noAudio = info && info.has_audio === false;
    if (audioOnly && state.mode === "video") state.mode = "mp3";
    if (noAudio && state.mode !== "video") state.mode = "video";

    const name = "fmt-" + c.id;
    const seg = h("div", { class: "seg", role: "radiogroup", "aria-label": "Save as" },
      ...[["video", "Video"], ["mp3", "MP3"], ["m4a", "M4A"]].map(([v, label]) => {
        const off = (v === "video" && audioOnly) || (v !== "video" && noAudio);
        const input = h("input", { type: "radio", name, value: v, checked: state.mode === v, disabled: off,
          onchange: () => { state.mode = v; draw(); } });
        return h("label", {}, input, h("span", { text: label }));
      }));
    controls.append(seg);

    if (state.mode === "video") {
      if (!info && !err) controls.append(h("div", { class: "skeleton", "aria-label": "Checking qualities" }));
      else controls.append(qualitySelect());
    }
    controls.append(button(state.busy ? "Adding" : "Save", {
      cls: state.busy ? "btn busy" : "btn", ico: state.busy ? null : "download", disabled: state.busy, onclick: save, title: "Save this video",
    }));
    if (err && !BLOCKING[err.code]) {
      const retry = button("Check again", { cls: "link", onclick: () => { state.err = null; draw(); startProbe(true); } });
      controls.append(h("p", { class: "meta err", style: "flex-basis:100%" }, `Could not read the details (${err.message}) `, retry));
    }
  }

  function qualitySelect() {
    const hs = state.info?.heights || [];
    const rec = pickHeight(hs, 1080);
    const sel = h("select", { class: "select", "aria-label": "Quality", onchange: () => { state.height = sel.value ? Number(sel.value) : null; } });
    if (!hs.length) {
      sel.append(h("option", { value: "", text: "Original quality" }));
      sel.disabled = true;
      return sel;
    }
    if (state.height == null) state.height = pickHeight(hs, settings.quality);
    for (const q of hs) {
      const bits = [q.h + "p", q.h === rec ? "Best" : "", q.size ? formatBytes(q.size) : ""].filter(Boolean);
      sel.append(h("option", { value: String(q.h), text: bits.join(" · "), selected: q.h === state.height }));
    }
    return sel;
  }

  async function save() {
    if (state.busy) return;
    state.busy = true; draw();
    try {
      const height = state.mode === "video" ? state.height ?? (state.info ? undefined : settings.quality || null) : null;
      const res = await send("download", { item: state.card, mode: state.mode, height: height ?? undefined, info: state.info });
      toast(res.duplicate ? "Already in Downloads" : "Added to Downloads");
      onAdded?.();
    } catch (e) {
      toast(e.message);
    } finally {
      state.busy = false; draw();
    }
  }

  function startProbe(front) {
    probes.add({ card: state.card, cb: (info, err) => {
      if (info) state.info = info; else state.err = err;
      draw();
    } }, front);
  }

  draw();
  startProbe();
  return { el: root, update(next) { state.card = next; draw(); } };
}

export function renderEmpty(el, { supported, onRescan }) {
  el.replaceChildren(supported
    ? emptyState({ ico: "search", title: "No videos found yet",
        text: "Press play on the video, then check again. Some sites only show their video after it starts.",
        action: button("Check again", { cls: "btn small", onclick: onRescan }) })
    : emptyState({ ico: "film", title: "Open a web page",
        text: "All Vid Save looks for videos on normal web pages. This page has none to look at." }));
}
