import { describe, expect, it } from "vitest";
import { computeQualityBonus, getMasteryGroup, resolveSpecKey } from "../../crafting-calculator/specs/data";
import type { CityCraftRow } from "./cityCraft";
import { fillQualityPrices, onlyQuality, qualityShares, withQuality } from "./quality";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("qualityShares", () => {
  it("is the base odds with one roll", () => {
    const shares = qualityShares(0);
    expect(shares.map((s) => +s.toFixed(4))).toEqual([0.689, 0.25, 0.05, 0.01, 0.001]);
  });

  it("matches Albion Free Market's worked example (Broadsword 100/100, 750 and 800 points)", () => {
    // 750: 8 rolls and half a ninth; 800 (with focus): 9 rolls
    const at750 = qualityShares(750).map((s) => +(s * 100).toFixed(4));
    expect(at750).toEqual([4.289, 54.3076, 32.4314, 8.1252, 0.8468]);
    const at800 = qualityShares(800).map((s) => +(s * 100).toFixed(4));
    expect(at800).toEqual([3.4992, 53.254, 33.7714, 8.579, 0.8964]);
  });

  it("always adds up to one", () => {
    for (const bonus of [0, 37, 100, 255, 999]) expect(sum(qualityShares(bonus))).toBeCloseTo(1, 10);
  });
});

describe("computeQualityBonus", () => {
  const sword = { id: "MAIN_SWORD", categoryKey: "swords" };
  const claymore = { id: "2H_CLAYMORE", categoryKey: "swords" };
  const bow = { id: "2H_BOW", categoryKey: "bows" };
  const items = [sword, claymore, bow];
  const key = (item: { id: string }) => resolveSpecKey(item) as string;

  it("adds focus, the own spec, the group's other specs and the mastery", () => {
    expect(getMasteryGroup(sword)).toBe(getMasteryGroup(claymore));
    expect(getMasteryGroup(sword)).not.toBe(getMasteryGroup(bow));
    const progress = {
      specs: { [key(sword)]: 100, [key(claymore)]: 40, [key(bow)]: 100 },
      masteries: { [getMasteryGroup(sword) as string]: 100 }
    };
    // focus 50 + own 100 x (6 + 0.75) + claymore 40 x 0.75 + mastery 100 x 0.75; the bow is another group
    expect(computeQualityBonus(progress, key(sword), sword, items, true)).toBe(50 + 675 + 30 + 75);
    expect(computeQualityBonus(progress, key(sword), sword, items, false)).toBe(675 + 30 + 75);
  });

  it("is the focus bonus alone without specs", () => {
    expect(computeQualityBonus({ specs: {}, masteries: {} }, key(sword), sword, items, true)).toBe(50);
    expect(computeQualityBonus({ specs: {}, masteries: {} }, null, null, items, false)).toBe(0);
  });
});

describe("pricing a craft at its quality", () => {
  const row = {
    sale: { unit: 1000, at: 0, src: "live" },
    cost: 800,
    journal: 0,
    sold: 10,
    profit: 1000 * 0.935 - 800,
    qualityPrices: [1000, 1400, 3000, 3000, 3000]
  } as unknown as CityCraftRow;

  it("fills an unlisted quality from the next worse one", () => {
    expect(fillQualityPrices([900, 1400, 0, 2500, 0])).toEqual([900, 1400, 1400, 2500, 2500]);
  });

  it("takes a listing above 3 × Normal for a troll listing and ignores it", () => {
    expect(fillQualityPrices([900, 1400, 0, 5000, 0])).toEqual([900, 1400, 1400, 1400, 1400]);
    expect(fillQualityPrices([1500, 0, 0, 0, 5_000_000])).toEqual([1500, 1500, 1500, 1500, 1500]);
  });

  it("prices no quality without a Normal listing or a stand-in (only a Masterpiece listed says nothing about Normal)", () => {
    expect(fillQualityPrices([0, 0, 0, 0, 9000])).toBeNull();
  });

  it("uses the cheapest listing of any quality when Normal is sold out", () => {
    expect(fillQualityPrices([0, 1200, 0, 2000, 0], 1200)).toEqual([1200, 1200, 1200, 2000, 2000]);
  });

  it("never prices a better quality below a worse one", () => {
    expect(fillQualityPrices([1000, 900, 1500, 1300, 0])).toEqual([1000, 1000, 1500, 1500, 1500]);
  });

  it("prices the sell order at the shares and leaves instant sales alone", () => {
    const good = withQuality(row, onlyQuality(1), "order", 0.04);
    expect(good.sale.unit).toBe(1400);
    expect(good.profit).toBeCloseTo(1400 * (1 - 0.04 - 0.025) - 800, 6);
    expect(good.dailyProfit).toBeCloseTo(good.profit * 10, 6);
    expect(withQuality(row, onlyQuality(1), "instant", 0.04)).toBe(row);
    expect(withQuality({ ...row, qualityPrices: null }, onlyQuality(1), "order", 0.04).sale.unit).toBe(1000);
  });
});
