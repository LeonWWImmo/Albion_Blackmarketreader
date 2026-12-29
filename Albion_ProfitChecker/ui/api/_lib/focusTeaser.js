// The Focus Planner's free preview: what a day's focus (10k, 20k, 30k) earns and the first three
// crafts of each plan, worked out on the server from the live snapshot with simple settings: live
// prices filled with the daily data (dailyFill.js), no specs, sold as Normal at the cheapest listing, no journals or festival bonus,
// every city, T4 to T8 .0 to .4. Only those lines leave the server, so a visitor without premium
// has nothing more in the browser to unlock. Follows src/features/focus-planner/core/plan.ts
// (focusRows, rankFocus, planFocus) with the City Crafter's craft prices from cityTeaser.js;
// api/_tests/focus-teaser.test.js checks both give the same plan.
import { fillSnapshot } from "./dailyFill.js";
import { LIVE_MAX_AGE_MIN, TEASER_CITIES, teaserCraft, teaserRecipes } from "./cityTeaser.js";

export const FOCUS_BUDGETS = [10000, 20000, 30000];
export const FOCUS_TEASER_ROWS = 3;
/** The preview's settings (the page's defaults where the server can follow them). */
export const FOCUS_SETTINGS = { tiers: [4, 5, 6, 7, 8], enchants: [0, 1, 2, 3, 4], minSold: 1, usageFee: 1000, taxRate: 0.04, sell: "order", matFrom: "cheapest" };

const SKIP = /_ROYAL(\b|_)|SHAPESHIFTER/i;

/** plan.ts focusRows + rankFocus without specs or repricing: every craft that pays with focus, best silver per focus first. */
export function focusCandidatesOf(snap, recipes, now) {
  const { tiers, enchants, minSold } = FOCUS_SETTINGS;
  const out = [];
  for (const city of TEASER_CITIES) {
    for (const recipe of recipes) {
      if (SKIP.test(recipe.itemId)) continue;
      for (const tier of tiers) {
        for (const enchant of enchants) {
          const row = teaserCraft(snap, recipe, tier, enchant, city, now, true);
          if (!row || !row.focusCost || !(row.profit > 0) || row.sold < minSold || row.spike) continue;
          out.push({ row, city, focus: row.focusCost, perFocus: row.profit / row.focusCost });
        }
      }
    }
  }
  return out.sort((a, b) => b.perFocus - a.perFocus);
}

/** plan.ts planFocus: the best crafts first, each at most what the city sells of it a day. */
export function planOf(candidates, budget) {
  let left = Math.max(0, budget);
  const lines = [];
  for (const c of candidates) {
    const bySales = Math.max(1, Math.floor(c.row.sold));
    const crafts = Math.min(Math.floor(left / c.focus), bySales);
    if (crafts < 1) continue;
    const focusUsed = crafts * c.focus;
    left -= focusUsed;
    lines.push({ ...c, crafts, focusUsed, total: crafts * c.row.profit });
  }
  return { lines, used: budget - left, left, total: lines.reduce((sum, l) => sum + l.total, 0) };
}

/** Each budget's plan: its total, focus used, crafts and lines, and the first three lines. */
export function focusTeaser(snap, recipes = teaserRecipes(), now = Math.round(Date.now() / 60000), daily = null) {
  const candidates = focusCandidatesOf(fillSnapshot(snap, daily, { maxAgeH: LIVE_MAX_AGE_MIN / 60, now }), recipes, now);
  const round = (n) => Math.round(n);
  return {
    settings: FOCUS_SETTINGS,
    count: candidates.length,
    plans: FOCUS_BUDGETS.map((budget) => {
      const plan = planOf(candidates, budget);
      return {
        budget,
        total: round(plan.total),
        used: round(plan.used),
        crafts: plan.lines.reduce((n, l) => n + l.crafts, 0),
        lineCount: plan.lines.length,
        top: plan.lines.slice(0, FOCUS_TEASER_ROWS).map((l) => ({
          city: l.city,
          focus: l.focus,
          perFocus: Math.round(l.perFocus * 10) / 10,
          crafts: l.crafts,
          total: round(l.total),
          row: { id: l.row.id, name: l.row.name, tier: l.row.tier, enchant: l.row.enchant, bonusCity: l.row.bonusCity, dailyBonus: 0, profit: round(l.row.profit), sold: l.row.sold }
        }))
      };
    })
  };
}
