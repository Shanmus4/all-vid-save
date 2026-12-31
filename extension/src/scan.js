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
  // Players like Reddit's keep their <video> inside a shadow root, so look in there too.
  const videos = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "video") videos.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  const meta = document.querySelector('meta[property="og:image"], meta[name="twitter:image"], meta[property="og:image:url"]');
  const pageImage = meta?.content ? abs(meta.content) : "";
  // A small still taken from the playing video. Fails on cross site video and on black frames: then we return "".
  let grabs = 0;
  const grab = (v) => {
    if (grabs++ >= 8 || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return "";
    try {
      const w = 192, hgt = Math.max(1, Math.round((w * v.videoHeight) / v.videoWidth));
      const c = document.createElement("canvas");
      c.width = w; c.height = hgt;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(v, 0, 0, w, hgt);
      const px = g.getImageData(0, 0, w, hgt).data;
      let sum = 0;
      for (let i = 0; i < px.length; i += 16) sum += px[i] + px[i + 1] + px[i + 2];
      if (sum / (px.length / 16) / 3 < 10) return "";
      return c.toDataURL("image/jpeg", 0.6);
    } catch { return ""; }
  };
  for (const v of videos) {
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
      frame: v.poster ? "" : grab(v),
      pageImage,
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
