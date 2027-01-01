// The folder the person picked with Finder or Explorer. Chrome hands the extension a "handle" to it, not a path,
// so the handle is kept in IndexedDB (the only place that can hold one) and the built in saver writes through it.
// The optional helper program cannot see this folder: it always saves to Downloads.
import { cleanName } from "./names.js";

const DB_NAME = "avs-folder";
const STORE = "handles";
const KEY = "root";
export const INFO_KEY = "folderInfo"; // {name} in chrome.storage.local: what the popup shows, and what the saver reads to know a folder was picked

function run(mode, op) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}

export const loadFolder = () => run("readonly", (s) => s.get(KEY)).catch(() => undefined);

export async function saveFolder(handle) {
  await run("readwrite", (s) => s.put(handle, KEY));
  await chrome.storage.local.set({ [INFO_KEY]: { name: String(handle.name || "") } });
}

/** Opens Finder or Explorer and keeps the chosen folder. Throws AbortError when the person closes the window without choosing. */
export async function pickFolder() {
  const handle = await window.showDirectoryPicker({ id: "avs-save", mode: "readwrite", startIn: "downloads" });
  await saveFolder(handle);
  return handle;
}

/**
 * Chrome on a Mac (version 154 and newer) closes the toolbar popup when a Finder window opened from it closes, on Cancel too,
 * so a choice made there is lost. There the folder is chosen in a small window instead (folder/choose.html), which stays open.
 * shortcut: a version check, not a test of the bug. Replace when Chromium issue 570122817 is fixed.
 */
export function popupSurvivesFolderWindow(ua = globalThis.navigator?.userAgent || "") {
  const major = Number(/Chrome\/(\d+)/.exec(ua)?.[1]);
  return !(/Macintosh/.test(ua) && major >= 154);
}

export function pickErrorText(e) {
  return e?.name === "SecurityError"
    ? "Chrome does not allow that folder. Pick a folder inside it (for example a new one)."
    : "Could not use that folder. Pick another one.";
}

export async function clearFolder() {
  await run("readwrite", (s) => s.delete(KEY));
  await chrome.storage.local.remove(INFO_KEY);
}

/** "granted" | "prompt" | "denied". Only a click in the popup can turn "prompt" into "granted" (see allowFolder). */
export async function folderAccess(handle) {
  try { return await handle.queryPermission({ mode: "readwrite" }); } catch { return "denied"; }
}

/** Ask Chrome to allow writing again (needs a click). True when it is allowed. */
export async function allowFolder(handle) {
  try { return (await handle.requestPermission({ mode: "readwrite" })) === "granted"; } catch { return false; }
}

async function exists(dir, name) {
  try { await dir.getFileHandle(name); return true; } catch { return false; }
}

/** name.ext, or "name (2).ext" ... so a new save never replaces a file that is already there. */
async function freeName(dir, base, ext) {
  let name = `${base}.${ext}`;
  for (let n = 2; await exists(dir, name); n++) name = `${base} (${n}).${ext}`;
  return name;
}

/** Write one finished file into the picked folder (inside a folder for the site when asked). Returns where it went. */
export async function writeIntoFolder(root, { site, bySite, title, ext, blob }) {
  const rel = [];
  let dir = root;
  if (bySite && site) {
    const sub = cleanName(String(site).toLowerCase().replace(/[^a-z0-9.-]/g, ""), "other", 60);
    dir = await dir.getDirectoryHandle(sub, { create: true });
    rel.push(sub);
  }
  const name = await freeName(dir, cleanName(title, "video"), ext);
  const file = await dir.getFileHandle(name, { create: true });
  const out = await file.createWritable();
  try {
    await blob.stream().pipeTo(out); // streams to disk and closes the file
  } catch (e) {
    await out.abort().catch(() => {});
    await dir.removeEntry(name).catch(() => {});
    throw e;
  }
  rel.push(name);
  return { rel, name, path: [root.name, ...rel].join("/"), size: blob.size };
}

/** A saved file read back through the handle (for Play). Null when the file or the access is gone. */
export async function readFromFolder(root, rel) {
  try {
    let dir = root;
    for (const part of rel.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
    return await (await dir.getFileHandle(rel[rel.length - 1])).getFile();
  } catch { return null; }
}
