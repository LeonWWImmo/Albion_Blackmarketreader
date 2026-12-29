import { describe, expect, it } from "vitest";
import { filterDeals, parseAmount, profitDays, short, silverInPot, sortDeals, unpack, type Deal, type Filters } from "./deals";
import { packDays, packDeals, readRows } from "./pack";

const SLUGS = new Map([["T5_2H_BOW", "experts-bow"], ["T6_2H_LONGBOW", "masters-longbow"]]);
const read = (...rows: unknown[][]) => unpack({ ...packDeals(rows, SLUGS), bare: [] });
const deal = (city: string, id: string, buy: number, sell: number, sold: number) => read([city, id, buy, sell, sold, 0, "14d"])[0] as Deal;
const ANY: Filters = { search: "", tiers: [], minPercent: 0, maxCost: null, minSold: 0 };

const bow = deal("Lymhurst", "T5_2H_BOW@1", 1000, 2000, 10);
const longbow = deal("Martlock", "T6_2H_LONGBOW", 10_000, 14_000, 3);
const fake = deal("Thetford", "T4_BAG", 100, 5000, 50);

describe("packing the daily files and reading them again", () => {
  it("keeps every number and works out the rest", () => {
    expect(bow).toMatchObject({ key: "Lymhurst|T5_2H_BOW@1", name: "Bow", fullName: "Expert's Bow", tier: "T5", enchant: 1, level: "5.1", buy: 1000, sell: 2000, sold: 10, gain: 1000, percent: 100, suspect: false, page: "/prices/experts-bow?e=1" });
    expect(fake).toMatchObject({ name: "Bag", page: null, suspect: true });
  });
  it("keeps cities apart whose Black Market price is not the same", () => {
    const rows = [["Lymhurst", "T5_2H_BOW", 100, 200, 5], ["Martlock", "T5_2H_BOW", 110, 200, 5], ["Fort Sterling", "T5_2H_BOW", 120, 210, 5], ["Lymhurst", "T8_2H_BOW@4", 9, 20, 1.5]];
    const packed = packDeals(rows, SLUGS);
    expect(Object.keys(packed.kinds)).toEqual(["2H_BOW"]);
    expect(unpack({ ...packed, bare: [] }).map((d) => [d.city, d.id, d.buy, d.sell, d.sold]).sort()).toEqual([...rows].sort());
  });
  it("reads the file around the rows, and leaves out what is no deal", () => {
    expect(readRows('window.results = [["Fort Sterling","T4_BAG",10,20,1,100,"14d"],["",""]];')).toHaveLength(2);
    expect(read(["", ""], ["Atlantis", "T4_BAG", 1, 2, 3])).toEqual([]);
    expect(readRows("")).toEqual([]);
  });
  it("knows the items without a small picture", () => {
    expect(unpack({ ...packDeals([["Lymhurst", "T4_BAG", 1, 2, 3]], SLUGS), bare: ["T4_BAG"] })[0].picture).toBe(false);
    expect(bow.picture).toBe(true);
  });
});

describe("filters", () => {
  const all = [bow, longbow, fake];
  it("lets everything through without a filter", () => expect(filterDeals(all, ANY)).toHaveLength(3));
  it("filters by tier, profit, cost and pieces sold a day", () => {
    expect(filterDeals(all, { ...ANY, tiers: ["T6"] })).toEqual([longbow]);
    expect(filterDeals(all, { ...ANY, minPercent: 90 })).toEqual([bow, fake]);
    expect(filterDeals(all, { ...ANY, maxCost: 1000 })).toEqual([bow, fake]);
    expect(filterDeals(all, { ...ANY, minSold: 10 })).toEqual([bow, fake]);
  });
  it("takes several tiers at once", () => {
    expect(filterDeals(all, { ...ANY, tiers: ["T4", "T6"] })).toEqual([longbow, fake]);
    expect(filterDeals(all, { ...ANY, tiers: ["T8"] })).toEqual([]);
  });
  it("takes a whole name as that item and anything else as a part", () => {
    expect(filterDeals(all, { ...ANY, search: "bow" })).toEqual([bow]);
    expect(filterDeals(all, { ...ANY, search: "bo" })).toEqual([bow, longbow]);
    expect(filterDeals(all, { ...ANY, search: "5.1 bow" })).toEqual([bow]);
    expect(filterDeals(all, { ...ANY, search: "martlock" })).toEqual([longbow]);
  });
  it("reads numbers the way players type them", () => {
    expect(["100.000", "100,000", "1.000.000", "1,5", "250", "", "abc"].map(parseAmount)).toEqual([100_000, 100_000, 1_000_000, 1.5, 250, null, null]);
  });
});

describe("order", () => {
  it("puts the best first and prices that cannot be real last", () => {
    expect(sortDeals([bow, fake, longbow], "silver")).toEqual([longbow, bow, fake]);
    expect(sortDeals([longbow, fake, bow], "percent")).toEqual([bow, longbow, fake]);
    expect(sortDeals([longbow, fake, bow], "sold")).toEqual([bow, longbow, fake]);
  });
});

describe("the pot", () => {
  it("is the profit times the pieces sold a day", () => expect(silverInPot([bow, longbow])).toBe(10_000 + 12_000));
  it("counts an item once, from its best city, and no price that cannot be real", () => {
    expect(silverInPot([bow, deal("Martlock", "T5_2H_BOW@1", 500, 2000, 10), fake])).toBe(15_000);
  });
  it("reads short", () => expect([1_100_461_360, 950_514_484, 50_504_755, 25_400, 900, 999_600_000].map(short)).toEqual(["1.10b", "951m", "50.5m", "25k", "900", "1.00b"]));
});

describe("average profit", () => {
  const history = {
    ALL: [{ date: "2026-12-27", avg: 80.04 }, { date: "2026-12-28", avg: 49_902 }, { date: "2026-12-29", avg: 60 }, { date: "2026-11-01", avg: 1 }],
    Lymhurst: [{ date: "2026-12-29", avg: 70 }]
  };
  it("leaves out broken and missing days instead of making them up", () => {
    for (const keep of [30, 365]) {
      expect(profitDays(packDays(history, keep), null, "1W")).toEqual([
        { date: "2026-12-27", value: 80, day: 4 },
        { date: "2026-12-29", value: 60, day: 6 }
      ]);
    }
  });
  it("puts short histories at the end of a long range", () => expect(profitDays(packDays(history, 365), "Lymhurst", "1Y").map((day) => day.day)).toEqual([364]));
  it("takes the open city", () => expect(profitDays(packDays(history, 30), "Lymhurst", "1W").map((day) => day.value)).toEqual([70]));
  it("copes with a server without history", () => expect(profitDays(packDays(undefined, 30), null, "1Y")).toEqual([]));
});
