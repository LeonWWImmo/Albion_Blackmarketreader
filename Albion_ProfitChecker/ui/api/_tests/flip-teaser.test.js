// The City Flipper's free preview (api/_lib/flipTeaser.js) must find the same flips as the page
// (src/features/city-flipper/core/flips.ts with the standard settings), and only hand out the top 3
// out of Lymhurst.
import { describe, expect, it } from "vitest";
import { fillSnapshot, isDailyAt } from "../_lib/dailyFill.js";
import { FLIP_CITIES, FLIP_SETTINGS, FLIP_TEASER_CITY, flipTeaser, teaserRoute } from "../_lib/flipTeaser.js";
import { clearLiveCache, createMemoryMarketStore, handleMarket, LIVE_LOCATIONS } from "../_lib/marketLive.js";
import { bestPerItem, cityPotential, computeRoutes, routeFor } from "../../src/features/city-flipper/core/flips";

const NOW = 29_000_000;
const BM = "Black Market";

/** A snapshot from { id: { city: [sell, buy] } } (10 minutes old) and { id: { city: [sold, avg] } }. */
function snapOf(prices, volume = {}) {
  return {
    locations: LIVE_LOCATIONS,
    prices: Object.fromEntries(Object.entries(prices).map(([id, rec]) => [id, LIVE_LOCATIONS.map((c) => (rec[c] ? [rec[c][0], NOW - 10, rec[c][1], NOW - 10] : 0))])),
    volume: Object.fromEntries(Object.entries(volume).map(([id, rec]) => [id, LIVE_LOCATIONS.map((c) => rec[c] ?? 0)]))
  };
}

const snap = snapOf(
  {
    T4_BAG: { Lymhurst: [1000, 0], Martlock: [900, 0], [BM]: [0, 1500] },
    "T5_BAG@1": { Lymhurst: [5000, 0], Thetford: [5200, 0], [BM]: [0, 7000] },
    T6_2H_BOW: { Lymhurst: [20000, 0], [BM]: [0, 24000] },
    T7_HEAD_PLATE_SET1: { Lymhurst: [40000, 0], [BM]: [0, 41000] },
    T8_MAIN_SWORD: { Lymhurst: [100, 0], [BM]: [0, 90000] },
    T4_CAPE: { Lymhurst: [2000, 0], Bridgewatch: [1800, 0], [BM]: [0, 3000] }
  },
  {
    T4_BAG: { [BM]: [30, 1500], Martlock: [12, 950] },
    "T5_BAG@1": { [BM]: [12, 7000] },
    T6_2H_BOW: { [BM]: [3, 24000] },
    T7_HEAD_PLATE_SET1: { [BM]: [50, 41000] },
    T8_MAIN_SWORD: { [BM]: [2, 90000] },
    T4_CAPE: { [BM]: [0, 3000] }
  }
);

const pageOpts = { ...FLIP_SETTINGS, search: "" };

describe("flipTeaser", () => {
  it("prices each route like the page", () => {
    for (const id of Object.keys(snap.prices)) {
      for (let s = 0; s < LIVE_LOCATIONS.length; s += 1) {
        for (let t = 0; t < LIVE_LOCATIONS.length; t += 1) {
          expect(teaserRoute(id, snap, s, t, FLIP_SETTINGS, NOW), `${id} ${s}->${t}`).toEqual(routeFor(id, snap, s, t, pageOpts, NOW));
        }
      }
    }
  });

  it("has the page's city cards and its best Lymhurst flips", () => {
    const routes = computeRoutes(snap, pageOpts, NOW, (id) => id).filter((r) => r.to === FLIP_SETTINGS.to);
    const page = FLIP_CITIES.map((city) => ({ city, ...cityPotential(routes, city) }));
    const teaser = flipTeaser(snap, NOW);
    expect(teaser.cities).toEqual(page.map((c) => ({ ...c, perDay: Math.round(c.perDay) })));
    const best = bestPerItem(routes.filter((r) => r.from === FLIP_TEASER_CITY && !r.suspect), "silver").slice(0, 3);
    expect(teaser.top.map((f) => [f.id, f.from, f.to, f.profit])).toEqual(best.map((f) => [f.id, f.from, f.to, f.profit]));
    // the suspect sword and the cape nobody buys are not in it
    expect(teaser.top.map((f) => f.id)).toEqual(["T6_2H_BOW", "T5_BAG@1", "T4_BAG"]);
  });
});

describe("a server with few fresh prices", () => {
  it("still has flips in the preview, the same as the page's Live + daily", () => {
    // the live prices are two days old; the daily files have the cities, the averages the Black Market
    const old = structuredClone(snap);
    for (const cells of Object.values(old.prices)) for (const cell of cells) if (cell) cell[1] = cell[3] = NOW - 48 * 60;
    const daily = { at: NOW - 30 * 60, prices: new Map([["T4_BAG", { Lymhurst: 1000 }], ["T5_BAG@1", { Lymhurst: 5000, Thetford: 5200 }], ["T6_2H_BOW", { Lymhurst: 20000 }]]) };
    const market = fillSnapshot(old, daily, { maxAgeH: 24, now: NOW });
    const routes = computeRoutes(market, { ...pageOpts, maxAgeH: Infinity }, NOW, (id) => id).filter((r) => r.to === BM && r.from === FLIP_TEASER_CITY && !r.suspect);
    const teaser = flipTeaser(old, NOW, daily);
    expect(teaser.top.map((f) => f.id)).toEqual(["T6_2H_BOW", "T5_BAG@1", "T4_BAG"]);
    expect(teaser.top.map((f) => [f.id, f.profit])).toEqual(bestPerItem(routes, "silver").slice(0, 3).map((f) => [f.id, f.profit]));
    expect(teaser.top.every((f) => isDailyAt(f.buyAt) && isDailyAt(f.sellAt))).toBe(true);
    // only live prices: nothing left
    expect(computeRoutes(old, pageOpts, NOW, (id) => id)).toEqual([]);
  });
});

describe("/api/market/teaser?tool=flips", () => {
  it("is public, cached by the CDN, and has only the top 3", async () => {
    clearLiveCache();
    const store = createMemoryMarketStore();
    const deps = { store, now: () => new Date(NOW * 60000), userFromToken: async () => null, premium: async () => false, dailyOf: () => null };
    const call = (query) => handleMarket("teaser", { method: "GET", query, token: null, body: null }, deps);
    await store.write("eu", { prices: snap.prices, pricesAt: new Date(NOW * 60000).toISOString(), volume: snap.volume, volumeAt: "x" });
    expect((await call({ region: "eu", tool: "nope" })).status).toBe(400);
    const answer = await call({ region: "eu", tool: "flips" });
    expect(answer.status).toBe(200);
    expect(answer.maxAge).toBeGreaterThan(0);
    expect(answer.body.top.length).toBeLessThanOrEqual(3);
    expect(answer.body.settings).toEqual(FLIP_SETTINGS);
    // the City Crafter's preview is still the default
    expect((await call({ region: "eu" })).body.cities[0].top).toBeDefined();
  });
});
