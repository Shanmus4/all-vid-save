// Settings, inside the popup. Every change saves at once.
import { h, icon, send, toast } from "./dom.js";
import { dropdown } from "./menu.js";
import { ABOUT } from "../src/about.js";
import { EDITION } from "../src/edition.js";
import { middleTruncate } from "../src/names.js";
import { INFO_KEY, clearFolder, pickFolder, pickErrorText } from "../src/folder.js";

const QUALITY = [[1080, "1080p (recommended)"], [720, "720p"], [480, "480p"], [360, "360p"], [2160, "4K (2160p)"], [1440, "1440p"], [0, "Highest available"]];
const FORMAT = [["auto", "Same as the website (recommended)"], ["video", "Video (MP4)"], ["mkv", "Video (MKV)"], ["mp3", "Audio (MP3)"], ["m4a", "Audio (M4A)"]];

export async function renderSettings(root, settings, { onChange }) {
  let s = { ...settings };
  const saved = h("span", { class: "saved", role: "status" });
  let timer;
  const commit = async (patch) => {
    s = { ...s, ...patch };
    try {
      s = await send("saveSettings", { settings: s });
      saved.textContent = "Saved";
      clearTimeout(timer);
      timer = setTimeout(() => (saved.textContent = ""), 1500);
      onChange(s);
    } catch (e) { toast(e.message); }
  };

  // Where videos go: a folder picked in Finder or Explorer (kept by the extension), else Downloads/AllVidSave.
  const whereText = h("span", { id: "set-where" });
  const where = h("div", { class: "pathbox" }, icon("folder"), whereText);
  const pickBtn = h("button", { class: "btn", type: "button", id: "set-pick", onclick: pickNow });
  const resetBtn = h("button", { class: "btn small ghost", type: "button", id: "set-reset", hidden: true, onclick: async () => { await clearFolder(); showWhere(); } });
  // Finder or Explorer opens right here, always. (Known Chrome bug on a Mac with Stage Manager on: Chrome may close the popup
  // when that window closes, and the choice is lost. No extra window is opened for it: it would pop up on Cancel too.)
  async function pickNow() {
    try { await pickFolder(); } catch (e) { if (e?.name !== "AbortError") toast(pickErrorText(e)); }
  }
  async function showWhere() {
    const { [INFO_KEY]: info } = await chrome.storage.local.get(INFO_KEY);
    // Chrome never tells an extension the full path of a picked folder, only its name.
    const label = info?.name || "Downloads / AllVidSave";
    whereText.textContent = middleTruncate(label);
    where.title = label;
    pickBtn.replaceChildren(icon("folder"), info?.name ? "Change folder" : "Choose folder");
    resetBtn.textContent = "Use Downloads"; resetBtn.hidden = !info?.name;
  }
  chrome.storage.onChanged.addListener((c, a) => { if (a === "local" && c[INFO_KEY]) showWhere(); });
  showWhere();
  const locationField = () => h("div", { class: "field" }, h("span", { class: "lbl", text: "Save to" }), where,
    h("div", { class: "row-btns" }, pickBtn, resetBtn));
  const select = (id, opts, value, key, numeric, label) => dropdown({ id, label, value, cls: "wide",
    options: opts.map(([v, t]) => ({ value: v, label: t })), onChange: (v) => commit({ [key]: numeric ? Number(v) : v }) }).el;
  const check = (id, label, hint, key) => h("div", { class: "field" },
    h("div", { class: "check" }, h("label", { for: id, text: label }),
      h("input", { type: "checkbox", role: "switch", class: "switch", id, checked: s[key], onchange: (e) => commit({ [key]: e.target.checked }) })),
    h("p", { class: "hint-text", text: hint }));

  const status = h("p", { class: "hint-text", text: "Checking..." });
  const SAVER = "Saving works inside the extension: plain files and HLS or DASH streams. ";
  send("hello").then(
    (r) => { status.textContent = SAVER + `Helper program found (yt-dlp ${r.tools?.ytdlp?.version || "missing"}), so YouTube and other players work too.`; },
    (e) => { status.textContent = SAVER + (e.code === "no_helper" ? "The optional helper program is not installed. It is only needed for YouTube and sites whose player hides the video." : e.message); });

  root.replaceChildren(
    h("div", { class: "set-head" }, h("h2", { text: "Settings" }), saved),
    h("div", { class: "card" },
      locationField(),
      check("set-ask", "Ask where to save each video", "Chrome shows its save window for every video.", "askWhere"),
      h("div", { class: "field" }, h("label", { for: "set-quality", text: "Default quality" }), select("set-quality", QUALITY, s.quality, "quality", true, "Default quality")),
      h("div", { class: "field" }, h("label", { for: "set-format", text: "Default format" }), select("set-format", FORMAT, s.format, "format", false, "Default format")),
      check("set-site", "A folder for each site", "Videos go in a sub folder named after the site.", "bySite"),
      check("set-list", "A folder for each playlist", "Videos from a playlist go in a sub folder named after the playlist.", "playlistFolder"),
      check("set-badge", "Show a number on the toolbar icon", "Counts the videos found on the open page.", "badge"),
      ...(EDITION.store ? [] : [check("set-yt", "Use my Chrome sign-in for YouTube", "Off by default. YouTube sometimes asks this Mac to prove it is not a robot. With this on, YouTube addresses (and no other site) use the YouTube sign-in already in your Chrome, so that check passes. Your sign-in never leaves this Mac. macOS may ask once to allow it.", "ytCookies")])),
    h("div", { class: "card stacked" },
      h("div", { class: "field" }, h("span", { class: "lbl", text: "Saving" }), status),
      h("div", { class: "field" }, h("span", { class: "lbl", text: "What this extension can do" }),
        h("p", { class: "hint-text", text: "It reads the web addresses of video the page loads, only to list them here. It saves a video only when you press Save. Public videos only: copy protected, login or paid videos are refused." }))),
    aboutCard());
}

function aboutCard() {
  const v = chrome.runtime.getManifest().version;
  const link = (label, href) => h("a", { class: "btn small ghost", href, target: "_blank", rel: "noopener noreferrer" }, label, icon("external"));
  return h("div", { class: "card about stacked" },
    h("h3", { text: ABOUT.name }),
    h("p", { class: "ver", text: `Version ${v} · by ${ABOUT.author} · ${ABOUT.license}` }),
    h("div", { class: "links" }, link("GitHub", ABOUT.repo), link("Report a problem", ABOUT.repo + "/issues")));
}
