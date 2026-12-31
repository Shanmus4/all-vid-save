// Runs INSIDE the web page (every frame). It must stand alone: no imports, no outside variables.
// It only reads: video elements, their sources, poster, length. It changes nothing on the page.
export function scanPage() {
  const out = [];
  const seen = new Set();
  const abs = (u) => { try { return new URL(u, document.baseURI).href; } catch { return ""; } };
  const label = (v) => {
    const t = v.getAttribute("aria-label") || v.getAttribute("title") || v.closest("[aria-label]")?.getAttribute("aria-label") || "";
    return t.trim().slice(0, 200);
  };
  for (const v of document.querySelectorAll("video")) {
    const srcs = new Set();
    if (v.currentSrc) srcs.add(v.currentSrc);
    if (v.getAttribute("src")) srcs.add(abs(v.getAttribute("src")));
    for (const s of v.querySelectorAll("source[src]")) srcs.add(abs(s.getAttribute("src")));
    const r = v.getBoundingClientRect();
    const base = {
      // on-screen size and play state, used to tell the main video from side thumbnails
      area: Math.round(Math.max(0, r.width) * Math.max(0, r.height)),
      inView: r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && r.width > 0 && r.height > 0,
      playing: !v.paused && !v.ended && v.readyState > 2,
      preview: v.muted && v.loop && !v.controls,
      poster: v.poster ? abs(v.poster) : "",
      duration: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null,
      width: v.videoWidth || v.clientWidth || 0,
      height: v.videoHeight || v.clientHeight || 0,
      title: label(v),
      frameUrl: location.href,
    };
    if (!srcs.size) srcs.add("");
    for (const src of srcs) {
      const key = src + "|" + base.poster;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...base, src: src.startsWith("blob:") || src.startsWith("mediastream:") ? "" : src, blob: !src || src.startsWith("blob:") });
      if (out.length >= 40) return out;
    }
  }
  return out;
}
