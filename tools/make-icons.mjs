// Draws the All Vid Save icon (a V cut into two shards on a dark tile) into PNG files. No outside tools needed.
// The V doubles as a download chevron. Same shapes as the header logo in popup.html.
// Run: node tools/make-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "icons");
mkdirSync(out, { recursive: true });

const INK = [0x0d, 0x11, 0x0a], LEFT = [0xc8, 0xff, 0x2e], RIGHT = [0x8f, 0xbf, 0x1c];
// Drawn on a 256 grid: edges at exactly 60 degrees, a 10 unit gap between the shards.
const left = [[28, 44], [103, 44], [123, 78.6], [123, 208.5]];
const right = [[228, 44], [153, 44], [133, 78.6], [133, 208.5]];
const TILE_R = 56, PAD = 0.2; // tile corner radius; the V takes the middle 60 percent of the tile

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function inTile(x, y) {
  const cx = Math.min(Math.max(x, TILE_R), 256 - TILE_R), cy = Math.min(Math.max(y, TILE_R), 256 - TILE_R);
  return Math.hypot(x - cx, y - cy) <= TILE_R;
}
function png(size) {
  const SS = 4, scale = size / 256, raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let l = 0, r = 0, t = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = (x + (sx + 0.5) / SS) / scale, py = (y + (sy + 0.5) / SS) / scale;
        if (!inTile(px, py)) continue;
        t++;
        // map the tile to the V's own grid so the V sits in the middle with room around it
        const vx = (px - 128) / (1 - 2 * PAD) + 128, vy = (py - 128) / (1 - 2 * PAD) + 128 - 4;
        if (inside(left, vx, vy)) l++; else if (inside(right, vx, vy)) r++;
      }
      const n = SS * SS, i = y * (size * 4 + 1) + 1 + x * 4;
      const ink = t - l - r;
      for (let k = 0; k < 3; k++) raw[i + k] = t ? Math.round((INK[k] * ink + LEFT[k] * l + RIGHT[k] * r) / t) : 0;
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
for (const s of [16, 32, 48, 128]) writeFileSync(join(out, `icon${s}.png`), png(s));
console.log("icons written");
