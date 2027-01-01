// Version numbers like "0.7.3". Pure, so it can be tested in Node.
/** True when version a is higher than b. Anything that is not dotted numbers counts as "not newer". */
export function isNewerVersion(a, b) {
  const part = (v) => (/^\d+(\.\d+){0,3}$/.test(String(v)) ? String(v).split(".").map(Number) : null);
  const x = part(a), y = part(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  return false;
}
