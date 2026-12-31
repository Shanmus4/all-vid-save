// Draws the low poly header texture into extension/assets/facets.svg. Same seed, same picture.
// Run: node tools/make-facets.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const W = 360, H = 136, COLS = 8, ROWS = 3;
const SHADES = ["#b7ee1a", "#c2f624", "#c8ff2e", "#d3ff52", "#dcff74", "#a9df10"];
let seed = 20261231;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const cw = W / COLS, ch = H / ROWS;
const pts = [];
for (let r = 0; r <= ROWS; r++) {
  pts.push([]);
  for (let c = 0; c <= COLS; c++) {
    const edge = c === 0 || c === COLS || r === 0 || r === ROWS;
    pts[r].push([c * cw + (c === 0 || c === COLS ? 0 : (rnd() - 0.5) * cw * 0.7), r * ch + (r === 0 || r === ROWS ? 0 : (rnd() - 0.5) * ch * 0.7)]);
  }
}
const polys = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const a = pts[r][c], b = pts[r][c + 1], d = pts[r + 1][c], e = pts[r + 1][c + 1];
  const tris = rnd() < 0.5 ? [[a, b, d], [b, e, d]] : [[a, b, e], [a, e, d]];
  for (const t of tris) {
    // light comes from the top left: shade drifts lighter that way, with some luck on top
    const cx = (t[0][0] + t[1][0] + t[2][0]) / 3 / W, cy = (t[0][1] + t[1][1] + t[2][1]) / 3 / H;
    const i = Math.max(0, Math.min(SHADES.length - 1, Math.round(4.2 - (cx * 2.4 + cy * 1.6) + (rnd() - 0.5) * 2.4)));
    const fill = SHADES[i];
    polys.push(`<polygon fill="${fill}" stroke="${fill}" stroke-width=".6" points="${t.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}"/>`);
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${polys.join("")}</svg>\n`;
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "assets");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "facets.svg"), svg);
console.log("facets written, " + polys.length + " shapes, " + svg.length + " bytes");
