// Big block numerals for the header. Seven bars with small gaps between them, so the digits
// read like spray stencil: every bar is cut off from the next, like the bridges in a stencil.
const NS = "http://www.w3.org/2000/svg";
const T = 11, W = 46, H = 84, G = 2.5, SPACE = 10; // bar thickness, digit size, gap between bars, gap between digits

// a bar is a stretched hexagon so its ends come to a point
const hbar = (x, y, len) => [[x, y + T / 2], [x + T / 2, y], [x + len - T / 2, y], [x + len, y + T / 2], [x + len - T / 2, y + T], [x + T / 2, y + T]];
const vbar = (x, y, len) => [[x + T / 2, y], [x + T, y + T / 2], [x + T, y + len - T / 2], [x + T / 2, y + len], [x, y + len - T / 2], [x, y + T / 2]];

const HLEN = W - T - 2 * G, VLEN = H / 2 - T / 2 - 2 * G;
const BARS = {
  a: hbar(T / 2 + G, 0, HLEN),
  g: hbar(T / 2 + G, (H - T) / 2, HLEN),
  d: hbar(T / 2 + G, H - T, HLEN),
  f: vbar(0, T / 2 + G, VLEN),
  b: vbar(W - T, T / 2 + G, VLEN),
  e: vbar(0, H / 2 + G, VLEN),
  c: vbar(W - T, H / 2 + G, VLEN),
};
const DIGITS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];

/** numerals(7) -> an <svg> of big block digits. Each digit drops in with a small stagger. */
export function numerals(value) {
  const text = String(Math.max(0, Math.min(99, Math.floor(value))));
  const svg = document.createElementNS(NS, "svg");
  const width = text.length * W + (text.length - 1) * SPACE;
  svg.setAttribute("viewBox", `0 0 ${width} ${H}`);
  svg.setAttribute("aria-hidden", "true");
  [...text].forEach((ch, i) => {
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "dg");
    g.style.setProperty("--d", String(i));
    g.setAttribute("transform", `translate(${i * (W + SPACE)} 0)`);
    [...DIGITS[Number(ch)]].forEach((bar, k) => {
      const p = document.createElementNS(NS, "polygon");
      p.style.setProperty("--k", String(k));
      p.setAttribute("points", BARS[bar].map((q) => q.join(",")).join(" "));
      g.append(p);
    });
    svg.append(g);
  });
  return svg;
}
