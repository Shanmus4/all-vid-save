// Draws the All Vid Save icon (orange flame, dark download arrow) into PNG files. No outside tools needed.
// Run: node tools/make-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "icons");
mkdirSync(out, { recursive: true });

let flame = [[12.4,1.8],[14.2,5.5],[16.2,8.5],[18,11.5],[18.6,15.3],[17.2,19.2],[14.8,21.6],[12,22.2],[9.2,21.6],[6.8,19.2],[5.4,15.3],[6.2,12.2],[8.2,9.6],[10.2,7.2],[11.4,4.6]];
for (let n = 0; n < 3; n++) { // Chaikin: round off the corners
  const next = [];
  for (let i = 0; i < flame.length; i++) {
    const a = flame[i], b = flame[(i + 1) % flame.length];
    next.push([0.75*a[0]+0.25*b[0], 0.75*a[1]+0.25*b[1]], [0.25*a[0]+0.75*b[0], 0.25*a[1]+0.75*b[1]]);
  }
  flame = next;
}
const arrow = [[[12,11.4],[12,17.6]], [[9.4,15],[12,17.6]], [[14.6,15],[12,17.6]]];
const ARROW_W = 2.1;

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segDist(px, py, [[ax, ay], [bx, by]]) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function png(size) {
  const SS = 4, scale = size / 24, raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let fl = 0, ar = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = (x + (sx + 0.5) / SS) / scale, py = (y + (sy + 0.5) / SS) / scale;
        const onArrow = arrow.some((s) => segDist(px, py, s) <= ARROW_W / 2);
        if (onArrow) ar++; else if (inside(flame, px, py)) fl++;
      }
      const n = SS * SS, i = y * (size * 4 + 1) + 1 + x * 4;
      const a = (fl + ar) / n;
      const mix = (c1, c2) => (a ? Math.round((c1 * fl + c2 * ar) / (fl + ar)) : 0);
      raw[i] = mix(0xff, 0x1a); raw[i + 1] = mix(0x7a, 0x1a); raw[i + 2] = mix(0x1a, 0x1a); raw[i + 3] = Math.round(a * 255);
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
const d = "M" + flame.map(([x, y]) => x.toFixed(2) + " " + y.toFixed(2)).join("L") + "Z";
writeFileSync(join(out, "logo-path.txt"), d + "\n");
console.log("icons written");
