// "Downloads" tab: progress, play, show in folder, cancel, retry.
import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { formatBytes } from "../src/media.js";
import { fraction, formatSpeed, formatEta, FINISHED } from "../src/jobs-model.js";

const LABEL = { queued: "Waiting", running: "Downloading", converting: "Converting", done: "Saved", error: "Failed", cancelled: "Cancelled" };

function modeText(j) {
  const kind = j.mode === "video" ? "MP4" : j.mode.toUpperCase();
  const isVideo = j.mode === "video" || j.mode === "mkv";
  return isVideo ? [kind, j.height ? j.height + "p" : ""].filter(Boolean).join(" ") : kind;
}

// "3 of 12" while a playlist runs; "12 videos" once saved
const place = (j) => (j.playlist && j.count ? (j.state === "done" ? `${j.count} videos` : `${j.index || 1} of ${j.count}`) : "");

function line(j) {
  const f = fraction(j);
  if (j.state === "running") {
    return [place(j), formatBytes(j.total), formatSpeed(j.speed), formatEta(j.eta)].filter(Boolean).join(" · ") || (f == null ? "Downloading" : "");
  }
  if (j.state === "done") return ["Saved", place(j), formatBytes(j.size), modeText(j)].filter(Boolean).join(" · ");
  if (j.state === "error") return j.error?.message || "The download failed.";
  return LABEL[j.state] + " · " + modeText(j);
}

// The round icon tells the kind (video, audio, playlist). Its colour tells the state, set in the style sheet.
const iconOf = (j) => (j.playlist ? "list" : j.mode === "mp3" || j.mode === "m4a" ? "music" : "film");

export function jobCard(j, refresh) {
  const act = async (type) => {
    try { await send(type, { id: j.id }); } catch (e) { toast(e.message); }
    refresh();
  };
  const badge = h("div", { class: "badge" }, icon(iconOf(j)));
  const title = h("p", { class: "title", text: j.title });
  const meta = h("p", { class: "meta" });
  const pct = h("span", { class: "pct" });
  const fill = h("i");
  const bar = h("div", { class: "bar", role: "progressbar", "aria-label": "Progress of " + j.title }, fill);
  const actions = h("div", { class: "controls" });
  const root = h("article", { class: "card job", "data-id": j.id },
    h("div", { class: "row" }, badge, h("div", { class: "grow" }, title, meta), pct), bar, actions);

  let shownState = null;
  function draw(job) {
    j = job;
    const f = fraction(j);
    meta.textContent = line(j);
    meta.className = "meta" + (j.state === "error" ? " err" : j.state === "done" ? " ok" : "");
    pct.textContent = j.state === "running" && f != null ? Math.round(f * 100) + "%" : "";
    root.dataset.state = j.state;
    bar.hidden = FINISHED.has(j.state);
    bar.classList.toggle("busy", !FINISHED.has(j.state) && (f == null || j.state === "converting"));
    fill.style.width = f == null ? "" : Math.round(f * 100) + "%";
    if (f != null) bar.setAttribute("aria-valuenow", String(Math.round(f * 100)));
    else bar.removeAttribute("aria-valuenow");
    // The buttons only change when the state does. Rebuilding them on every update would swallow hover and clicks.
    if (shownState === j.state) return;
    shownState = j.state;
    actions.replaceChildren();
    if (j.state === "done") {
      actions.append(
        button("Play", { ico: "play", cls: "btn small", onclick: () => act("open") }),
        button("Show in folder", { ico: "folder", cls: "btn small ghost", onclick: () => act("reveal") }),
        button("", { ico: "x", cls: "icon-btn", title: "Remove from list", onclick: () => act("remove") }));
    } else if (j.state === "error" || j.state === "cancelled") {
      actions.append(
        button("Try again", { ico: "retry", cls: "btn small", onclick: () => act("retry") }),
        button("", { ico: "x", cls: "icon-btn", title: "Remove from list", onclick: () => act("remove") }));
    } else {
      actions.append(button("Cancel", { ico: "x", cls: "btn small ghost", onclick: () => act("cancel") }));
    }
  }
  draw(j);
  return { el: root, update: draw };
}

export function jobsEmpty() {
  return emptyState({ ico: "download", title: "Nothing saved yet",
    text: "Videos you save show up here with their progress. Files go to your Downloads folder." });
}

export function clearButton(onDone) {
  return button("Clear finished", { cls: "btn small ghost", onclick: async () => {
    try { await send("clear"); } catch (e) { toast(e.message); }
    onDone();
  } });
}
