// Small window used on a Mac with Chrome 154 or newer, where Chrome closes the toolbar popup when the Finder window closes.
// Everywhere else the Finder or Explorer window opens straight from the popup (popupSurvivesFolderWindow).
import { pickFolder, pickErrorText } from "../src/folder.js";

const msg = document.getElementById("msg");
const pick = document.getElementById("pick");
pick.addEventListener("click", async () => {
  try {
    const handle = await pickFolder();
    msg.textContent = `Saved. Videos now go to "${handle.name}".`;
    msg.className = "ok";
    pick.hidden = true;
    setTimeout(() => window.close(), 1200);
  } catch (e) {
    if (e?.name === "AbortError") return; // closed without choosing: nothing changes
    msg.textContent = pickErrorText(e);
  }
});
