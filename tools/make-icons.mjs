// Draws the All Vid Save icon (a play triangle pointing down onto a tray pill, on a black tile) into PNG files.
// No outside tools needed. Same shapes as the logo in popup.html and docs/work/T17/a-drop-play.svg.
// Run: node tools/make-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "icons");
mkdirSync(out, { recursive: true });

const TILE = [0x11, 0x11, 0x11], GREEN = [0x7f, 0xd4, 0x8b], LILAC = [0xc8, 0xb4, 0xfb];
const TILE_R = 64; // on a 256 grid
const tri = [[82, 78], [174, 78], [128, 156]], TRI_R = 11; // triangle with a round 11 unit rim
const bar = [[83, 207], [173, 207]], BAR_R = 11; // tray pill

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
const inTile = (x, y) => {
  const cx = Math.min(Math.max(x, TILE_R), 256 - TILE_R), cy = Math.min(Math.max(y, TILE_R), 256 - TILE_R);
  return Math.hypot(x - cx, y - cy) <= TILE_R;
};
const inTri = (x, y) => inside(tri, x, y) || [0, 1, 2].some((k) => segDist(x, y, tri[k], tri[(k + 1) % 3]) <= TRI_R);
const inBar = (x, y) => segDist(x, y, bar[0], bar[1]) <= BAR_R;

function png(size, art = size) {
  // art: the size of the drawing inside the square. The store icon is 96 inside 128 (16 px of clear edge on each side).
  const SS = 4, scale = art / 256, pad = (size - art) / 2, raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let g = 0, l = 0, t = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = (x - pad + (sx + 0.5) / SS) / scale, py = (y - pad + (sy + 0.5) / SS) / scale;
        if (!inTile(px, py)) continue;
        t++;
        if (inTri(px, py)) g++; else if (inBar(px, py)) l++;
      }
      const n = SS * SS, i = y * (size * 4 + 1) + 1 + x * 4, rest = t - g - l;
      for (let k = 0; k < 3; k++) raw[i + k] = t ? Math.round((TILE[k] * rest + GREEN[k] * g + LILAC[k] * l) / t) : 0;
      raw[i + 3] = Math.round((t / n) * 255);
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
for (const s of [16, 32, 48]) writeFileSync(join(out, `icon${s}.png`), png(s));
writeFileSync(join(out, "icon128.png"), png(128, 96)); // Chrome Web Store rule: 96 px drawing, 16 px clear edge
console.log("store icon uses 96 of 128");
console.log("icons written");
