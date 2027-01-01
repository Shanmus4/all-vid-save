// A small window with one button. The system folder window (Finder or Explorer) is opened from here, not from the popup,
// because the popup can close the moment a system window takes focus, and the chosen folder would be lost.
import { saveFolder } from "../src/folder.js";

const msg = document.getElementById("msg");
const pick = document.getElementById("pick");
pick.addEventListener("click", async () => {
  try {
    const handle = await window.showDirectoryPicker({ id: "avs-save", mode: "readwrite", startIn: "downloads" });
    await saveFolder(handle);
    msg.textContent = `Saved. Videos now go to "${handle.name}".`;
    msg.className = "ok";
    pick.hidden = true;
    setTimeout(() => window.close(), 1200);
  } catch (e) {
    if (e?.name === "AbortError") return; // closed the window without choosing: nothing changes
    msg.textContent = e?.name === "SecurityError"
      ? "Chrome does not allow that folder (system folders such as Documents itself or the home folder are blocked). Pick a folder inside it."
      : "Could not use that folder. Pick another one.";
  }
});
