// Turns what the network watcher saw plus what the page scan found into the list the popup shows.
import { classify, dedupeKey, isDrmSite, isHttp, isImageUrl, isBlockedHere, isPlayerChunk, pickTitle, playlistUrls, rankVideos, studioWatchUrl } from "./media.js";

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; } catch { return true; }
}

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
  const seenVideos = scans.flatMap((s) => (s.result || []).filter((v) => v && (v.signal || !((v.width < 40 || v.height < 40) && !v.duration))));
  const ranked = rankVideos(seenVideos);
  for (const scan of [{ result: ranked }]) {
    for (const v of scan.result || []) {
      if (v.signal && v.embed && isHttp(v.src)) {
        // A player in a frame: hand its address to the helper, which knows the big video sites.
        const key = dedupeKey(v.src);
        if (!items.some((i) => i.key === key)) {
          items.push({ url: v.src, key, kind: "page", mime: "", size: null, source: "page", referer: pageUrl, embed: true,
            poster: pic(v), duration: v.duration, domTitle: v.title, role: v.role });
        }
      } else if (v.src && isHttp(v.src) && isPlayerChunk(v.src)) {
        // The player's own stream piece: the real video is reached from the page or its embed, never from this.
        if (isHttp(pageUrl) && !pageCard) pageCard = { url: pageUrl, key: dedupeKey(pageUrl), kind: "page", mime: "", size: null, source: "page", referer: "",
          poster: pic(v), duration: v.duration, domTitle: v.title, role: v.role, embed: false, drm: !!v.drm };
      } else if (v.src && isHttp(v.src)) {
        const key = dedupeKey(v.src);
        const hit = items.find((i) => i.key === key);
        if (hit) {
          matched.add(key);
          hit.poster = hit.poster || pic(v);
          hit.duration = hit.duration || v.duration;
          hit.domTitle = hit.domTitle || v.title;
          hit.role = hit.role === "main" ? "main" : v.role;
        } else {
          // A <video> tag's own address is a video whatever it is called. A metadata address only counts when it looks like media.
          const c = classify({ url: v.src, mime: "", size: null, resourceType: v.signal ? "" : "media", status: 200 })
            || (v.signal ? null : { kind: "file", mime: "", size: null });
          if (!c) continue; // a metadata address that is not a media address: the page card or network list covers it
          matched.add(key);
          items.push({ url: v.src, key, kind: c.kind, mime: c.mime, size: null, source: "dom", referer: pageUrl,
            poster: pic(v), duration: v.duration, domTitle: v.title, role: v.role });
        }
      } else if (v.blob) {
        // The player hides the real address. Let yt-dlp work it out from the page the video is on.
        const url = isHttp(v.frameUrl) ? v.frameUrl : pageUrl;
        if (isHttp(url) && !pageCard) {
          pageCard = { url, key: dedupeKey(url), kind: "page", mime: "", size: null, source: "page", referer: "",
            poster: pic(v), duration: v.duration, domTitle: v.title, role: v.role, embed: !sameOrigin(url, pageUrl), drm: !!v.drm };
        }
      }
    }
  }
  // A YouTube Studio page is the owner's view of a public video: ask for it by its watch address.
  const watch = studioWatchUrl(pageUrl);
  if (watch) {
    const id = new URL(watch).searchParams.get("v");
    if (!items.some((i) => i.url.includes(id))) items.unshift({ url: watch, key: dedupeKey(watch), kind: "page", mime: "", size: null, source: "page",
      referer: "", poster: "", duration: null, domTitle: "", role: "main" });
    pageCard = null; // Studio's own address is not a video address
  }
  if (pageCard && !items.some((i) => i.key === pageCard.key)) items.unshift(pageCard);
  // A playlist address (a YouTube list=, /playlist/ pages) gets its own card. The popup asks the helper and
  // hides the card again when the address turns out to be one video or fails.
  for (const url of playlistUrls(pageUrl)) {
    const key = dedupeKey(url);
    if (!items.some((i) => i.key === key)) items.unshift({ url, key, kind: "playlist", mime: "", size: null, source: "page", referer: pageUrl,
      poster: "", duration: null, domTitle: "", role: "main" });
  }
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
    poster: isImageUrl(i.poster) ? i.poster : null, duration: i.duration || null, referer: i.referer || null, pageUrl, embed: !!i.embed, drm: !!i.drm || isDrmSite(i.url) || isDrmSite(pageUrl),
    title: pickTitle({ domTitle: i.domTitle, url: i.url, pageTitle }),
    // Videos the page scan never matched stay "main": we know nothing against them.
    role: i.role || "main",
  }));
  // The store edition leaves YouTube out entirely (the store forbids YouTube downloads): no card, whatever way it came in.
  const allowed = cards.filter((c) => !isBlockedHere(c.url) && !isBlockedHere(c.pageUrl));
  return [...allowed.filter((c) => c.role === "main"), ...allowed.filter((c) => c.role === "minor")];
}
