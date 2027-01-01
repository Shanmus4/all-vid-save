// Fallback window. Normally the folder window opens straight from the popup; this page only appears when Chrome closed the popup
// while the folder window was open (the background then opens this page so the choice is not lost).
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
