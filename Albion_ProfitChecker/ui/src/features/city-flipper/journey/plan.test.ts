import { describe, expect, it } from "vitest";
import type { Flip } from "../core/flips";
import { perSlot, planTrip } from "./plan";

const flip = (id: string, buy: number, profit: number, pieces = 100, more: Partial<Flip> = {}): Flip => ({
  id, from: "Lymhurst", to: "Black Market", buy, buyAt: 0, sell: buy + profit, sellAt: 0, instant: true, profit, profitPct: (profit / buy) * 100, sold: pieces, pieces, suspect: false, ...more
});

describe("planTrip", () => {
  it("never spends more silver or slots than there are", () => {
    const flips = Array.from({ length: 60 }, (_, i) => flip(`T${4 + (i % 5)}_2H_SWORD${i}`, 1000 * (i + 1), 300 + ((i * 7919) % 5000), 10 + i));
    for (const [silver, slots] of [[5_000, 4], [100_000, 12], [2_000_000, 48]]) {
      const trip = planTrip(flips, silver, slots, 0.1);
      expect(trip.cost).toBeLessThanOrEqual(silver);
      expect(trip.slots).toBeLessThanOrEqual(slots);
      expect(trip.loads.length).toBeGreaterThan(0);
      for (const { flip: one, count } of trip.loads) expect(count).toBeLessThanOrEqual(Math.max(1, Math.floor((one.pieces ?? 0) * 0.1)));
    }
  });
  it("takes an item from where it earns the most, once", () => {
    const trip = planTrip([flip("T4_BAG", 1000, 200), flip("T4_BAG", 900, 300, 100, { from: "Thetford" })], 1e6, 10, 0.1);
    expect(trip.loads).toHaveLength(1);
    expect(trip.loads[0].flip.from).toBe("Thetford");
  });
  it("leaves prices that are probably not real at home", () => {
    expect(planTrip([flip("T4_BAG", 1000, 90_000, 100, { suspect: true })], 1e6, 10, 0.1).pieces).toBe(0);
  });
  it("puts stackable goods on few slots and keeps the others for gear", () => {
    expect(perSlot("T6_PLANKS_LEVEL2@2")).toBe(999);
    expect(perSlot("T6_CAPEITEM_FW_CAERLEON")).toBe(1);
    const trip = planTrip([flip("T6_PLANKS", 100, 20, 20_000), flip("T6_2H_BOW", 10_000, 4000, 40)], 1e6, 4, 0.1);
    expect(trip.loads.map(({ flip: one, count }) => [one.id, count])).toEqual([["T6_PLANKS", 2000], ["T6_2H_BOW", 1]]);
  });
  it("prefers the dearer piece when the silver suffices, the better return when it does not", () => {
    const flips = [flip("T8_2H_BOW", 90_000, 30_000, 10), flip("T4_2H_BOW", 10_000, 6000, 10), flip("T5_2H_BOW", 12_000, 6500, 10)];
    expect(planTrip(flips, 100_000, 1, 0.1).loads[0].flip.id).toBe("T8_2H_BOW");
    expect(planTrip(flips, 25_000, 2, 0.1).gain).toBe(12_500);
  });
});
