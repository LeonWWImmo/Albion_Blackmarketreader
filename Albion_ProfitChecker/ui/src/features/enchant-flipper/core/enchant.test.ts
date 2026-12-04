import { describe, expect, it } from "vitest";
import type { LiveCell, LiveSnapshot } from "@shared/live/liveData";
import { enchantCount, enchantFlips, enchantFor, ladderOf, materialPrice, qualityPrice, SAME_CITY, sellPrice, type EnchantOptions } from "./enchant";

const LOCATIONS = ["Black Market", "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];
const NOW = 1_000_000;
const SEEN = NOW - 10;
const MARTLOCK = 5;
const LYMHURST = 4;

/** a cell with only Normal listed: [sell, sellAt, buy, buyAt] */
const plain = (sell: number, buy = 0, at = SEEN): LiveCell => [sell, sell ? at : 0, buy, buy ? at : 0];
/** a cell with a price per quality (Normal .. Masterpiece) */
const byQuality = (q: [number, number, number, number, number], buy = 0, at = SEEN): LiveCell => {
  const listed = q.filter(Boolean);
  return [Math.min(...listed), at, buy, buy ? at : 0, ...q];
};
const inCity = (at: number, cell: LiveCell): LiveCell[] => LOCATIONS.map((_, i) => (i === at ? cell : 0));
/** sold a day in one market */
const soldIn = (at: number, sold: number): Array<0 | [number, number]> => LOCATIONS.map((_, i) => (i === at ? [sold, 0] : 0));

const snap = (prices: LiveSnapshot["prices"], volume: LiveSnapshot["volume"] = {}): LiveSnapshot => ({
  region: "eu",
  locations: LOCATIONS,
  pricesAt: "2026-12-04T19:00:00Z",
  volumeAt: null,
  prices,
  volume
});

const OPTS: EnchantOptions = { mode: "order", albionPremium: true, maxAgeH: 6, minProfitPct: 0, minSold: 0, tier: "ALL", buyCity: "ALL", sellCity: SAME_CITY, from: "ALL", search: "" };
const FEE = 0.04 + 0.025;

describe("enchantCount", () => {
  it("knows the runes a step takes by the kind of gear, for every tier", () => {
    expect(enchantCount("T4_MAIN_SWORD")).toBe(288);
    expect(enchantCount("T8_2H_BOW")).toBe(384);
    expect(enchantCount("T5_BAG")).toBe(192);
    expect(enchantCount("T6_HEAD_PLATE_SET1")).toBe(96);
    expect(enchantCount("T4_RUNE")).toBe(0);
  });
});

describe("qualityPrice", () => {
  it("reads the quality prices, and a Normal-only cell as Normal", () => {
    expect(qualityPrice(byQuality([0, 1200, 1500, 0, 0]), 2)).toBe(1200);
    expect(qualityPrice(byQuality([0, 1200, 1500, 0, 0]), 1)).toBe(0);
    expect(qualityPrice(plain(900), 1)).toBe(900);
    expect(qualityPrice(plain(900), 2)).toBe(0);
    expect(qualityPrice(0 as unknown as LiveCell, 1)).toBe(0);
  });
});

describe("sellPrice", () => {
  it("asks no more than a better quality is listed for", () => {
    expect(sellPrice(byQuality([38_000, 36_000, 0, 0, 0]), 1)).toBe(36_000);
    expect(sellPrice(byQuality([30_000, 36_000, 0, 0, 0]), 1)).toBe(30_000);
    expect(sellPrice(byQuality([0, 36_000, 0, 0, 0]), 1)).toBe(0);
    expect(sellPrice(plain(900), 1)).toBe(900);
  });
});

describe("materialPrice", () => {
  it("takes the city's price, else the cheapest fresh other city, never the Black Market", () => {
    const s = snap({ T5_RUNE: LOCATIONS.map((m) => (m === "Martlock" ? plain(80) : m === "Lymhurst" ? plain(60) : m === "Black Market" ? plain(10) : 0)) });
    expect(materialPrice(s, "T5_RUNE", MARTLOCK, NOW - 360)).toMatchObject({ price: 80, city: "Martlock" });
    expect(materialPrice(s, "T5_RUNE", 1, NOW - 360)).toMatchObject({ price: 60, city: "Lymhurst" });
    // Martlock's price too old: the next city
    const old = snap({ T5_RUNE: inCity(MARTLOCK, plain(80, 0, NOW - 400)) });
    expect(materialPrice(old, "T5_RUNE", MARTLOCK, NOW - 360)).toBeNull();
  });
});

describe("enchantFor", () => {
  const prices = {
    T5_BAG: inCity(MARTLOCK, byQuality([10_000, 12_000, 0, 0, 0])),
    "T5_BAG@1": inCity(MARTLOCK, byQuality([20_000, 30_000, 0, 0, 0], 18_000)),
    "T5_BAG@2": inCity(MARTLOCK, byQuality([50_000, 0, 0, 0, 0])),
    T5_RUNE: inCity(MARTLOCK, plain(30)),
    T5_SOUL: inCity(MARTLOCK, plain(100))
  };
  const s = snap(prices, { "T5_BAG@1": soldIn(MARTLOCK, 40) });

  it("buys and sells in the same quality, pays the runes, tax and setup fee", () => {
    const flip = enchantFor(s, "T5_BAG", MARTLOCK, MARTLOCK, 0, 1, OPTS, NOW);
    // Normal: 20.000 net - 10.000 - 192 runes; Good: 30.000 net - 12.000 - 192 runes (better)
    const runes = 192 * 30;
    expect(flip).toMatchObject({ quality: 2, buy: 12_000, sell: 30_000, materialCost: runes, profit: Math.round(30_000 * (1 - FEE) - 12_000 - runes), sold: 40 });
    expect(flip?.perDay).toBe(flip!.profit * 40);
    expect(flip?.materials).toEqual([expect.objectContaining({ level: 1, id: "T5_RUNE", count: 192, price: 30, city: "Martlock" })]);
  });

  it("goes several levels at once with runes and souls", () => {
    const flip = enchantFor(s, "T5_BAG", MARTLOCK, MARTLOCK, 0, 2, OPTS, NOW);
    expect(flip?.materials.map((m) => m.id)).toEqual(["T5_RUNE", "T5_SOUL"]);
    expect(flip?.materialCost).toBe(192 * 30 + 192 * 100);
    expect(flip?.quality).toBe(1);
  });

  it("instant: buys the cheapest listing of any quality, sells into the buy order, tax only", () => {
    const flip = enchantFor(s, "T5_BAG", MARTLOCK, MARTLOCK, 0, 1, { ...OPTS, mode: "instant", albionPremium: false }, NOW);
    expect(flip).toMatchObject({ quality: 0, buy: 10_000, sell: 18_000, instant: true, profit: Math.round(18_000 * 0.92 - 10_000 - 192 * 30) });
  });

  it("needs every price, fresh, and a material for each step", () => {
    expect(enchantFor(s, "T5_BAG", MARTLOCK, MARTLOCK, 1, 3, OPTS, NOW)).toBeNull();
    expect(enchantFor(s, "T5_BAG", MARTLOCK, MARTLOCK, 0, 1, OPTS, NOW + 7 * 60)).toBeNull();
    expect(enchantFor(snap({ ...prices, T5_RUNE: [] }), "T5_BAG", MARTLOCK, MARTLOCK, 0, 1, OPTS, NOW)).toBeNull();
    expect(enchantFor(s, "T5_BAG", 1, 1, 0, 1, OPTS, NOW)).toBeNull();
    // nothing listed at .1 in Lymhurst
    expect(enchantFor(s, "T5_BAG", MARTLOCK, LYMHURST, 0, 1, OPTS, NOW)).toBeNull();
  });

  it("buys the item and its materials in one city and sells it in another", () => {
    const cross = snap(
      {
        ...prices,
        T5_RUNE: LOCATIONS.map((m) => (m === "Martlock" ? plain(30) : m === "Lymhurst" ? plain(5) : 0)),
        "T5_BAG@1": LOCATIONS.map((m) => (m === "Martlock" ? byQuality([20_000, 30_000, 0, 0, 0]) : m === "Lymhurst" ? byQuality([40_000, 0, 0, 0, 0]) : 0))
      },
      { "T5_BAG@1": LOCATIONS.map((m) => (m === "Lymhurst" ? [7, 0] : m === "Martlock" ? [40, 0] : 0)) as Array<0 | [number, number]> }
    );
    const flip = enchantFor(cross, "T5_BAG", MARTLOCK, LYMHURST, 0, 1, OPTS, NOW);
    // Normal 10.000 in Martlock with Martlock's runes (not Lymhurst's cheaper ones), sold for 40.000 in Lymhurst
    expect(flip).toMatchObject({ buyCity: "Martlock", sellCity: "Lymhurst", quality: 1, buy: 10_000, sell: 40_000, materialCost: 192 * 30, sold: 7 });
    expect(flip?.materials[0]).toMatchObject({ city: "Martlock", price: 30 });
    // every city to sell in: per item Lymhurst pays more, a day Martlock (40 sold, not 7)
    const opts = { ...OPTS, buyCity: "Martlock", sellCity: "ALL" };
    expect(enchantFlips(cross, opts, NOW, () => "Bag", "silver")).toEqual([expect.objectContaining({ buyCity: "Martlock", sellCity: "Lymhurst", to: 1 })]);
    expect(enchantFlips(cross, opts, NOW, () => "Bag")).toEqual([expect.objectContaining({ sellCity: "Martlock", quality: 2 })]);
    // the same city only, or one picked city
    expect(enchantFlips(cross, { ...opts, sellCity: SAME_CITY }, NOW, () => "Bag")[0]).toMatchObject({ buyCity: "Martlock", sellCity: "Martlock" });
    expect(enchantFlips(cross, { ...opts, sellCity: "Martlock" }, NOW, () => "Bag")[0]).toMatchObject({ sellCity: "Martlock" });
    expect(enchantFlips(cross, { ...opts, buyCity: "Lymhurst" }, NOW, () => "Bag")).toEqual([]);
    // the ladder: the buy level from Martlock, the levels above from Lymhurst
    expect(ladderOf(cross, flip!, OPTS, NOW).map((step) => step.price)).toEqual([10_000, 40_000, 0, 0]);
  });
});

describe("enchantFlips", () => {
  const s = snap(
    {
      T5_BAG: inCity(MARTLOCK, plain(10_000)),
      "T5_BAG@1": inCity(MARTLOCK, plain(20_000)),
      "T5_BAG@2": inCity(MARTLOCK, plain(60_000)),
      T4_MAIN_SWORD: inCity(MARTLOCK, plain(5_000)),
      "T4_MAIN_SWORD@1": inCity(MARTLOCK, plain(5_100)),
      T5_RUNE: inCity(MARTLOCK, plain(30)),
      T5_SOUL: inCity(MARTLOCK, plain(100)),
      T4_RUNE: inCity(MARTLOCK, plain(20))
    },
    { "T5_BAG@1": soldIn(MARTLOCK, 50), "T5_BAG@2": soldIn(MARTLOCK, 5) }
  );
  const name = (id: string) => (id.includes("BAG") ? "Expert's Bag" : "Adept's Broadsword");

  it("keeps one row per item and city, its best step by silver a day, and drops losses", () => {
    const flips = enchantFlips(s, OPTS, NOW, name);
    expect(flips).toHaveLength(1);
    // .0 -> .1: 2.940 x 50 a day beats .0 -> .2: 21.140 x 5 a day
    expect(flips[0]).toMatchObject({ base: "T5_BAG", from: 0, to: 1, buyCity: "Martlock", sellCity: "Martlock" });
  });

  it("sorts per item, filters the level you buy at, the city, the tier and the name", () => {
    expect(enchantFlips(s, OPTS, NOW, name, "silver")[0]).toMatchObject({ from: 0, to: 2 });
    expect(enchantFlips(s, { ...OPTS, from: "1" }, NOW, name)[0]).toMatchObject({ from: 1, to: 2 });
    expect(enchantFlips(s, { ...OPTS, buyCity: "Lymhurst" }, NOW, name)).toEqual([]);
    expect(enchantFlips(s, { ...OPTS, tier: "T4" }, NOW, name)).toEqual([]);
    expect(enchantFlips(s, { ...OPTS, search: "expert" }, NOW, name)).toHaveLength(1);
    expect(enchantFlips(s, { ...OPTS, minSold: 100 }, NOW, name)).toEqual([]);
  });

  it("the ladder shows each level's price, what enchanting up to it costs and makes", () => {
    const [flip] = enchantFlips(s, OPTS, NOW, name);
    const steps = ladderOf(s, flip, OPTS, NOW);
    expect(steps.map((step) => step.price)).toEqual([10_000, 20_000, 60_000, 0]);
    expect(steps[0]).toMatchObject({ material: null, enchantCost: null, profit: null });
    expect(steps[1]).toMatchObject({ enchantCost: 192 * 30, profit: flip.profit });
    expect(steps[2]).toMatchObject({ enchantCost: 192 * 30 + 192 * 100, profit: Math.round(60_000 * (1 - FEE) - 10_000 - 192 * 130) });
    // no relic price: no cost or profit for .3, but its price still shows where there is one
    expect(steps[3]).toMatchObject({ material: null, enchantCost: null, profit: null });
  });
});
