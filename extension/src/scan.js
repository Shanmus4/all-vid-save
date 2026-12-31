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
      // mediaKeys is set when the page asked the browser's protected module to play this video: that is DRM
      drm: !!v.mediaKeys,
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

  // Places a page announces its video without a playing <video> tag. All of these are read only, and each
  // result is just a web address: the helper (yt-dlp) is what decides whether it really holds a video.
  const pageSignals = () => {
  const found = [];
  const seen = new Set();
  const add = (src, extra) => {
    const url = abs(src);
    if (!/^https?:/i.test(url) || seen.has(url)) return;
    seen.add(url);
    found.push({ src: url, blob: false, signal: true, area: 0, inView: false, playing: false, preview: false, poster: "", frame: "",
      pageImage, duration: null, width: 0, height: 0, title: "", frameUrl: location.href, ...extra });
  };
  // 1. Video the page's own metadata points at (share cards, search engine markup)
  for (const m of document.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"], meta[property="og:video:secure_url"], meta[name="twitter:player:stream"]')) {
    if (m.content) add(m.content, { title: "" });
  }
  for (const l of document.querySelectorAll('link[rel="alternate"][type="application/x-mpegURL"], link[rel="alternate"][type="application/dash+xml"]')) {
    if (l.href) add(l.href);
  }
  const walkJson = (node, depth) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) return node.slice(0, 50).forEach((n) => walkJson(n, depth + 1));
    const types = [].concat(node["@type"] || []);
    if (types.includes("VideoObject")) {
      const name = typeof node.name === "string" ? node.name.slice(0, 200) : "";
      const length = typeof node.duration === "string" ? /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(node.duration) : null;
      const seconds = length ? (+length[1] || 0) * 3600 + (+length[2] || 0) * 60 + (+length[3] || 0) : null;
      for (const key of ["contentUrl", "embedUrl"]) if (typeof node[key] === "string") add(node[key], { title: name, duration: seconds || null, embed: key === "embedUrl" });
    }
    for (const v of Object.values(node)) walkJson(v, depth + 1);
  };
  for (const tag of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { walkJson(JSON.parse(tag.textContent), 0); } catch { /* not valid JSON: ignore */ }
  }
  // 2. Players inside frames (known video sites only, so ad frames are not listed)
  const PLAYER = /^(www\.)?(youtube(-nocookie)?\.com\/embed\/|player\.vimeo\.com\/video\/|dailymotion\.com\/embed\/video\/|streamable\.com\/(e|o)\/|fast\.wistia\.net\/embed\/|(.+\.)?wistia\.com\/medias\/|loom\.com\/embed\/|rumble\.com\/embed\/|player\.twitch\.tv\/|vk\.com\/video_ext|ok\.ru\/videoembed\/|bitchute\.com\/embed\/|archive\.org\/embed\/|player\.bilibili\.com\/|ted\.com\/talks\/|embed\.ted\.com\/|video\.twimg\.com\/|(www\.)?facebook\.com\/plugins\/video|(www\.)?instagram\.com\/(p|reel)\/[^/]+\/embed|(www\.)?tiktok\.com\/embed\/)/i;
  for (const f of document.querySelectorAll("iframe[src], iframe[data-src]")) {
    const src = abs(f.getAttribute("src") || f.getAttribute("data-src"));
    let rest = "";
    try { const u = new URL(src); rest = u.hostname + u.pathname; } catch { continue; }
    if (!PLAYER.test(rest)) continue;
    const r = f.getBoundingClientRect();
    add(src, { embed: true, title: (f.getAttribute("title") || "").trim().slice(0, 200), area: Math.round(r.width * r.height),
      inView: r.bottom > 0 && r.top < innerHeight && r.width > 0, width: Math.round(r.width), height: Math.round(r.height) });
  }
  // 3. Sound players
  for (const a of document.querySelectorAll("audio")) {
    for (const src of [a.currentSrc, a.getAttribute("src"), ...[...a.querySelectorAll("source[src]")].map((x) => x.getAttribute("src"))]) {
      if (src) add(src, { audio: true, duration: Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null });
    }
  }
  return found;
  };
  return out.concat(pageSignals()).slice(0, 60);
}
