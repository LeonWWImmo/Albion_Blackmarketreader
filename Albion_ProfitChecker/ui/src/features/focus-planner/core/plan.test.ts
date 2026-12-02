import { describe, expect, it } from "vitest";
import type { BmRecipe } from "../../bm-crafter/domain";
import type { LiveCell, LiveSnapshot } from "@shared/live/liveData";
import { liveBook } from "../../city-crafter/core/books";
import { onlyQuality, withQuality } from "../../city-crafter/core/quality";
import { focusCandidates, focusRows, planFocus, rankFocus, type FocusCandidate, type FocusOptions } from "./plan";

const LOCATIONS = ["Black Market", "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];
const NOW = 29_000_000;

function snapOf(prices: Record<string, Record<string, number>>, sold: Record<string, Record<string, [number, number]>>): LiveSnapshot {
  const cells = (rec: Record<string, number>): LiveCell[] => LOCATIONS.map((c) => (rec[c] ? [rec[c], NOW - 5, 0, 0] : 0));
  return {
    region: "eu",
    locations: LOCATIONS,
    pricesAt: "",
    volumeAt: null,
    prices: Object.fromEntries(Object.entries(prices).map(([id, rec]) => [id, cells(rec)])),
    volume: Object.fromEntries(Object.entries(sold).map(([id, rec]) => [id, LOCATIONS.map((c) => rec[c] ?? 0)]))
  };
}

const BOW: BmRecipe = { itemId: "2H_BOW", name: "Beginner's Bow", categoryKey: "bows", materials: [{ itemId: "PLANKS", qty: 32 }] };
const book = liveBook(
  snapOf({ T4_PLANKS: { Lymhurst: 100, Martlock: 100 }, T4_2H_BOW: { Lymhurst: 4500, Martlock: 4500 } }, { T4_2H_BOW: { Lymhurst: [3, 4500], Martlock: [20, 4500] } }),
  NOW
);
const opt = (over: Partial<FocusOptions> = {}): FocusOptions => ({
  cities: ["Lymhurst", "Martlock"],
  matFrom: "city",
  buy: "instant",
  sell: "order",
  taxRate: 0.04,
  usageFee: 1000,
  tiers: [4],
  enchants: [0],
  minRoi: 0,
  minSold: 0,
  ...over
});

describe("focusCandidates", () => {
  it("prices with focus and ranks by silver per focus point; the bonus city's higher return wins", () => {
    const list = focusCandidates(book, [BOW], opt());
    expect(list.map((c) => c.city)).toEqual(["Lymhurst", "Martlock"]);
    const [lym] = list;
    expect(lym.row.returnRate).toBeCloseTo(1 - 1 / 1.92, 6);
    expect(lym.focus).toBe(32 * 54); // base focus of T4.0 with 32 planks
    expect(lym.perFocus).toBeCloseTo(lym.row.profit / lym.focus, 9);
  });

  it("the player's specs lower the focus per craft (half per 10.000 efficiency)", () => {
    const [c] = focusCandidates(book, [BOW], opt({ efficiencyOf: (baseId) => (baseId === "2H_BOW" ? 10000 : 0) }));
    expect(c.efficiency).toBe(10000);
    expect(c.focus).toBeCloseTo((32 * 54) / 2, 6);
  });
});

describe("quality", () => {
  // the bow loses money in Normal (1500) but sells for 4500 in Masterpiece
  const graded = (normal: number, master: number): LiveCell[] =>
    LOCATIONS.map((c) => (c === "Lymhurst" ? [normal, NOW - 5, 0, 0, normal, 0, 0, 0, master] : 0));
  const snap = snapOf({ T4_PLANKS: { Lymhurst: 100 } }, { T4_2H_BOW: { Lymhurst: [3, 1500] } });
  snap.prices.T4_2H_BOW = graded(1500, 4500);
  const qualityBook = liveBook(snap, NOW);
  const where = opt({ cities: ["Lymhurst"] });

  it("keeps a craft that pays only in a better quality for the ranking to decide", () => {
    const rows = focusRows(qualityBook, [BOW], where);
    expect(rows).toHaveLength(1);
    expect(rows[0].row.qualityPrices).toEqual([1500, 1500, 1500, 1500, 4500]);
    const asNormal = rankFocus(rows, undefined, (row) => withQuality(row, onlyQuality(0), "order", 0.04));
    expect(asNormal).toHaveLength(0);
    const asMasterpiece = rankFocus(rows, undefined, (row) => withQuality(row, onlyQuality(4), "order", 0.04));
    expect(asMasterpiece).toHaveLength(1);
    expect(asMasterpiece[0].row.sale.unit).toBe(4500);
  });

  it("a Masterpiece listed at a troll price (above 3 × Normal) does not make the craft pay", () => {
    const troll = snapOf({ T4_PLANKS: { Lymhurst: 100 } }, { T4_2H_BOW: { Lymhurst: [3, 1500] } });
    troll.prices.T4_2H_BOW = graded(1500, 5_000_000);
    expect(focusRows(liveBook(troll, NOW), [BOW], where)).toHaveLength(0);
  });

  it("quality prices count only while the cell's sell order is fresh", () => {
    const old = snapOf({ T4_PLANKS: { Lymhurst: 100 } }, { T4_2H_BOW: { Lymhurst: [3, 1500] } });
    old.prices.T4_2H_BOW = LOCATIONS.map((c) => (c === "Lymhurst" ? [1500, NOW - 48 * 60, 0, 0, 1500, 0, 0, 0, 4500] : 0));
    expect(liveBook(old, NOW).qualities?.("T4_2H_BOW", "Lymhurst")).toBeNull();
  });

  it("instant selling ignores the quality", () => {
    expect(focusRows(qualityBook, [BOW], opt({ cities: ["Lymhurst"], sell: "instant" }))).toHaveLength(0);
  });
});

describe("planFocus", () => {
  it("spends the focus best first, at most a day's sales per craft", () => {
    const list = focusCandidates(book, [BOW], opt());
    const plan = planFocus(list, 10000);
    // Lymhurst sells 3 a day: 3 crafts there, the rest of the focus in Martlock
    expect(plan.lines.map((l) => [l.city, l.crafts])).toEqual([
      ["Lymhurst", 3],
      ["Martlock", Math.floor((10000 - 3 * 1728) / 1728)]
    ]);
    expect(plan.used).toBeCloseTo(plan.lines.reduce((s, l) => s + l.focusUsed, 0), 6);
    expect(plan.total).toBeCloseTo(plan.lines.reduce((s, l) => s + l.total, 0), 6);
  });

  it("nothing fits in too little focus", () => {
    const one = { row: { sold: 5, profit: 100 }, city: "X", focus: 500, efficiency: 0, perFocus: 0.2 } as unknown as FocusCandidate;
    expect(planFocus([one], 400)).toMatchObject({ lines: [], used: 0, total: 0 });
  });
});
