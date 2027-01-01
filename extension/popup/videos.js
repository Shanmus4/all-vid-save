// "This page" tab: one card per video found on the open page.
import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { loadFolder, folderAccess, allowFolder } from "../src/folder.js";
import { formatBytes, formatDuration, isHttp, betterTitle, tagOf, kindOf, kindWord, siteFormat } from "../src/media.js";
import { EDITION } from "../src/edition.js";
import { pickHeight } from "../src/settings.js";
import { createQueue } from "../src/queue.js";
import { attachPreview } from "./preview.js";
import { dropdown, closeMenus } from "./menu.js";

const BLOCKING = { drm: 1, login: 1, live: 1 };
const DRM_TEXT = "This video is copy protected (DRM). All Vid Save cannot save it.";
const FORMATS = [["video", "MP4"], ["mkv", "MKV"], ["mp3", "MP3"], ["m4a", "M4A"]];
const DEFAULT_VALUE = "default";
const VIDEO_MODES = ["video", "mkv"];
const isYouTube = (u) => /^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be)\//i.test(u || "");

// Look up details two at a time so a page with many videos does not start many programs at once.
// A card that was removed before its turn comes up is skipped, so a page that changes fast does not queue dead work.
const probes = createQueue(2, ({ card, cb, dead }) => dead()
  ? undefined
  : send("probe", { url: card.url, referer: card.referer, kind: card.kind, mime: card.mime, size: card.size, duration: card.duration }).then((info) => cb(info, null), (err) => cb(null, err)));

// What decides whether a card needs redrawing. A grabbed still changes every scan, so it counts once.
const signature = (c) => [c.url, c.kind, c.size, c.duration, c.title, c.role, c.twinOf, c.poster && c.poster.startsWith("data:") ? "still" : c.poster, c.embed, c.drm].join("|");

const SAVING_LABEL = { queued: "Waiting", running: "Saving", converting: "Converting", paused: "Paused" };

// Size of what will be saved, for the chosen format and quality. A leading "~" marks a guess from bitrate and length.
function sizeFor({ card, info, mode, height }) {
  if (info?.playlist) return "";
  const video = VIDEO_MODES.includes(mode);
  const word = kindWord(kindOf(info, height, mode));
  const tail = word ? " · " + word : ""; // every size says what it is: original, repacked or converted
  if (video) {
    const q = info?.heights?.find((x) => x.h === height) || info?.heights?.[0];
    const n = q?.sizes?.[mode] ?? q?.size ?? card.size;
    return n ? ((mode === "mkv" ? q?.estMkv : q?.est) ? "~" : "") + formatBytes(n) + tail : "";
  }
  const n = info?.audio_sizes?.[mode];
  return n ? (mode === "mp3" ? "~" : "") + formatBytes(n) + tail : "";
}

