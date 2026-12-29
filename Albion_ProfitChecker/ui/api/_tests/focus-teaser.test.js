// The Focus Planner's free preview (api/_lib/focusTeaser.js) must plan like the page
// (src/features/focus-planner/core/plan.ts on live prices, no specs, no repricing), and only hand
// out the first 3 lines of each plan.
import { describe, expect, it } from "vitest";
import { FOCUS_BUDGETS, FOCUS_SETTINGS, focusTeaser } from "../_lib/focusTeaser.js";
import { teaserRecipes } from "../_lib/cityTeaser.js";
import { clearLiveCache, createMemoryMarketStore, handleMarket, LIVE_LOCATIONS } from "../_lib/marketLive.js";
import { liveBook } from "../../src/features/city-crafter/core/books";
import { CRAFT_CITIES } from "../../src/features/city-crafter/core/cityCraft";
import { focusRows, planFocus, rankFocus } from "../../src/features/focus-planner/core/plan";

const NOW = 29_000_000;
const RECIPES = teaserRecipes();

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
    T4_PLANKS: { Lymhurst: [100, 0], Thetford: [80, 0] },
    "T4_PLANKS_LEVEL1@1": { Lymhurst: [300, 0], Martlock: [290, 0] },
    T4_2H_BOW: { Lymhurst: [5200, 0], Martlock: [5100, 0] },
    "T4_2H_BOW@1": { Lymhurst: [14000, 0] },
    T4_METALBAR: { Lymhurst: [150, 0], Caerleon: [140, 0] },
    T4_LEATHER: { Lymhurst: [120, 0] },
    T4_CLOTH: { Lymhurst: [110, 0] },
    T4_HEAD_CLOTH_SET1: { Lymhurst: [2600, 0], Thetford: [2500, 0] },
    T4_ARTEFACT_2H_CLEAVER_HELL: { "Fort Sterling": [5000, 0], Caerleon: [4800, 0] },
    T4_2H_CLEAVER_HELL: { Lymhurst: [16000, 0] }
  },
  {
    T4_2H_BOW: { Lymhurst: [20, 5000], Martlock: [5, 5200] },
    "T4_2H_BOW@1": { Lymhurst: [8, 13000] },
    T4_2H_CLEAVER_HELL: { Lymhurst: [4, 15000] },
    T4_HEAD_CLOTH_SET1: { Lymhurst: [2, 2600], Thetford: [40, 2500] }
  }
);

describe("focusTeaser", () => {
  it("plans each budget like the page", () => {
    const rows = focusRows(liveBook(snap, NOW), RECIPES, {
      cities: CRAFT_CITIES,
      matFrom: FOCUS_SETTINGS.matFrom,
      buy: "instant",
      sell: FOCUS_SETTINGS.sell,
      taxRate: FOCUS_SETTINGS.taxRate,
      usageFee: FOCUS_SETTINGS.usageFee,
      tiers: FOCUS_SETTINGS.tiers,
      enchants: FOCUS_SETTINGS.enchants,
      minRoi: 0,
      minSold: FOCUS_SETTINGS.minSold
    });
    const ranked = rankFocus(rows);
    const teaser = focusTeaser(snap, RECIPES, NOW);
    expect(teaser.count).toBe(ranked.length);
    expect(ranked.length).toBeGreaterThan(2);
    for (const budget of FOCUS_BUDGETS) {
      const page = planFocus(ranked, budget);
      const ours = teaser.plans.find((p) => p.budget === budget);
      expect(ours.total).toBe(Math.round(page.total));
      expect(ours.used).toBe(Math.round(page.used));
      expect(ours.lineCount).toBe(page.lines.length);
      expect(ours.top.map((l) => [l.row.id, l.city, l.focus, l.crafts, l.row.profit])).toEqual(
        page.lines.slice(0, 3).map((l) => [l.row.id, l.city, l.focus, l.crafts, Math.round(l.row.profit)])
      );
    }
  });
});

describe("/api/market/teaser?tool=focus", () => {
  it("is public and has only the first 3 lines of each plan", async () => {
    clearLiveCache();
    const store = createMemoryMarketStore();
    const deps = { store, now: () => new Date(NOW * 60000), userFromToken: async () => null, premium: async () => false, dailyOf: () => null };
    await store.write("eu", { prices: snap.prices, pricesAt: new Date(NOW * 60000).toISOString(), volume: snap.volume, volumeAt: "x" });
    const answer = await handleMarket("teaser", { method: "GET", query: { region: "eu", tool: "focus" }, token: null, body: null }, deps);
    expect(answer.status).toBe(200);
    expect(answer.body.plans.map((p) => p.budget)).toEqual(FOCUS_BUDGETS);
    expect(answer.body.plans.every((p) => p.top.length <= 3)).toBe(true);
    // a line carries only what the table shows
    expect(Object.keys(answer.body.plans[0].top[0].row).sort()).toEqual(["bonusCity", "dailyBonus", "enchant", "id", "name", "profit", "sold", "tier"]);
  });
});
