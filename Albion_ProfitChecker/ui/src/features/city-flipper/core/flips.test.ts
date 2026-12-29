import { describe, expect, it } from "vitest";
import { ageLabel, autoAgeH, bestPerItem, cityPotential, computeRoutes, routeFor, type Flip, type FlipOptions, type LiveSnapshot, type PriceCell } from "./flips";

const LOCATIONS = ["Black Market", "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];
const NOW = 1000000;

function cells(byMarket: Record<string, [number, number]>, ageMin = 10): PriceCell[] {
  // [sell, buy] per market, both seen ageMin minutes ago
  return LOCATIONS.map((name) => {
    const p = byMarket[name];
    return p ? [p[0], p[0] ? NOW - ageMin : 0, p[1], p[1] ? NOW - ageMin : 0] : 0;
  });
}

const snap = (prices: LiveSnapshot["prices"], volume: LiveSnapshot["volume"] = {}): LiveSnapshot => ({
  region: "eu",
  locations: LOCATIONS,
  pricesAt: "2026-11-21T20:00:00Z",
  volumeAt: null,
  prices,
  volume
});

const OPTS: FlipOptions = {
  mode: "instant",
  albionPremium: true,
  maxAgeH: 6,
  minProfitPct: 0,
  maxCost: null,
  minSold: 0,
  tier: "ALL",
  search: "",
  sort: "pct"
};

const name = (id: string) => (id.includes("BAG") ? "Bag" : "Other");

describe("routeFor", () => {
  const s = snap({ T4_BAG: cells({ Martlock: [1000, 900], "Black Market": [0, 2000], Lymhurst: [1500, 1300] }) });

  it("a sell order is priced in the quality bought, not the target's cheapest of any quality", () => {
    const seen = NOW - 10;
    const q = (normal: number, excellent: number): PriceCell => [Math.min(...[normal, excellent].filter(Boolean)), seen, 0, 0, normal, 0, 0, excellent, 0] as unknown as PriceCell;
    const at = (lym: PriceCell, mart: PriceCell) => snap({ T6_BAG: LOCATIONS.map((m) => (m === "Lymhurst" ? lym : m === "Martlock" ? mart : 0)) });
    const order = { ...OPTS, mode: "order" as const };
    // a Normal bought in Lymhurst; Martlock lists only an Excellent: no Normal to compare, no route
    expect(routeFor("T6_BAG", at(q(10_000, 0), q(0, 14_000)), 4, 5, order, NOW)).toBeNull();
    // Martlock lists a Normal too: that one is the price
    expect(routeFor("T6_BAG", at(q(10_000, 0), q(12_000, 14_000)), 4, 5, order, NOW)).toMatchObject({ buy: 10_000, sell: 12_000 });
    // a Good listed below the Normal: the Normal cannot ask more
    expect(routeFor("T6_BAG", at(q(10_000, 0), [11_000, seen, 0, 0, 12_000, 11_000, 0, 0, 0] as unknown as PriceCell), 4, 5, order, NOW)).toMatchObject({ sell: 11_000 });
    // a Normal-only cell (4 long) is the Normal price
    expect(routeFor("T6_BAG", at(q(10_000, 0), [12_500, seen, 0, 0]), 4, 5, order, NOW)).toMatchObject({ sell: 12_500 });
  });

  it("sells instantly into the Black Market buy order after 4% tax", () => {
    const flip = routeFor("T4_BAG", s, 5, 0, OPTS, NOW);
    expect(flip).toMatchObject({ from: "Martlock", to: "Black Market", buy: 1000, sell: 2000, instant: true, profit: 920 });
    expect(flip?.profitPct).toBeCloseTo(92);
  });

  it("lists a sell order in a city: sales tax plus the setup fee, 8% without Albion Premium", () => {
    const flip = routeFor("T4_BAG", s, 5, 4, { ...OPTS, mode: "order", albionPremium: false }, NOW);
    expect(flip).toMatchObject({ sell: 1500, instant: false, profit: Math.round(1500 * (1 - 0.08 - 0.025) - 1000) });
  });

  it("never buys at the Black Market, skips old prices and the same market", () => {
    expect(routeFor("T4_BAG", s, 0, 4, OPTS, NOW)).toBeNull();
    expect(routeFor("T4_BAG", s, 5, 5, OPTS, NOW)).toBeNull();
    expect(routeFor("T4_BAG", s, 5, 0, { ...OPTS, maxAgeH: 6 }, NOW + 7 * 60)).toBeNull();
  });
});

describe("computeRoutes", () => {
  const s = snap(
    {
      T4_BAG: cells({ Martlock: [1000, 900], "Black Market": [0, 2000], Lymhurst: [1500, 1300] }),
      T5_BAG: cells({ Thetford: [10000, 0], "Black Market": [0, 12000] }),
      T4_OTHER: cells({ Martlock: [100, 0], Caerleon: [0, 900] })
    },
    { T5_BAG: LOCATIONS.map((n) => (n === "Black Market" ? [30, 11800] : 0)) }
  );
  const routes = (opts: Partial<FlipOptions> = {}) => computeRoutes(s, { ...OPTS, ...opts }, NOW, name);
  const ids = (list: Flip[]) => list.map((f) => `${f.id} ${f.from}>${f.to}`).sort();

  it("every route of every item, the Black Market's included, never out of the Black Market", () => {
    expect(ids(routes())).toEqual(["T4_BAG Lymhurst>Black Market", "T4_BAG Martlock>Black Market", "T4_BAG Martlock>Lymhurst", "T4_OTHER Martlock>Caerleon", "T5_BAG Thetford>Black Market"]);
  });

  it("the sell mode sets the city price, the Black Market is always its buy order", () => {
    const order = routes({ mode: "order" });
    expect(ids(order)).toEqual(["T4_BAG Lymhurst>Black Market", "T4_BAG Martlock>Black Market", "T4_BAG Martlock>Lymhurst", "T5_BAG Thetford>Black Market"]);
    expect(order.find((f) => f.to === "Lymhurst")).toMatchObject({ sell: 1500, instant: false });
    expect(order.find((f) => f.id === "T5_BAG")).toMatchObject({ sell: 12000, instant: true, sold: 30 });
  });

  it("filters by tier, cost, volume, name and profit %", () => {
    expect(ids(routes({ tier: "T5" }))).toEqual(["T5_BAG Thetford>Black Market"]);
    expect(ids(routes({ maxCost: 5000 }))).not.toContain("T5_BAG Thetford>Black Market");
    expect(ids(routes({ minSold: 10 }))).toEqual(["T5_BAG Thetford>Black Market"]);
    expect(ids(routes({ search: "bag" }))).not.toContain("T4_OTHER Martlock>Caerleon");
    expect(ids(routes({ minProfitPct: 50 }))).not.toContain("T5_BAG Thetford>Black Market");
  });

  it("ignores the sold/day filter while the snapshot has no sales numbers yet", () => {
    expect(computeRoutes({ ...s, volume: {} }, { ...OPTS, minSold: 5 }, NOW, name)).toHaveLength(5);
  });
});

describe("bestPerItem", () => {
  it("keeps each item's best route and sorts them", () => {
    const all = computeRoutes(
      snap({ T4_BAG: cells({ Martlock: [1000, 900], "Black Market": [0, 2000], Lymhurst: [1500, 1300] }), T5_BAG: cells({ Thetford: [10000, 0], "Black Market": [0, 12000] }) }),
      OPTS,
      NOW,
      name
    );
    expect(bestPerItem(all, "pct").map((f) => `${f.id} ${f.to}`)).toEqual(["T4_BAG Black Market", "T5_BAG Black Market"]);
    expect(bestPerItem(all, "silver")[0].id).toBe("T5_BAG");
  });
});

describe("ageLabel", () => {
  it("reads like a clock", () => {
    expect(ageLabel(NOW, NOW)).toBe("now");
    expect(ageLabel(NOW - 12, NOW)).toBe("12m");
    expect(ageLabel(NOW - 185, NOW)).toBe("3h");
    expect(ageLabel(NOW - 3 * 1440, NOW)).toBe("3d");
  });
});

describe("cityPotential", () => {
  const vol = (byMarket: Record<string, number>) => LOCATIONS.map((m) => (byMarket[m] ? ([byMarket[m], 1000] as [number, number]) : 0));
  const deals = (volume: LiveSnapshot["volume"]) => {
    const s = snap({ T4_BAG: cells({ Martlock: [1000, 0], "Black Market": [0, 2000] }) }, volume);
    return computeRoutes(s, OPTS, NOW, name);
  };

  it("counts no more pieces than the city you buy in trades", () => {
    // 920 profit; the Black Market takes 500 a day, Martlock trades 20
    expect(cityPotential(deals({ T4_BAG: vol({ "Black Market": 500, Martlock: 20 }) }), "Martlock")).toEqual({ perDay: 920 * 20, count: 1 });
    expect(cityPotential(deals({ T4_BAG: vol({ "Black Market": 5, Martlock: 20 }) }), "Martlock").perDay).toBe(920 * 5);
  });

  it("is never 0 when a flip sells: at least the listed piece counts", () => {
    expect(cityPotential(deals({ T4_BAG: vol({ "Black Market": 500 }) }), "Martlock").perDay).toBe(920);
  });

  it("keeps the flips but knows no pieces without sales numbers", () => {
    const flips = deals({});
    expect(flips).toHaveLength(1);
    expect(flips[0].pieces).toBeNull();
  });
});

describe("autoAgeH", () => {
  const seen = (fresh: number, old: number) =>
    snap(Object.fromEntries([...Array(fresh + old)].map((_, i) => [`T4_${i}`, cells({ "Black Market": [0, 100] }, i < fresh ? 10 : 10 * 60)])));
  it("opens to 24 hours only where few prices are fresh", () => {
    expect(autoAgeH(seen(50, 50), NOW)).toBe(6);
    expect(autoAgeH(seen(5, 95), NOW)).toBe(24);
    expect(autoAgeH(snap({}), NOW)).toBe(6);
  });
});
