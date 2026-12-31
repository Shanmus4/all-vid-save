// "This page" tab: one card per video found on the open page.
import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { formatBytes, formatDuration, isHttp } from "../src/media.js";
import { pickHeight } from "../src/settings.js";
import { createQueue } from "../src/queue.js";
import { attachPreview } from "./preview.js";

const BLOCKING = { drm: 1, login: 1, live: 1, playlist: 1 };
const KIND_LABEL = { hls: "Stream", dash: "Stream", file: "Video file", audio: "Audio file", page: "Video on this page" };
const FORMATS = [["video", "Video"], ["mp3", "MP3"], ["m4a", "M4A"]];

// Look up details two at a time so a page with many videos does not start many programs at once.
const probes = createQueue(2, ({ card, cb }) =>
  send("probe", { url: card.url, referer: card.referer }).then((info) => cb(info, null), (err) => cb(null, err)));

// What decides whether a card needs redrawing. A grabbed still changes every scan, so it counts once.
const signature = (c) => [c.url, c.kind, c.size, c.duration, c.title, c.role, c.twinOf, c.poster && c.poster.startsWith("data:") ? "still" : c.poster].join("|");

export function createCard(card, settings, onAdded, onChange) {
  const state = { card, info: null, err: null, mode: settings.format, height: null, busy: false };
  const pic = h("div", { class: "pic" }, icon("film"));
  const dur = h("span", { class: "dur", hidden: true });
  const hint = h("span", { class: "hint", "aria-hidden": "true" });
  const thumb = h("div", { class: "thumb" }, pic, dur, hint);
  const title = h("p", { class: "title" });
  const meta = h("p", { class: "meta" });
  const controls = h("div", { class: "controls" });
  const root = h("article", { class: "card" }, h("div", { class: "row" }, thumb, h("div", { class: "grow" }, title, meta)), controls);
  attachPreview(thumb, () => state.card, send);

  const setPic = (url) => {
    // keep the first picture: grabbed stills differ on every scan and would flicker
    if (!url || pic.dataset.src || (url.startsWith("data:") && pic.dataset.src)) return;
    pic.dataset.src = url;
    pic.style.backgroundImage = `url("${url.replace(/["\\\n\r()]/g, encodeURIComponent)}")`;
    pic.replaceChildren();
  };
  // Last resort when nothing gave a picture: the first frame of the file itself (plain files only).
  const frameFromFile = (url) => {
    if (pic.dataset.src || pic.dataset.file === url) return;
    pic.dataset.file = url;
    const v = h("video", { muted: true, preload: "metadata", playsinline: true, "aria-hidden": "true", class: "pic-video" });
    v.muted = true;
    v.addEventListener("loadeddata", () => { if (!pic.dataset.src) pic.replaceChildren(v); }, { once: true });
    v.src = url + (url.includes("#") ? "" : "#t=0.5");
  };

  function draw() {
    const { card: c, info } = state;
    // The helper reports DRM and live streams as flags on a successful lookup: treat them like errors.
    const err = state.err
      || (info?.drm ? { code: "drm", message: "This video is copy protected (DRM). All Vid Save cannot save it." }
        : info?.is_live ? { code: "live", message: "This is a live stream. It can be saved after it ends." } : null);
    title.textContent = (info?.title && c.kind === "page" ? info.title : c.title) || "video";
    setPic(c.poster || info?.thumbnail);
    if (c.kind === "file" && isHttp(c.url) && !c.poster && !info?.thumbnail) frameFromFile(c.url);
    thumb.classList.toggle("audio", c.kind === "audio");
    const seconds = formatDuration(info?.duration ?? c.duration);
    dur.textContent = seconds;
    dur.hidden = !seconds;
    const best = info?.heights?.[0];
    const size = formatBytes(c.size || best?.size);
    meta.className = "meta";
    if (err && BLOCKING[err.code]) { meta.textContent = err.message; meta.classList.add("err"); }
    else meta.textContent = [size, KIND_LABEL[c.kind] || "Video"].filter(Boolean).join(" · ");

    controls.replaceChildren();
    if (err && BLOCKING[err.code]) return;
    const audioOnly = info && info.has_video === false;
    const noAudio = info && info.has_audio === false;
    if (audioOnly && state.mode === "video") state.mode = "mp3";
    if (noAudio && state.mode !== "video") state.mode = "video";

    const fmt = h("select", { class: "select fmt", "aria-label": "Save as", onchange: () => { state.mode = fmt.value; draw(); } },
      ...FORMATS.map(([v, label]) => h("option", { value: v, text: label, selected: state.mode === v,
        disabled: (v === "video" && audioOnly) || (v !== "video" && noAudio) })));
    controls.append(fmt);

    if (state.mode === "video") {
      if (!info && !err) controls.append(h("div", { class: "skeleton", "aria-label": "Checking qualities" }));
      else controls.append(qualitySelect());
    } else controls.append(h("span", { class: "spacer" }));
    controls.append(button(state.busy ? "Adding" : "Save", {
      cls: state.busy ? "btn save busy" : "btn save", ico: state.busy ? null : "download", disabled: state.busy, onclick: save, title: "Save this video",
    }));
    if (err && !BLOCKING[err.code]) {
      const retry = button("Check again", { cls: "link", onclick: () => { state.err = null; draw(); startProbe(true); } });
      controls.append(h("p", { class: "meta err note" }, `Could not read the details (${err.message}) `, retry));
    }
  }

  function qualitySelect() {
    const hs = state.info?.heights || [];
    const sel = h("select", { class: "select quality", "aria-label": "Quality", onchange: () => { state.height = sel.value ? Number(sel.value) : null; } });
    if (!hs.length) {
      sel.append(h("option", { value: "", text: "Original quality" }));
      sel.disabled = true;
      return sel;
    }
    if (state.height == null) state.height = pickHeight(hs, settings.quality);
    for (const q of hs) {
      const bits = [q.h + "p", q.size ? formatBytes(q.size) : ""].filter(Boolean);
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
      onChange?.();
    } }, front);
  }

  draw();
  startProbe();
  return {
    el: root,
    // The page is scanned every few seconds. Redrawing a card that did not change would close its open menus.
    update(next) { if (signature(next) === signature(state.card)) return; state.card = next; draw(); },
    entry: () => ({ id: state.card.id, source: state.card.source, kind: state.card.kind, duration: state.card.duration,
      info: state.info, failed: !!state.err, twinOf: state.card.twinOf }),
  };
}

export function renderEmpty(el, { supported, onRescan }) {
  el.replaceChildren(supported
    ? emptyState({ ico: "search", title: "No videos found yet",
        text: "Press play on the video, then check again. Some sites only show their video after it starts.",
        action: button("Check again", { cls: "btn small", onclick: onRescan }) })
    : emptyState({ ico: "film", title: "Open a web page",
        text: "All Vid Save looks for videos on normal web pages. This page has none to look at." }));
}
