// "Downloads" tab: progress, pause, play, show in folder, cancel, retry.
// A card never changes size while numbers tick: the numbers sit in fixed one-line slots (no wrapping, right side
// pinned), so a speed of "9.9 MB/s" turning into "13.0 MB/s" moves nothing.
// A playlist card shows the whole list's bar and one row per video (state, size, skip or try again).
import { h, button, emptyState, icon, send, toast } from "./dom.js";
import { formatBytes, formatDuration, kindWord } from "../src/media.js";
import { fraction, overall, playlistSizes, formatSpeed, formatEta, FINISHED } from "../src/jobs-model.js";
import { pulse } from "./motion.js";

const LABEL = { queued: "Waiting", running: "Downloading", converting: "Converting", paused: "Paused", done: "Saved", error: "Failed", cancelled: "Cancelled" };

function modeText(j) {
  const kind = j.mode === "video" ? "MP4" : j.mode.toUpperCase();
  const isVideo = j.mode === "video" || j.mode === "mkv";
  const label = isVideo ? [kind, j.height ? j.height + "p" : ""].filter(Boolean).join(" ") : kind;
  const word = kindWord(j.kind); // original, repacked or converted: said for good, also after the file is saved
  return word ? `${label} (${word})` : label;
}

const videos = (n) => `${n} video${n === 1 ? "" : "s"}`;
const isLive = (j) => j.state === "running" || j.state === "converting" || j.state === "paused";

// The line under the title: the state, or the final result. Changes only when the state does.
function line(j) {
  if (j.state === "done") return ["Saved", j.rel ? "in " + j.path.split("/")[0] : "", j.playlist && j.count ? videos(j.count) : "", formatBytes(j.size), modeText(j)].filter(Boolean).join(" · ");
  if (j.state === "done" && j.note) return j.note;
  if (j.state === "error") return j.error?.message || "The download failed.";
  if (j.playlist && j.count && isLive(j)) return [j.state === "paused" ? "Paused" : `Video ${j.index || 1} of ${j.count}`, modeText(j)].join(" · ");
  return [LABEL[j.state], modeText(j)].filter(Boolean).join(" · ");
}

