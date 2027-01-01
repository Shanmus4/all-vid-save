// A very small XML reader, just enough for DASH manifests. No DOM, so it also runs in the background worker and in tests.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
  if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENTITIES[e.toLowerCase()] ?? m;
});
const local = (name) => name.slice(name.indexOf(":") + 1); // "cenc:pssh" -> "pssh"
const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Returns the root element: {name, attrs, children, text}. Names and attribute names lose their prefix. */
export function parseXml(text) {
  const top = { name: "#top", attrs: {}, children: [], text: "" };
  const stack = [top];
  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(String(text)))) {
    const cur = stack[stack.length - 1];
    if (m[1] !== undefined) cur.text += m[1];
    else if (m[2] !== undefined) { if (stack.length > 1) stack.pop(); }
    else if (m[3] !== undefined) {
      const el = { name: local(m[3]), attrs: {}, children: [], text: "" };
      ATTR.lastIndex = 0;
      let a;
      while ((a = ATTR.exec(m[4] || ""))) el.attrs[local(a[1])] = decode(a[2] ?? a[3] ?? "");
      cur.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined) cur.text += decode(m[6]);
  }
  return top.children[0] || null;
}

export const kids = (el, name) => (el ? el.children.filter((c) => c.name === name) : []);
export const kid = (el, name) => kids(el, name)[0] || null;
