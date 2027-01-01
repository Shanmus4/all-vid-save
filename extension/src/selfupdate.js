// After the installer copies a newer extension into the folder Chrome has loaded, Chrome keeps running the old one until it is reloaded.
// The helper (which the installer also installs) can read the extension folder on disk, so the extension asks it which version is there
// and reloads itself when that one is newer. Plain extension zip users have no helper and press the reload arrow instead.
import { hello } from "./helper.js";
import { isNewerVersion } from "./version.js";

const EVERY_MS = 5 * 60 * 1000; // a check starts the helper program, so not on every popup open

/** reload: what to call to reload (Chrome's own by default; a test passes a recorder). */
export async function reloadIfNewerOnDisk({ reload = () => chrome.runtime.reload() } = {}) {
  const { avsUpdate = {} } = await chrome.storage.local.get("avsUpdate");
  const now = Date.now();
  if (now - (avsUpdate.checkedAt || 0) < EVERY_MS) return null;
  await chrome.storage.local.set({ avsUpdate: { ...avsUpdate, checkedAt: now } });
  let disk;
  try { disk = (await hello())?.extension?.version; } catch { return null; } // no helper installed: nothing to do
  if (!isNewerVersion(disk, chrome.runtime.getManifest().version) || avsUpdate.reloadedFor === disk) return null; // reloadedFor: never reload twice for the same version
  await chrome.storage.local.set({ avsUpdate: { checkedAt: now, reloadedFor: disk } });
  reload();
  return disk;
}
