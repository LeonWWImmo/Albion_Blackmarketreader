// What is worth crafting for the Black Market today: the daily prices of the BM Crafter against what the materials cost.
import { fetchData } from "../../../shared/data/dataVersion";
import { names } from "./data.js";
import { loadRecipes } from "./items.js";
import { taxRate } from "./market.js";

/** What a station gives back without focus in a city without a bonus: the careful guess. */
const BACK = 0.152;
/** So many of one item a guild sells in a day at the most, in this list. */
const DAY_MAX = 20;
/** They need more than our recipes say (royal sigils, what trackers bring): their cost is not known. The BM Crafter leaves them out, too. */
const UNKNOWN = /_ROYAL(@|$)|_SHAPESHIFTER_/;
const SOLD_MIN = 3;
const loaded = new Map();

/** What the materials of one item cost, after what the station gives back; null when a price is missing. */
export function materialCost({ prices, recipes }, id) {
  const recipe = UNKNOWN.test(id) ? null : recipes.get(id);
  if (!recipe) return null;
  // an artefact never comes back
  const cost = recipe.mats.reduce((sum, [mat, n]) => sum + (prices.has(mat) ? prices.get(mat) * n * (/_ARTEFACT_/.test(mat) ? 1 : 1 - BACK) : NaN), 0) / (recipe.out ?? 1);
  return Number.isFinite(cost) ? cost : null;
}
/** Every item the Black Market bought lately: id -> { bm, sold, cost, gain }; cost and gain are null without a price for a material. */
export function worthCrafting({ market, prices, recipes, tax }) {
  const out = new Map();
  for (const [id, bm, sold] of market) {
    if (!recipes.has(id) || !(bm > 0)) continue;
    const cost = materialCost({ prices, recipes }, id);
    out.set(id, { bm, sold: sold ?? 0, cost, gain: cost === null ? null : bm * (1 - tax) - cost });
  }
  return out;
}
/** The best of them by what a day of it brings: [{ id, key, bm, sold, cost, gain, day }]. */
export const bestOf = (table) =>
  [...table].filter(([, x]) => x.gain > 0 && x.sold >= SOLD_MIN).map(([id, x]) => ({ id, key: keyOf(id), ...x, day: x.gain * Math.min(x.sold, DAY_MAX) })).filter((x) => x.key).sort((a, b) => b.day - a.day);
/** "T8_BAG@1" -> "Elder's Bag|1", the way the guild's plan writes it. */
export function keyOf(id) {
  const [base, e] = id.split("@");
  return names[base] ? `${names[base]}|${e ?? 0}` : null;
}

const json = async (path) => {
  const res = await fetchData(path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};
/** Today's prices of a server, loaded once: { table: what the Black Market pays, costOf(id): what crafting one costs or null }. */
export function loadBmCraft(region) {
  if (!loaded.has(region))
    loaded.set(
      region,
      Promise.all([json(`/data/bm-crafter-${region}.json`), json(`/data/materials-${region}.json`), json(`/data/artefacts-${region}.json`), loadRecipes()]).then(
        ([market, materials, artefacts, recipes]) => {
          const prices = new Map([...materials.items, ...artefacts.items].filter((x) => x.price > 0).map((x) => [x.itemId, x.price]));
          return { table: worthCrafting({ market: market.items, prices, recipes, tax: taxRate() }), costOf: (id) => materialCost({ prices, recipes }, id) };
        },
        (error) => {
          loaded.delete(region); // the next look tries again
          throw error;
        }
      )
    );
  return loaded.get(region);
}
