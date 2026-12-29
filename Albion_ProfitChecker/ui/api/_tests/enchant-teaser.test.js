// The Enchant Flipper's free preview (api/_lib/enchantTeaser.js) must find the same enchants as the
// page (src/features/enchant-flipper/core/enchant.ts with the standard settings), and only hand out
// the top 3 in Lymhurst.
import { describe, expect, it } from "vitest";
import { ENCHANT_SETTINGS, ENCHANT_TEASER_CITY, enchantTeaser, teaserEnchant, teaserLadder } from "../_lib/enchantTeaser.js";
import { clearLiveCache, createMemoryMarketStore, handleMarket, LIVE_LOCATIONS } from "../_lib/marketLive.js";
import { enchantFlips, enchantFor, ladderOf } from "../../src/features/enchant-flipper/core/enchant";

const NOW = 29_000_000;
const at = (city) => LIVE_LOCATIONS.indexOf(city);

/**
 * A snapshot from { id: { city: cell } } (a cell: [sell, buy] 10 minutes old, or the full 9-long
 * cell with the 5 qualities' listings) and { id: { city: [sold, avg] } }.
 */
function snapOf(prices, volume = {}) {
  const cellOf = (v) => (v.length > 2 ? v : [v[0], NOW - 10, v[1], NOW - 10]);
  return {
    locations: LIVE_LOCATIONS,
    prices: Object.fromEntries(Object.entries(prices).map(([id, rec]) => [id, LIVE_LOCATIONS.map((c) => (rec[c] ? cellOf(rec[c]) : 0))])),
    volume: Object.fromEntries(Object.entries(volume).map(([id, rec]) => [id, LIVE_LOCATIONS.map((c) => rec[c] ?? 0)]))
  };
}

const q = (normal, good, outstanding, excellent, master) => {
  const listed = [normal, good, outstanding, excellent, master].filter(Boolean);
  return [Math.min(...listed), NOW - 10, 0, NOW - 10, normal, good, outstanding, excellent, master];
};

const snap = snapOf(
  {
    T4_BAG: { Lymhurst: q(1000, 1200, 0, 0, 5000), Martlock: [900, 0] },
    "T4_BAG@1": { Lymhurst: q(4000, 4500, 0, 0, 15000), Martlock: [3000, 0] },
    "T4_BAG@2": { Lymhurst: [9000, 0] },
    T4_RUNE: { Lymhurst: [5, 0], Martlock: [4, 0] },
    T4_SOUL: { Thetford: [10, 0] },
    T5_2H_BOW: { Lymhurst: [6000, 0] },
    "T5_2H_BOW@1": { Lymhurst: [60000, 0] },
    T5_RUNE: { Lymhurst: [20, 0] },
    T6_CAPE: { Lymhurst: [10000, 0] },
    "T6_CAPE@1": { Lymhurst: [16000, 0] },
    T6_RUNE: { Lymhurst: [5, 0] }
  },
  {
    "T4_BAG@1": { Lymhurst: [30, 4000], Martlock: [10, 3000] },
    "T4_BAG@2": { Lymhurst: [5, 9000] },
    "T5_2H_BOW@1": { Lymhurst: [3, 60000] },
    "T6_CAPE@1": { Lymhurst: [8, 16000] }
  }
);

const pageOpts = { ...ENCHANT_SETTINGS, search: "" };
const ids = ["T4_BAG", "T5_2H_BOW", "T6_CAPE"];

describe("enchantTeaser", () => {
  it("prices each enchant and its ladder like the page", () => {
    for (const base of ids) {
      for (const city of ["Lymhurst", "Martlock"]) {
        for (const [from, to] of [[0, 1], [0, 2], [1, 2], [0, 3]]) {
          const page = enchantFor(snap, base, at(city), at(city), from, to, pageOpts, NOW);
          expect(teaserEnchant(snap, base, at(city), at(city), from, to, ENCHANT_SETTINGS, NOW), `${base} ${city} ${from}-${to}`).toEqual(page);
          if (page) expect(teaserLadder(snap, page, NOW)).toEqual(ladderOf(snap, page, pageOpts, NOW));
        }
      }
    }
  });

  it("has the page's best Lymhurst enchants, no suspect ones", () => {
    const page = enchantFlips(snap, pageOpts, NOW, (id) => id, "day");
    const teaser = enchantTeaser(snap, NOW);
    expect(teaser.total).toBe(page.length);
    const best = page.filter((f) => f.buyCity === ENCHANT_TEASER_CITY && !f.suspect).slice(0, 3);
    expect(teaser.top).toEqual(best);
    expect(teaser.ladder).toEqual(ladderOf(snap, best[0], pageOpts, NOW));
    // the bow at 10x its cost is suspect
    expect(teaser.top.map((f) => f.base)).toEqual(["T4_BAG", "T6_CAPE"]);
  });
});

describe("/api/market/teaser?tool=enchant", () => {
  it("is public and has only the top 3", async () => {
    clearLiveCache();
    const store = createMemoryMarketStore();
    const deps = { store, now: () => new Date(NOW * 60000), userFromToken: async () => null, premium: async () => false, dailyOf: () => null };
    await store.write("eu", { prices: snap.prices, pricesAt: new Date(NOW * 60000).toISOString(), volume: snap.volume, volumeAt: "x" });
    const answer = await handleMarket("teaser", { method: "GET", query: { region: "eu", tool: "enchant" }, token: null, body: null }, deps);
    expect(answer.status).toBe(200);
    expect(answer.body.top.length).toBeLessThanOrEqual(3);
    expect(answer.body.settings).toEqual(ENCHANT_SETTINGS);
  });
});
