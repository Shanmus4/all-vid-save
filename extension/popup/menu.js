// Our own dropdown, so the open list looks the same everywhere (no native menu).
// One menu is open at a time. Keyboard: Enter/Space/Arrows open, Arrows move, Enter picks, Esc closes.
import { h, icon } from "./dom.js";

const MENU_MIN = 168;
const GAP = 6;
const EDGE = 8;
const CLOSE_MS = 130;
let current = null;

/** Close the open menu. With `within`, only when its button sits inside that element (a card being redrawn). */
export function closeMenus(within) {
  if (current && (!within || within.contains(current.trigger))) current.close();
}

/**
 * options: [{ value, label, short?, hint?, disabled? }]. The button shows the picked short (or label); the list shows label and hint.
 * Returns { el, set(value) }.
 */
export function dropdown({ options, value, onChange, label, cls = "", id, disabled = false }) {
  const shown = h("span", { class: "dd-text" });
  const trigger = h("button", { type: "button", class: "dd " + cls, id, "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": label, disabled },
    shown, icon("chevron"));
  const paint = () => { const o = options.find((x) => x.value === value) || options[0] || {}; shown.textContent = o.short || o.label || ""; };
  paint();
  let menu = null;

  function close(refocus = false) {
    if (!menu) return;
    const m = menu;
    menu = null;
    if (current && current.trigger === trigger) current = null;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("scroll", onScroll, true);
    m.classList.add("closing");
    setTimeout(() => m.remove(), CLOSE_MS);
    if (refocus) trigger.focus();
  }
  const onOutside = (e) => { if (!menu?.contains(e.target) && !trigger.contains(e.target)) close(); };
  const onScroll = (e) => { if (!menu?.contains(e.target)) close(); };

  function pick(o) {
    if (o.disabled) return;
    value = o.value;
    paint();
    close(true);
    onChange?.(o.value);
  }

  function open() {
    if (menu || trigger.disabled) return;
    closeMenus();
    const shell = document.querySelector(".shell");
    const sr = shell.getBoundingClientRect(), tr = trigger.getBoundingClientRect();
    const items = options.map((o) => h("div", { class: "dd-opt", role: "option", tabindex: "-1", "aria-selected": String(o.value === value), "aria-disabled": o.disabled ? "true" : null,
      onclick: () => pick(o), onkeydown: (e) => onKey(e, o) },
      h("span", { class: "dd-check" }, o.value === value ? icon("check") : null),
      h("span", { class: "dd-label", text: o.label }),
      o.hint ? h("span", { class: "dd-hint", text: o.hint }) : null));
    menu = h("div", { class: "dd-menu", role: "listbox", "aria-label": label }, ...items);
    shell.append(menu);
    const width = Math.min(Math.max(tr.width, MENU_MIN), sr.width - EDGE * 2);
    const left = Math.min(Math.max(tr.left - sr.left, EDGE), sr.width - width - EDGE);
    const room = { below: sr.bottom - tr.bottom - EDGE, above: tr.top - sr.top - EDGE };
    const height = Math.min(menu.scrollHeight, 232);
    const up = room.below < height + GAP && room.above > room.below;
    const space = Math.max(96, Math.min(height, (up ? room.above : room.below) - GAP));
    Object.assign(menu.style, { width: width + "px", left: left + "px", maxHeight: space + "px" });
    if (up) menu.style.bottom = sr.bottom - tr.top + GAP + "px"; else menu.style.top = tr.bottom - sr.top + GAP + "px";
    menu.dataset.side = up ? "up" : "down";
    trigger.setAttribute("aria-expanded", "true");
    current = { trigger, close };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("scroll", onScroll, true);
    (items[options.findIndex((o) => o.value === value)] || items[0])?.focus();
  }

  function onKey(e, o) {
    const rows = [...menu.querySelectorAll(".dd-opt")];
    const at = rows.indexOf(e.currentTarget);
    const go = (n) => { rows[(n + rows.length) % rows.length].focus(); e.preventDefault(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(rows.length - 1);
    else if (e.key === "Enter" || e.key === " ") { pick(o); e.preventDefault(); }
    else if (e.key === "Escape") { close(true); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "Tab") close();
  }

  trigger.addEventListener("click", () => (menu ? close() : open()));
  trigger.addEventListener("keydown", (e) => {
    if (["ArrowDown", "ArrowUp"].includes(e.key)) { open(); e.preventDefault(); }
  });
  return { el: trigger, set(v) { value = v; paint(); } };
}
