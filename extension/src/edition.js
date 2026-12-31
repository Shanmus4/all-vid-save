// Which build this is. One home for the difference between the two:
//   store: false  the version from GitHub (works with YouTube too, only when the owner of the Mac turns it on)
//   store: true   the Chrome Web Store version: the store forbids YouTube downloads, so YouTube is left out.
// tools/build-store.mjs rewrites the next line when it packs the store zip. Nothing else changes between the two.
export const EDITION = Object.freeze({ store: false });
