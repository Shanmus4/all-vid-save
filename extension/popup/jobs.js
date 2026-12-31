// "Downloads" tab: progress, play, show in folder, cancel, retry.
// A card never changes size while numbers tick: the numbers sit in fixed one-line slots (no wrapping, right side
// pinned), so a speed of "9.9 MB/s" turning into "13.0 MB/s" moves nothing.
// A playlist card shows the whole list's bar, the video being saved now with its own bar, and the ones already saved.
import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { formatBytes } from "../src/media.js";
import { fraction, overall, formatSpeed, formatEta, FINISHED } from "../src/jobs-model.js";
import { pulse } from "./motion.js";

const LABEL = { queued: "Waiting", running: "Downloading", converting: "Converting", done: "Saved", error: "Failed", cancelled: "Cancelled" };

function modeText(j) {
  const kind = j.mode === "video" ? "MP4" : j.mode.toUpperCase();
  const isVideo = j.mode === "video" || j.mode === "mkv";
  return isVideo ? [kind, j.height ? j.height + "p" : ""].filter(Boolean).join(" ") : kind;
}

const videos = (n) => `${n} video${n === 1 ? "" : "s"}`;

// The line under the title: the state, or the final result. Changes only when the state does.
function line(j) {
  if (j.state === "done") return ["Saved", j.playlist && j.count ? videos(j.count) : "", formatBytes(j.size), modeText(j)].filter(Boolean).join(" · ");
  if (j.state === "error") return j.error?.message || "The download failed.";
  // a playlist says where it is instead of the state word (its bar and the card below already say it is running)
  if (j.playlist && j.count && (j.state === "running" || j.state === "converting")) return [`Video ${j.index || 1} of ${j.count}`, modeText(j)].join(" · ");
  return [LABEL[j.state], modeText(j)].filter(Boolean).join(" · ");
}

// Numbers for one file: "827 MB of 3.1 GB" and "13.0 MB/s · 46 s left".
function figures(j) {
  if (j.state === "running" || j.state === "converting") {
    const left = j.total ? `${formatBytes(j.done)} of ${formatBytes(j.total)}` : j.done ? formatBytes(j.done) : "";
    return [j.state === "converting" ? "Finishing the file" : left, j.state === "running" ? [formatSpeed(j.speed), formatEta(j.eta)].filter(Boolean).join(" · ") : ""];
  }
  return ["", ""];
}

// The round icon tells the kind (video, audio, playlist). Its colour tells the state, set in the style sheet.
const iconOf = (j) => (j.playlist ? "list" : j.mode === "mp3" || j.mode === "m4a" ? "music" : "film");

const slots = () => {
  const l = h("span", { class: "l" }), r = h("span", { class: "r" });
  return { el: h("div", { class: "stats" }, l, r), set(a, b) { if (l.textContent !== a) l.textContent = a; if (r.textContent !== b) r.textContent = b; } };
};
const barOf = (label, cls = "bar") => {
  const fill = h("i");
  const el = h("div", { class: cls, role: "progressbar", "aria-label": label }, fill);
  return { el, fill, set(f, busy) {
    el.classList.toggle("busy", busy);
    fill.style.width = f == null ? "" : Math.round(f * 100) + "%";
    if (f != null) el.setAttribute("aria-valuenow", String(Math.round(f * 100))); else el.removeAttribute("aria-valuenow");
  } };
};

export function jobCard(j, refresh) {
  const act = async (type) => {
    try { await send(type, { id: j.id }); } catch (e) { toast(e.message); }
    refresh();
  };
  const badge = h("div", { class: "badge" }, icon(iconOf(j)));
  const title = h("p", { class: "title", text: j.title });
  const meta = h("p", { class: "meta" });
  const pct = h("span", { class: "pct" });
  const main = barOf("Progress of " + j.title);
  const mainStats = slots();
  const actions = h("div", { class: "controls" });

  // playlist only: the video being saved now, and the ones already saved
  const nowTitle = h("p", { class: "now-title" });
  const nowBar = barOf("Progress of the current video", "bar thin");
  const nowStats = slots();
  const now = h("div", { class: "now", hidden: true }, nowTitle, nowBar.el, nowStats.el);
  const doneCount = h("span", { class: "n" });
  const doneList = h("ol", { class: "done-list" });
  const done = h("details", { class: "done-box", hidden: true }, h("summary", {}, icon("chevron"), h("span", { text: "Saved so far " }), doneCount), doneList);
  const shownItems = new Set();

  const root = h("article", { class: "card job", "data-id": j.id },
    h("div", { class: "row" }, badge, h("div", { class: "grow" }, title, meta), pct), main.el, mainStats.el, now, done, actions);

  let shownState = null;
  function draw(job) {
    j = job;
    const isList = !!j.playlist && !!j.count;
    const f = isList ? overall(j) : fraction(j);
    const active = !FINISHED.has(j.state);
    const text = line(j);
    if (meta.textContent !== text) meta.textContent = text;
    meta.className = "meta" + (j.state === "error" ? " err" : j.state === "done" ? " ok" : "");
    const p = (j.state === "running" || j.state === "converting") && f != null ? Math.round(f * 100) + "%" : "";
    if (pct.textContent !== p) pct.textContent = p;
    root.dataset.state = j.state;
    root.classList.toggle("is-list", !!j.playlist);
    main.el.hidden = !active;
    mainStats.el.hidden = !active;
    main.set(f, active && (f == null || (j.state === "converting" && !isList)));
    if (isList) {
      const saved = (j.finished || []).length;
      mainStats.set(`${saved} of ${j.count} saved`, "");
    } else mainStats.set(...figures(j));

    // the current video of a playlist
    const showNow = isList && active && j.state !== "queued";
    now.hidden = !showNow;
    if (showNow) {
      if (nowTitle.textContent !== (j.item || "")) nowTitle.textContent = j.item || "Starting";
      nowBar.set(fraction(j), j.state === "converting" || fraction(j) == null);
      nowStats.set(...figures(j));
    }
    // the saved ones: add new names at the end, never rebuild (an open list stays open and scrolled)
    const list = j.finished || [];
    done.hidden = !list.length;
    doneCount.textContent = String(list.length);
    for (const it of list) {
      if (shownItems.has(it.i)) continue;
      shownItems.add(it.i);
      const li = h("li", { class: "saved-item" }, icon("check"), h("span", { class: "nm", text: it.t }), h("span", { class: "no", text: String(it.i) }));
      doneList.append(li);
      if (active) pulse(li, "bump");
    }

    // The buttons only change when the state does. Rebuilding them on every update would swallow hover and clicks.
    if (shownState === j.state) return;
    const first = shownState === null;
    shownState = j.state;
    if (!first) pulse(badge, "bump");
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
