// Small motion helpers. All timing lives in popup.css (--t-enter, --t-leave); this file only toggles classes.

/** A new element fades and rises once. The class is removed afterwards so moving the element never replays it. */
export function enter(el, n = 0) {
  el.style.setProperty("--n", String(Math.min(n, 6)));
  el.classList.add("enter");
  el.addEventListener("animationend", () => el.classList.remove("enter"), { once: true });
}

const LEAVE_FALLBACK_MS = 600; // transitionend can be skipped (hidden popup, reduced motion): remove anyway

/** Collapse and fade an element out, then remove it. `delay` (ms) staggers several at once. */
export function leave(el, { delay = 0, after } = {}) {
  if (!el.isConnected || el.classList.contains("leaving")) return;
  el.style.height = el.offsetHeight + "px"; // a fixed start so the height can animate to 0
  el.style.transitionDelay = delay + "ms";
  void el.offsetHeight;
  el.classList.add("leaving");
  let gone = false;
  const finish = () => { if (gone) return; gone = true; el.remove(); after?.(); };
  el.addEventListener("transitionend", (e) => { if (e.target === el && e.propertyName === "height") finish(); });
  setTimeout(finish, LEAVE_FALLBACK_MS + delay);
}

/** Slide a panel in from a side (dx) or from below (dy), only when the view really changed. */
export function panelIn(panel, { dx = 0, dy = 0 } = {}) {
  panel.style.setProperty("--dx", dx + "px");
  panel.style.setProperty("--dy", dy + "px");
  panel.classList.remove("panel-in");
  void panel.offsetWidth;
  panel.classList.add("panel-in");
}

/** Play a one shot class (for example "bump") again even if it is already there. */
export function pulse(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
