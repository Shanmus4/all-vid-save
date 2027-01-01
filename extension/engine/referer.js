// Some sites hand out video only to requests that look like they come from their own page. The browser does not let a
// fetch set Referer, so while a job runs we add a temporary rule that sets it for the video's own hosts (and only those).
// The rule lives in memory only, is limited to requests that come from the extension itself (tabId -1), and is removed at the end.
const NO_TAB = -1;
let nextId = 5000;

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return null; } };
const originOf = (u) => { try { return new URL(u).origin; } catch { return null; } };

export function createReferer(dnr = globalThis.chrome?.declarativeNetRequest) {
  return {
    /** Returns {add(urls), release()}. Does nothing when there is no referer or no permission. */
    async use(urls, referer) {
      const origin = originOf(referer);
      if (!dnr || !origin || !/^https?:/.test(referer)) return { add: async () => {}, release: async () => {} };
      const id = nextId++;
      const hosts = new Set();
      const write = async () => {
        await dnr.updateSessionRules({
          removeRuleIds: [id],
          addRules: [{ id, priority: 1,
            action: { type: "modifyHeaders", requestHeaders: [
              { header: "referer", operation: "set", value: referer },
              { header: "origin", operation: "set", value: origin }] },
            condition: { requestDomains: [...hosts], resourceTypes: ["xmlhttprequest", "media", "other"], tabIds: [NO_TAB] } }],
        });
      };
      const add = async (list) => {
        const before = hosts.size;
        for (const u of list) { const h = hostOf(u); if (h) hosts.add(h); }
        if (hosts.size !== before) await write();
      };
      await add(urls);
      return { add, release: () => (hosts.size ? dnr.updateSessionRules({ removeRuleIds: [id] }).catch(() => {}) : Promise.resolve()) };
    },
  };
}
