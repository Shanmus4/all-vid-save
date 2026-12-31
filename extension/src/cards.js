// Turns what the network watcher saw plus what the page scan found into the list the popup shows.
import { addItem, classify, dedupeKey, isHttp, pickTitle } from "./media.js";

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** scans: [{frameId, result:[domVideo...]}] from executeScript. netItems: stored network items. */
export function buildCards({ netItems, scans, pageUrl, pageTitle }) {
  const items = netItems.map((i) => ({ ...i }));
  let pageCard = null;
  for (const scan of scans) {
    for (const v of scan.result || []) {
      if (!v || (v.width < 40 || v.height < 40) && !v.duration) continue; // hidden or tracking video
      if (v.src && isHttp(v.src)) {
        const key = dedupeKey(v.src);
        const hit = items.find((i) => i.key === key);
        if (hit) {
          hit.poster = hit.poster || v.poster;
          hit.duration = hit.duration || v.duration;
          hit.domTitle = hit.domTitle || v.title;
        } else {
          const c = classify({ url: v.src, mime: "", size: null, resourceType: "media", status: 200 }) || { kind: "file", mime: "", size: null };
          items.push({ url: v.src, key, kind: c.kind, mime: c.mime, size: null, source: "dom", referer: pageUrl,
            poster: v.poster, duration: v.duration, domTitle: v.title });
        }
      } else if (v.blob) {
        // The player hides the real address. Let yt-dlp work it out from the page the video is on.
        const url = isHttp(v.frameUrl) ? v.frameUrl : pageUrl;
        if (isHttp(url) && !pageCard) {
          pageCard = { url, key: dedupeKey(url), kind: "page", mime: "", size: null, source: "page", referer: "",
            poster: v.poster, duration: v.duration, domTitle: v.title };
        }
      }
    }
  }
  if (pageCard && !items.some((i) => i.key === pageCard.key)) items.unshift(pageCard);
  return items.map((i) => ({
    id: hash(i.key), url: i.url, kind: i.kind, source: i.source, mime: i.mime, size: i.size,
    poster: isHttp(i.poster) ? i.poster : null, duration: i.duration || null, referer: i.referer || null, pageUrl,
    title: pickTitle({ domTitle: i.domTitle, url: i.url, pageTitle }),
  }));
}
