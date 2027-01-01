// Plays a video that was saved into the folder the person picked. Chrome cannot "open" such a file itself, so it is read back here.
import { loadFolder, folderAccess, allowFolder, readFromFolder } from "../src/folder.js";

const id = new URLSearchParams(location.search).get("job");
const name = document.getElementById("name");
const stage = document.getElementById("stage");
const note = document.getElementById("note");

async function show() {
  const { jobs } = await chrome.storage.local.get("jobs");
  const job = (jobs || []).find((j) => j.id === id);
  const root = await loadFolder();
  if (!job?.rel || !root) { name.textContent = "File not found"; note.textContent = "Choose the folder again in Settings."; return; }
  name.textContent = job.name || "Video";
  if ((await folderAccess(root)) !== "granted") {
    const b = document.createElement("button");
    b.className = "btn"; b.textContent = "Allow access to the folder";
    b.onclick = async () => { if (await allowFolder(root)) { b.remove(); show(); } };
    stage.replaceChildren(b);
    return;
  }
  const file = await readFromFolder(root, job.rel);
  if (!file) { name.textContent = "File not found"; note.textContent = "It was moved or deleted."; return; }
  const el = document.createElement(/^(mp3|m4a|aac|ogg|wav|weba)$/i.test(job.name.split(".").pop()) ? "audio" : "video");
  el.controls = true; el.autoplay = true; el.src = URL.createObjectURL(file);
  el.onerror = () => { note.textContent = "Chrome cannot play this format here (MKV, for example). Open the file from your folder instead."; };
  stage.replaceChildren(el);
}
show();
