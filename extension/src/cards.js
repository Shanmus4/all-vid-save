// Turns what the network watcher saw plus what the page scan found into the list the popup shows.
import { classify, dedupeKey, isHttp, isImageUrl, pickTitle, rankVideos } from "./media.js";

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** scans: [{frameId, result:[domVideo...]}] from executeScript. netItems: stored network items. */
export function buildCards({ netItems, scans, pageUrl, pageTitle }) {
  const items = netItems.map((i) => ({ ...i }));
  let pageCard = null;
  const matched = new Set(); // keys of network items that a <video> on the page accounts for
  const pic = (v) => v.poster || v.frame || ""; // the page's own poster first, then a still we grabbed
  // Rank every video from every frame together, best first, so the main video wins the page card.
  const seenVideos = scans.flatMap((s) => (s.result || []).filter((v) => v && !((v.width < 40 || v.height < 40) && !v.duration)));
  const ranked = rankVideos(seenVideos);
  for (const scan of [{ result: ranked }]) {
    for (const v of scan.result || []) {
      if (v.src && isHttp(v.src)) {
        const key = dedupeKey(v.src);
        const hit = items.find((i) => i.key === key);
        if (hit) {
          matched.add(key);
          hit.poster = hit.poster || pic(v);
          hit.duration = hit.duration || v.duration;
          hit.domTitle = hit.domTitle || v.title;
          hit.role = hit.role === "main" ? "main" : v.role;
        } else {
          const c = classify({ url: v.src, mime: "", size: null, resourceType: "media", status: 200 }) || { kind: "file", mime: "", size: null };
          matched.add(key);
          items.push({ url: v.src, key, kind: c.kind, mime: c.mime, size: null, source: "dom", referer: pageUrl,
            poster: pic(v), duration: v.duration, domTitle: v.title, role: v.role });
        }
      } else if (v.blob) {
        // The player hides the real address. Let yt-dlp work it out from the page the video is on.
        const url = isHttp(v.frameUrl) ? v.frameUrl : pageUrl;
        if (isHttp(url) && !pageCard) {
          pageCard = { url, key: dedupeKey(url), kind: "page", mime: "", size: null, source: "page", referer: "",
            poster: pic(v), duration: v.duration, domTitle: v.title, role: v.role };
        }
      }
    }
  }
  if (pageCard && !items.some((i) => i.key === pageCard.key)) items.unshift(pageCard);
  // The network sees the file, the page sees the picture, and the two cannot be matched by address (Reddit hides
  // its video in a shadow root). Match by length instead: same length within 1.5 s means the same video.
  const withPic = seenVideos.filter((v) => isImageUrl(pic(v)) && v.duration);
  for (const i of items) {
    if (isImageUrl(i.poster)) continue;
    // a file with no known length can only be matched when the page shows one video with a picture
    const twin = i.duration ? withPic.find((v) => Math.abs(v.duration - i.duration) <= 1.5)
      : (i.kind === "file" && seenVideos.length === 1 ? seenVideos.find((v) => isImageUrl(pic(v))) : null);
    if (twin) i.poster = pic(twin);
  }
  // A page with exactly one video: every bare card is that video, so the picture the page shares (og:image) fits.
  const pageImage = seenVideos.map((v) => v.pageImage).find(isHttp);
  if (pageImage && seenVideos.length === 1) for (const i of items) if (!isImageUrl(i.poster)) i.poster = pageImage;
  // One main player that hides its address (blob) plus streams the page's own <video> tags do not explain:
  // those streams are very likely that same video. The popup hides them until their details say otherwise.
  const hiddenMain = ranked.filter((v) => v.blob && (v.role || "main") === "main");
  if (pageCard && hiddenMain.length === 1 && items.includes(pageCard)) {
    for (const i of items) if (i !== pageCard && i.source === "network" && !matched.has(i.key)) i.twinKey = pageCard.key;
  }
  const cards = items.map((i) => ({
    id: hash(i.key), twinOf: i.twinKey ? hash(i.twinKey) : null, url: i.url, kind: i.kind, source: i.source, mime: i.mime, size: i.size,
    poster: isImageUrl(i.poster) ? i.poster : null, duration: i.duration || null, referer: i.referer || null, pageUrl,
    title: pickTitle({ domTitle: i.domTitle, url: i.url, pageTitle }),
    // Videos the page scan never matched stay "main": we know nothing against them.
    role: i.role || "main",
  }));
  return [...cards.filter((c) => c.role === "main"), ...cards.filter((c) => c.role === "minor")];
}
