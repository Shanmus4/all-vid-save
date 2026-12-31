// Settings, inside the popup. Every change saves at once.
import { h, button, icon, send, toast } from "./dom.js";
import { ABOUT } from "../src/about.js";

const QUALITY = [[1080, "1080p (recommended)"], [720, "720p"], [480, "480p"], [360, "360p"], [2160, "4K (2160p)"], [1440, "1440p"], [0, "Highest available"]];
const FORMAT = [["video", "Video (MP4)"], ["mkv", "Video (MKV)"], ["mp3", "Audio (MP3)"], ["m4a", "Audio (M4A)"]];

export async function renderSettings(root, settings, { onChange, onClose }) {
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

  const folder = h("input", { type: "text", id: "set-folder", value: s.folder, maxlength: "60", autocomplete: "off", spellcheck: "false" });
  folder.addEventListener("change", async () => { await commit({ folder: folder.value }); folder.value = s.folder; });
  const select = (id, opts, value, key, numeric) => {
    const el = h("select", { id, class: "select", onchange: () => commit({ [key]: numeric ? Number(el.value) : el.value }) },
      ...opts.map(([v, t]) => h("option", { value: String(v), text: t, selected: v === value })));
    return el;
  };
  const check = (id, label, hint, key) => h("div", { class: "field" },
    h("div", { class: "check" }, h("label", { for: id, text: label }),
      h("input", { type: "checkbox", id, checked: s[key], onchange: (e) => commit({ [key]: e.target.checked }) })),
    h("p", { class: "hint-text", text: hint }));

  const status = h("p", { class: "hint-text", text: "Checking the helper program..." });
  send("hello").then(
    (r) => { status.textContent = `Helper ready. yt-dlp ${r.tools?.ytdlp?.version || "missing"}, ffmpeg ${r.tools?.ffmpeg?.version ? "ready" : "missing"}.`; },
    (e) => { status.textContent = e.message; });

  root.replaceChildren(
    h("div", { class: "set-head" }, h("h2", { text: "Settings" }), h("div", {}, saved, " ", button("Done", { cls: "btn small", onclick: onClose }))),
    h("div", { class: "card" },
      h("div", { class: "field" }, h("label", { for: "set-folder", text: "Folder name" }), folder,
        h("p", { class: "hint-text", text: "Saved inside your Downloads folder." })),
      h("div", { class: "field" }, h("label", { for: "set-quality", text: "Default quality" }), select("set-quality", QUALITY, s.quality, "quality", true)),
      h("div", { class: "field" }, h("label", { for: "set-format", text: "Default format" }), select("set-format", FORMAT, s.format, "format")),
      check("set-site", "A folder for each site", "Puts videos in a sub folder named after the site.", "bySite"),
      check("set-badge", "Show a number on the toolbar icon", "Counts the videos found on the open page.", "badge")),
    h("div", { class: "card", style: "margin-top:12px" },
      h("div", { class: "field" }, h("span", { class: "lbl", text: "Helper program" }), status),
      h("div", { class: "field" }, h("span", { class: "lbl", text: "What this extension can do" }),
        h("p", { class: "hint-text", text: "It reads the web addresses of video the page loads, only to list them here. It saves a video only when you press Save. Public videos only: copy protected, login or paid videos are refused." }))),
    aboutCard());
}

function aboutCard() {
  const v = chrome.runtime.getManifest().version;
  const link = (label, href) => h("a", { class: "btn small ghost", href, target: "_blank", rel: "noopener noreferrer" }, label, icon("external"));
  return h("div", { class: "card about", style: "margin-top:12px" },
    h("div", { class: "name" }, h("div", {}, h("h3", { text: ABOUT.name }), h("p", { class: "ver", text: `Version ${v}` }))),
    h("p", { class: "hint-text", text: ABOUT.tagline }),
    h("dl", {},
      h("dt", { text: "Made by" }), h("dd", { text: ABOUT.author }),
      h("dt", { text: "Licence" }), h("dd", { text: ABOUT.license }),
      h("dt", { text: "Saving engine" }), h("dd", { text: ABOUT.engine })),
    h("div", { class: "links" }, link("Source on GitHub", ABOUT.repo), link("Report a problem", ABOUT.repo + "/issues"), link("Licence", ABOUT.repo + "/blob/main/LICENSE")),
    h("p", { class: "hint-text", text: ABOUT.notice }));
}
