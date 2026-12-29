import { describe, expect, it } from "vitest";
import { filterDeals, parseAmount, parseDeals, profitDays, short, silverInPot, sortDeals, toDeal, type Deal, type Filters } from "./deals";

const deal = (city: string, id: string, buy: number, sell: number, sold: number) =>
  toDeal([city, id, buy, sell, sold, ((sell - buy) / buy) * 100, "14d"]) as Deal;
const ANY: Filters = { search: "", tier: "ALL", minPercent: 0, maxCost: null, minSold: 0 };

const bow = deal("Lymhurst", "T5_2H_BOW@1", 1000, 2000, 10);
const longbow = deal("Martlock", "T6_2H_LONGBOW", 10_000, 14_000, 3);
const fake = deal("Thetford", "T4_BAG", 100, 5000, 50);

describe("reading the deals", () => {
  it("reads a row and the file around it", () => {
    expect(bow).toMatchObject({ name: "Bow", tier: "T5", enchant: 1, level: "5.1", gain: 1000, percent: 100, suspect: false });
    expect(fake.name).toBe("Bag");
    expect(parseDeals('window.results = [["Fort Sterling","T4_BAG",10,20,1,100,"14d"],["",""]];')).toHaveLength(1);
    expect(parseDeals("")).toEqual([]);
  });
});

describe("filters", () => {
  const all = [bow, longbow, fake];
  it("lets everything through without a filter", () => expect(filterDeals(all, ANY)).toHaveLength(3));
  it("filters by tier, profit, cost and pieces sold a day", () => {
    expect(filterDeals(all, { ...ANY, tier: "T6" })).toEqual([longbow]);
    expect(filterDeals(all, { ...ANY, minPercent: 90 })).toEqual([bow, fake]);
    expect(filterDeals(all, { ...ANY, maxCost: 1000 })).toEqual([bow, fake]);
    expect(filterDeals(all, { ...ANY, minSold: 10 })).toEqual([bow, fake]);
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
    eu: {
      ALL: [{ date: "2026-12-27", avg: 80 }, { date: "2026-12-28", avg: 49_902 }, { date: "2026-12-29", avg: 60 }, { date: "2026-11-01", avg: 1 }],
      Lymhurst: [{ date: "2026-12-29", avg: 70 }]
    }
  };
  const today = new Date("2026-12-29T12:00:00Z");
  it("leaves out broken and missing days instead of making them up", () => {
    expect(profitDays(history, "eu", null, "1W", today)).toEqual([
      { date: "2026-12-27", value: 80, day: 4 },
      { date: "2026-12-29", value: 60, day: 6 }
    ]);
  });
  it("takes the open city", () => expect(profitDays(history, "eu", "Lymhurst", "1W", today).map((day) => day.value)).toEqual([70]));
  it("copes with a server without history", () => expect(profitDays(history, "asia", null, "1Y", today)).toEqual([]));
});