// Numbers under the bar: [left, right]. Single file: "827 MB of 3.1 GB" and "13.0 MB/s · 46 s left".
// Playlist: "2 of 21 saved" and "1.2 GB of ~8.4 GB".
function figures(j) {
  if (j.playlist && j.items) {
    const saved = j.items.filter((x) => x.state === "done").length;
    const { sum, guess } = playlistSizes(j);
    const right = sum ? (guess && guess > sum ? `${formatBytes(sum)} of ~${formatBytes(guess)}` : formatBytes(sum)) : "";
    return [`${saved} of ${j.count} saved`, right];
  }
  if (j.state === "paused") return [j.total ? `${formatBytes(j.done)} of ${j.totalEst ? "~" : ""}${formatBytes(j.total)}` : "Paused", ""];
  if (j.state === "running" || j.state === "converting") {
    const total = j.total || j.expected;
    const left = total ? `${formatBytes(j.done)} of ${j.total && !j.totalEst ? "" : "~"}${formatBytes(total)}` : j.done ? formatBytes(j.done) : "";
    return [j.state === "converting" ? (j.convert ? `Converting to ${j.mode === "mkv" ? "MKV" : "MP4"}` : "Finishing the file") : left, j.state === "running" ? [formatSpeed(j.speed), formatEta(j.eta)].filter(Boolean).join(" · ") : ""];
  }
  if (j.state === "queued") return [j.expected ? `About ${formatBytes(j.expected)}` : "", ""];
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

const ITEM_ICON = { queued: "dot", running: "dot", done: "check", error: "alert", skipped: "minus" };
const ITEM_TEXT = { queued: "Waiting", running: "Downloading", skipped: "Skipped" };

// One row of a playlist: number, name, state or size, and the one button that makes sense for its state.
function itemRow(it, act) {
  const mark = h("span", { class: "mark" });
  const nm = h("span", { class: "nm" });
  const sub = h("span", { class: "sub" });
  const fill = h("i");
  const bar = h("span", { class: "bar thin", role: "progressbar", "aria-label": "Progress of this video" }, fill);
  const btn = h("button", { type: "button", class: "icon-btn tiny" });
  const row = h("li", { class: "item", "data-i": String(it.i) }, mark, h("span", { class: "col" }, nm, sub, bar), btn);
  let shown = null;
  return { el: row, set(x, job) {
    if (nm.textContent !== `${x.i}. ${x.t || "Video"}`) nm.textContent = `${x.i}. ${x.t || "Video"}`;
    row.dataset.state = x.state;
    const text = x.state === "done" ? (x.size ? formatBytes(x.size) : "Saved")
      : x.state === "error" ? (x.message || "Could not save this one")
      : x.state === "running" ? (job.state === "paused" ? "Paused" : [formatBytes(job.done), formatBytes(job.total), formatSpeed(job.speed)].filter(Boolean).length ? `${formatBytes(job.done)}${job.total ? " of " + formatBytes(job.total) : ""}${job.speed ? " · " + formatSpeed(job.speed) : ""}` : "Starting")
      : x.d && x.state === "queued" ? `${ITEM_TEXT.queued} · ${formatDuration(x.d)}` : ITEM_TEXT[x.state] || "";
    if (sub.textContent !== text) sub.textContent = text;
    const f = x.state === "running" ? fraction(job) : null;
    bar.hidden = x.state !== "running";
    bar.classList.toggle("busy", x.state === "running" && f == null);
    fill.style.width = f == null ? "" : Math.round(f * 100) + "%";
    if (shown !== x.state) {
      if (shown) pulse(row, "bump");
      shown = x.state;
      mark.replaceChildren(ITEM_ICON[x.state] === "dot" ? h("span", { class: x.state === "running" ? "spin-dot" : "idle-dot" }) : icon(ITEM_ICON[x.state] || "check"));
      const live = !FINISHED.has(job.state);
      const kind = !live ? null : x.state === "queued" || x.state === "running" ? "skip" : x.state === "skipped" || x.state === "error" ? "retry" : null;
      btn.hidden = !kind;
      btn.replaceChildren(kind ? icon(kind === "skip" ? "x" : "retry") : "");
      btn.title = kind === "skip" ? "Leave this video out" : "Save this video too";
      btn.setAttribute("aria-label", btn.title);
      btn.onclick = kind ? () => act(kind, x.i) : null;
    }
  } };
}

export function jobCard(j, refresh) {
  const act = async (type, extra = {}) => {
    try { await send(type, { id: j.id, ...extra }); } catch (e) { toast(e.message); }
    refresh();
  };
  const badge = h("div", { class: "badge" }, icon(iconOf(j)));
  const title = h("p", { class: "title", text: j.title });
  const meta = h("p", { class: "meta" });
  const pct = h("span", { class: "pct" });
  const main = barOf("Progress of " + j.title);
  const mainStats = slots();
  const actions = h("div", { class: "controls" });

  const rows = new Map();
  const list = h("ol", { class: "items" });
  const count = h("span", { class: "n" });
  const box = h("details", { class: "items-box", hidden: true, open: true }, h("summary", {}, icon("chevron"), h("span", { text: "Videos " }), count), list);

  const root = h("article", { class: "card job", "data-id": j.id },
    h("div", { class: "row" }, badge, h("div", { class: "grow" }, title, meta), pct), main.el, mainStats.el, box, actions);

  let shownState = null;
  function draw(job) {
    j = job;
    const hasList = !!j.playlist && !!j.items;
    const f = j.playlist && j.count ? overall(j) : fraction(j);
    const active = !FINISHED.has(j.state);
    const text = line(j);
    if (meta.textContent !== text) meta.textContent = text;
    meta.className = "meta" + (j.state === "error" ? " err" : j.state === "done" ? " ok" : "");
    const p = isLive(j) && f != null ? Math.round(f * 100) + "%" : "";
    if (pct.textContent !== p) pct.textContent = p;
    root.dataset.state = j.state;
    root.classList.toggle("is-list", !!j.playlist);
    main.el.hidden = !active;
    mainStats.el.hidden = !active;
    main.set(f, active && j.state !== "paused" && (f == null || (j.state === "converting" && !j.playlist)));
    main.el.classList.toggle("held", j.state === "paused");
    mainStats.set(...figures(j));

    box.hidden = !hasList;
    if (hasList) {
      count.textContent = String(j.items.length);
      for (const it of j.items) {
        let r = rows.get(it.i);
        if (!r) { r = itemRow(it, (kind, i) => act("item", { index: i, action: kind })); rows.set(it.i, r); list.append(r.el); }
        r.set(it, j);
      }
      if (!active && shownState === null) box.open = false; // a finished playlist loads closed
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
        ...(j.rel ? [] : [button("Show in folder", { ico: "folder", cls: "btn small ghost", onclick: () => act("reveal") })]),
        button("", { ico: "x", cls: "icon-btn", title: "Remove from list", onclick: () => act("remove") }));
    } else if (j.state === "error" || j.state === "cancelled") {
      actions.append(
        button("Try again", { ico: "retry", cls: "btn small", onclick: () => act("retry") }),
        button("", { ico: "x", cls: "icon-btn", title: "Remove from list", onclick: () => act("remove") }));
    } else if (j.state === "paused") {
      actions.append(
        button("Continue", { ico: "play", cls: "btn small", onclick: () => act("resume") }),
        button("Cancel", { ico: "x", cls: "btn small ghost", onclick: () => act("cancel") }));
    } else { // Cancel is not here on purpose: it only appears after Pause, so a stray tap cannot throw a download away
      actions.append(button("Pause", { ico: "pause", cls: "btn small ghost", onclick: () => act("pause") }));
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