export function createCard(card, settings, onAdded, onChange, onOpenDownloads) {
  // "def" = follow the default (the Settings choice; "Same as the website" is worked out once the lookup answers, until then MP4 shows).
  // Picking a format by hand turns it off; picking "Default" in the list turns it back on.
  const state = { card, info: null, err: null, mode: "video", def: true, height: null, busy: false, job: null };
  const defaultMode = () => (settings.format !== "auto" ? settings.format : state.info?.heights?.length && !state.err ? siteFormat(state.info, state.height) : "video");
  const pic = h("div", { class: "pic" }, icon("film"));
  const dur = h("span", { class: "dur", hidden: true });
  const hint = h("span", { class: "hint", "aria-hidden": "true" });
  const thumb = h("div", { class: "thumb" }, pic, dur, hint);
  const kind = h("span", { class: "kind", "aria-hidden": "true" });
  const title = h("p", { class: "title" });
  const tag = h("span", { class: "tag" });
  const size = h("span", { class: "size" });
  const meta = h("p", { class: "meta" }, tag, size);
  const controls = h("div", { class: "controls" });
  const root = h("article", { class: "card" }, kind, h("div", { class: "row" }, thumb, h("div", { class: "grow" }, title, meta)), controls);
  const preview = attachPreview(root, thumb, () => state.card, send);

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

  let savingText = null;
  const paintSaving = () => {
    const j = state.job;
    if (!savingText || !j) return;
    const f = j.total ? Math.min(100, Math.round((j.done / j.total) * 100)) : null;
    const list = j.playlist && j.count ? ` ${(j.items || []).filter((x) => x.state === "done").length} of ${j.count}` : "";
    savingText.textContent = (SAVING_LABEL[j.state] || "Saving") + (j.state === "paused" || list ? list : f != null && j.state === "running" ? ` ${f}%` : "");
  };

  function draw() {
    const { card: c, info } = state;
    // The helper reports DRM and live streams as flags on a successful lookup: treat them like errors.
    const err = state.err
      || (c.drm || info?.drm ? { code: "drm", message: DRM_TEXT }
        : info?.is_live ? { code: "live", message: "This is a live stream. It can be saved after it ends." } : null);
    const isList = !!info?.playlist || c.kind === "playlist";
    closeMenus(root); // an open list would point at a button that is about to be rebuilt
    root.classList.toggle("playlist", isList);
    // top right: what this card is. A video, a playlist and a sound each have their own mark.
    const sort = isList ? "list" : c.kind === "audio" || (info && info.has_video === false) ? "music" : "film";
    if (kind.dataset.sort !== sort) { kind.dataset.sort = sort; kind.replaceChildren(icon(sort)); kind.title = { list: "Playlist", music: "Sound only", film: "Video" }[sort]; }
    title.textContent = isList ? (info?.title || "Playlist") : betterTitle(c.title, info?.title);
    if (isList && !pic.dataset.src && !pic.dataset.list) { pic.dataset.list = "1"; pic.replaceChildren(icon("list")); }
    setPic(c.poster || info?.thumbnail);
    if (c.kind === "file" && isHttp(c.url) && !c.poster && !info?.thumbnail) frameFromFile(c.url);
    thumb.classList.toggle("audio", c.kind === "audio");
    const seconds = isList ? (info ? `${info.count} videos` : "") : formatDuration(info?.duration ?? c.duration);
    dur.textContent = seconds;
    dur.hidden = !seconds;
    if (info?.heights?.length && state.height == null) state.height = pickHeight(info.heights, settings.quality); // before the size is read
    if (state.def) state.mode = defaultMode();
    const bytes = isList ? (info?.total_duration ? formatDuration(info.total_duration) + " in all" : "") : sizeFor(state);
    tag.textContent = tagOf({ kind: c.kind, url: c.url, mime: c.mime, embed: c.embed, info });
    tag.dataset.tag = tag.textContent.toLowerCase();
    size.textContent = bytes;
    meta.className = "meta";
    if (err && BLOCKING[err.code]) { meta.replaceChildren(err.message); meta.classList.add("err"); }
    else if (!meta.contains(tag)) meta.replaceChildren(tag, size);

    controls.replaceChildren();
    if (err && BLOCKING[err.code]) return;
    // This very video is being saved: say so, so it is not saved twice. Pressing it opens Downloads.
    const job = state.job;
    if (job && SAVING_LABEL[job.state]) {
      savingText = h("span", { class: "saving-text" });
      const pill = h("button", { type: "button", class: "saving", "data-state": job.state, title: "Open Downloads", onclick: () => onOpenDownloads?.() },
        h("span", { class: "saving-dot", "aria-hidden": "true" }), savingText, icon("chevron"));
      controls.append(pill);
      paintSaving();
      return;
    }
    savingText = null;
    const audioOnly = info && info.has_video === false;
    const noAudio = info && info.has_audio === false;
    if (audioOnly && VIDEO_MODES.includes(state.mode)) state.mode = "mp3";
    if (noAudio && !VIDEO_MODES.includes(state.mode)) state.mode = "video";

    const blocked = (value) => (VIDEO_MODES.includes(value) && audioOnly) || (!VIDEO_MODES.includes(value) && noAudio);
    const labelOf = (value) => (FORMATS.find(([v]) => v === value) || [])[1] || "";
    const fmt = dropdown({ cls: "fmt", label: "Save as", value: state.def ? DEFAULT_VALUE : state.mode,
      onChange: (v) => { state.def = v === DEFAULT_VALUE; if (!state.def) state.mode = v; draw(); },
      options: [{ value: DEFAULT_VALUE, label: "Default · " + labelOf(state.mode), short: labelOf(state.mode) }, ...FORMATS.map(([value, label]) => ({ value, label, disabled: blocked(value) }))] });
    controls.append(fmt.el);

    if (isList) {
      controls.append(h("span", { class: "spacer" }));
    } else if (VIDEO_MODES.includes(state.mode)) {
      if (!info && !err) controls.append(h("div", { class: "skeleton", "aria-label": "Checking qualities" }));
      else controls.append(qualitySelect());
    } else controls.append(h("span", { class: "spacer" }));
    controls.append(button(state.busy ? "Adding" : isList ? "Save all" : "Save", {
      cls: state.busy ? "btn save busy" : "btn save", ico: state.busy ? null : "download", disabled: state.busy, onclick: save,
      title: isList ? `Save all ${info?.count || ""} videos in this playlist`.replace("  ", " ") : "Save this video",
    }));
    if (err && !BLOCKING[err.code]) {
      const retry = button("Check again", { cls: "link", onclick: () => { state.err = null; draw(); startProbe(true); } });
      const calm = err.code === "botcheck" || err.code === "cookies" || err.code === "no_helper"; // not the video's fault: say so, and keep Save available
      const ytHint = !EDITION.store && err.code === "botcheck" && isYouTube(state.card.url) && !settings.ytCookies ? "For YouTube you can turn on \"Use my Chrome sign-in for YouTube\" in Settings. " : "";
      controls.append(h("p", { class: calm ? "meta note" : "meta err note" }, calm ? `${err.message} ${ytHint}` : `Could not read the details (${err.message}) `, retry));
    }
  }

  function qualitySelect() {
    const hs = state.info?.heights || [];
    if (!hs.length) return dropdown({ cls: "quality", label: "Quality", value: "", options: [{ value: "", label: "Original quality" }], disabled: true }).el;
    if (state.height == null) state.height = pickHeight(hs, settings.quality);
    return dropdown({ cls: "quality", label: "Quality", value: state.height,
      options: hs.map((q) => {
        const n = q.sizes?.[state.mode] ?? q.size;
        const word = kindWord(q.kinds?.[state.mode]);
        return { value: q.h, label: q.h + "p", hint: n ? ((state.mode === "mkv" ? q.estMkv : q.est) ? "~" : "") + formatBytes(n) + (word ? "\n" + word : "") : "" };
      }),
      onChange: (v) => { state.height = Number(v); draw(); } }).el;
  }

  // Saving is a click, so it is the moment Chrome may ask again for the folder that was picked earlier (it forgets after a restart).
  async function wakeFolder() {
    const root = await loadFolder();
    if (!root) return;
    await send("holdFolder").catch(() => {}); // the saver page opens the same folder first, so Chrome keeps the permission after this popup closes
    if ((await folderAccess(root)) !== "granted") await allowFolder(root);
  }

  async function save() {
    if (state.busy || state.dead) return;
    state.busy = true; draw();
    try {
      await wakeFolder();
      const isList = !!state.info?.playlist;
      const wantsVideo = VIDEO_MODES.includes(state.mode);
      // a playlist has no quality list: use the saved default (0 = best), so every item gets the same rule
      const height = isList ? (wantsVideo ? settings.quality || null : null)
        : wantsVideo ? state.height ?? (state.info ? undefined : settings.quality || null) : null;
      const item = { ...state.card, title: isList ? state.info.title : betterTitle(state.card.title, state.info?.title) };
      const res = await send("download", { item, mode: state.mode, height: height ?? undefined, info: state.info, playlist: isList });
      toast(res.duplicate ? "Already in Downloads" : "Added to Downloads");
      onAdded?.();
    } catch (e) {
      toast(e.message);
    } finally {
      state.busy = false; draw();
    }
  }

  function startProbe(front) {
    if (state.card.drm) return; // the page already says the player is locked: no need to ask yt-dlp
    probes.add({ card: state.card, dead: () => state.dead, cb: (info, err) => {
      if (state.dead) return;
      if (info) state.info = info; else state.err = err;
      draw();
      onChange?.();
    } }, front);
  }

  draw();
  startProbe();
  return {
    el: root,
    // The card left the page (reload, new video): stop its preview, close its menus, and ignore late answers.
    destroy() { state.dead = true; preview.stop(); closeMenus(root); },
    // Sync asks again for a card whose lookup failed, so a page that was not ready gets a second chance.
    recheck() { if (state.err) { state.err = null; draw(); startProbe(true); } },
    // The page is scanned every few seconds. Redrawing a card that did not change would close its open menus.
    url: () => state.card.url,
    // The Downloads list changed: this card's own job (if any) decides whether the card says "Saving".
    setJob(job) {
      const was = state.job, same = was && job && was.id === job.id && was.state === job.state;
      state.job = job || null;
      if (same || (!was && !job)) return paintSaving();
      draw();
    },
    update(next) { if (signature(next) === signature(state.card)) return; state.card = next; draw(); },
    entry: () => ({ id: state.card.id, source: state.card.source, kind: state.card.kind, duration: state.card.duration,
      info: state.info, failed: !!state.err, twinOf: state.card.twinOf }),
  };
}

export function renderEmpty(el, { supported, blocked, onRescan }) {
  if (blocked) return el.replaceChildren(emptyState({ ico: "empty", plain: true, title: "YouTube is not supported",
    text: "This version of All Vid Save does not work with YouTube, because the Chrome Web Store does not allow it. Other sites work as usual." }));
  el.replaceChildren(supported
    ? emptyState({ ico: "empty", plain: true, title: "No videos found yet",
        text: "Press play on the video, then reload. Some sites only show their video after it starts.",
        action: button("Reload", { cls: "btn small", ico: "sync", onclick: onRescan }) })
    : emptyState({ ico: "empty", plain: true, title: "Open a web page",
        text: "All Vid Save looks for videos on normal web pages. This page has none to look at." }));
}
