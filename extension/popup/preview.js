// Hover preview: rest the pointer anywhere on a card and the card's thumbnail plays up to 10 seconds of the video, looping, silent, inside the popup.
// Plain video files play straight from the site. Everything else (streams, players) asks the helper for a
// small clip. If neither works the thumbnail simply stays as it was. No play button: hovering is the play.
import { h } from "./dom.js";
import { isHttp } from "../src/media.js";

const HOVER_MS = 200;      // the pointer must rest this long, so sweeping across cards starts nothing
const CLIP_SECONDS = 10;   // a shorter video loops over its own length
const SKIP_INTO_FILE = 0.15; // start a long plain file this far in, past black intro frames

export function attachPreview(surface, thumb, getCard, send) {
  let video = null, timer = null, token = 0, clip = null, directBroken = false, helperBroken = false, startAt = 0;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function stop() {
    token++;
    clearTimeout(timer);
    timer = null;
    thumb.classList.remove("loading", "playing");
    if (video) { video.pause(); video.remove(); video = null; }
  }

  function play(src, direct) {
    const mine = token;
    const v = h("video", { class: "thumb-video", muted: true, playsinline: true, preload: "auto", "aria-hidden": "true" });
    v.muted = true;
    v.loop = true; // a helper clip is already at most 10 s: the browser loops it as it is
    v.addEventListener("loadedmetadata", () => {
      if (direct && v.duration > 30) { startAt = Math.min(v.duration * SKIP_INTO_FILE, 60); v.currentTime = startAt; }
    });
    v.addEventListener("playing", () => { if (mine === token) { thumb.classList.remove("loading"); thumb.classList.add("playing"); } });
    // a plain file loops over its first 10 seconds (or its whole length when it is shorter)
    v.addEventListener("timeupdate", () => { if (direct && v.currentTime - startAt >= CLIP_SECONDS) v.currentTime = startAt; });
    v.addEventListener("error", () => {
      if (mine !== token) return;
      stop();
      if (direct) { directBroken = true; begin(); } else helperBroken = true;
    });
    video = v;
    thumb.append(v);
    v.src = src;
    v.play().catch(() => {});
  }

  async function begin() {
    const mine = ++token;
    const card = getCard();
    if (card.kind === "playlist") return; // a playlist has no single clip
    thumb.classList.add("loading");
    const canPlayDirect = card.kind === "file" && isHttp(card.url) && !directBroken;
    if (canPlayDirect) { startAt = 0; return play(card.url, true); }
    if (helperBroken || !isHttp(card.url)) return thumb.classList.remove("loading");
    if (clip) { startAt = 0; return play(clip, false); }
    try {
      clip = await send("preview", { url: card.url, referer: card.referer });
    } catch (e) {
      if (e.code !== "busy") helperBroken = true; // busy means "try again next time", anything else will not get better
      if (mine === token) thumb.classList.remove("loading");
      return;
    }
    if (mine === token) { startAt = 0; play(clip, false); }
  }

  surface.addEventListener("pointerenter", () => {
    if (reduced() || video || timer) return;
    timer = setTimeout(begin, HOVER_MS);
  });
  surface.addEventListener("pointerleave", stop);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  return { stop };
}
