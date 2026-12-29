// "Live + daily" (api/_lib/dailyFill.js): the gaps of a live snapshot filled with the daily data.
import { describe, expect, it } from "vitest";
import { dailyFromFiles, fillSnapshot, isDailyAt, withSales } from "../_lib/dailyFill.js";
import { DAILY_REGIONS } from "../_lib/dailyPrices.js";
import { REGION_IDS } from "../_lib/regions.js";

const NOW = 29_000_000;
const BM = 0;
const LYM = 1;
const MART = 2;
const THET = 3;
const locations = ["Black Market", "Lymhurst", "Martlock", "Thetford"];
const daily = (prices) => ({ at: NOW - 30 * 60, prices: new Map(Object.entries(prices)) });
const fill = (prices, volume, files, options) => fillSnapshot({ locations, prices, volume }, files, { maxAgeH: 24, now: NOW, ...options }).prices;

describe("fillSnapshot", () => {
  it("keeps a live price and fills what is missing or too old", () => {
    const live = [0, [1000, NOW - 10, 900, NOW - 10], [1100, NOW - 30 * 60, 0, 0], 0];
    const cells = fill({ T4_BAG: live }, {}, daily({ T4_BAG: { Lymhurst: 1, Martlock: 1200, Thetford: 1300 } })).T4_BAG;
    expect(cells[LYM]).toEqual(live[LYM]);
    expect(cells[MART][0]).toBe(1200);
    expect(cells[THET][0]).toBe(1300);
    expect([cells[LYM][1], cells[MART][1], cells[THET][1]].map(isDailyAt)).toEqual([false, true, true]);
    expect(cells[BM]).toBe(0);
  });

  it("the Black Market and what the files do not have count with the 7-day average", () => {
    const volume = { T4_BAG: [[12, 2000], [5, 990], 0, 0], T4_RUNE: [0, [900, 7], 0, 0] };
    const out = fill({}, volume, daily({ T4_BAG: { Lymhurst: 1000 } }));
    expect(out.T4_BAG[BM].slice(0, 3)).toEqual([0, 0, 2000]);
    expect(isDailyAt(out.T4_BAG[BM][3])).toBe(true);
    // the file has the bag: its price, not the average
    expect(out.T4_BAG[LYM][0]).toBe(1000);
    expect(out.T4_RUNE[LYM][0]).toBe(7);
    // a live buy order wins over the average, also over a higher one
    const seen = [0, 0, 1500, NOW - 60];
    expect(fill({ T4_BAG: [seen, 0, 0, 0] }, volume, null).T4_BAG[BM].slice(2)).toEqual([1500, NOW - 60]);
  });

  it("drops a daily price far above the other cities, never a live one", () => {
    const cells = fill({ T4_BAG: [0, 0, 0, [5000, NOW, 0, 0]] }, {}, daily({ T4_BAG: { Lymhurst: 1000, Martlock: 1100 } })).T4_BAG;
    expect(cells[THET][0]).toBe(5000);
    expect(fill({}, {}, daily({ T4_BAG: { Lymhurst: 1000, Martlock: 1100, Thetford: 5000 } })).T4_BAG[THET]).toBe(0);
  });

  it("only daily: live prices do not count, and the snapshot stays as it was", () => {
    const prices = { T4_BAG: [0, [1000, NOW, 0, 0], 0, 0] };
    const before = structuredClone(prices);
    expect(fill(prices, {}, daily({ T4_BAG: { Lymhurst: 1200 } }), { live: false }).T4_BAG[LYM][0]).toBe(1200);
    expect(prices).toEqual(before);
  });

  it("without sales in the snapshot the Black Market's come from the daily data, else the snapshot's stay", () => {
    const files = { ...daily({ T4_BAG: { Lymhurst: 1000 } }), sales: new Map([["T4_BAG", [12, 2000]]]) };
    const bare = { locations, prices: { T4_BAG: [0, [1000, NOW, 0, 0], 0, 0] }, volume: {} };
    const filled = fillSnapshot(bare, files, { maxAgeH: 24, now: NOW });
    expect(filled.volume.T4_BAG).toEqual([[12, 2000], 0, 0, 0]);
    expect(filled.prices.T4_BAG[BM][2]).toBe(2000);
    expect(withSales(bare, files).prices).toBe(bare.prices);
    const own = { ...bare, volume: { T5_BAG: [[3, 10], 0, 0, 0] } };
    expect(withSales(own, files)).toBe(own);
    expect(withSales(bare, null)).toBe(bare);
  });

  it("keeps the qualities of a fresh listing", () => {
    const graded = [1000, NOW, 0, 0, 1000, 1200, 0, 0, 0];
    expect(fill({ T4_BAG: [0, graded, 0, 0] }, {}, null).T4_BAG[LYM]).toEqual(graded);
  });
});

describe("the daily files", () => {
  it("every server has its files in the function", () => {
    expect([...DAILY_REGIONS].sort()).toEqual([...REGION_IDS].sort());
  });

  it("become one map", () => {
    const { at, prices } = dailyFromFiles(
      { generatedAt: "2026-12-28T10:00:00Z", items: [{ itemId: "T4_BAG", prices: { Lymhurst: 10 } }] },
      { generatedAt: "2026-12-28T09:00:00Z", items: [{ itemId: "T4_CLOTH", prices: { Lymhurst: 5 } }] },
      { items: [{ itemId: "T4_ARTEFACT", city: "Lymhurst", price: 7 }, { itemId: "T4_NONE", price: 0 }] }
    );
    expect(at).toBe(Date.parse("2026-12-28T09:00:00Z") / 60000);
    expect([...prices.keys()]).toEqual(["T4_BAG", "T4_CLOTH", "T4_ARTEFACT"]);
  });
});
