// Prices and names, loaded when needed: today's prices of everything an island uses, for the server
// shown, and for what lies in chests the full item list and more prices.
import { normalizeRecipesPayload } from "../../bm-crafter/data/normalizers";
import { plainRow } from "../../../../api/_lib/worth.js";
import { marketId } from "./data.js";
import { nm } from "./format.js";
import { addNames, hasPrice, idByName, isRare, setPrices } from "./market.js";
import { storedIds } from "./places.js";

const json = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
};
/** One load at a time and one result; a failed one is tried again next time. */
function once(load) {
  let hit = null;
  return () =>
    (hit ??= load().catch((error) => {
      hit = null;
      throw error;
    }));
}

/** Today's prices of the island items (api/_lib/aodp.js getIslandPrices). */
export async function loadPrices(region) {
  const { cities, prices } = await json(`/api/aodp/island?region=${region}`);
  asked.clear();
  setPrices(prices, cities);
}

/** Every item of the game by its English name (300 KB, only fetched for chests and regears). */
export const loadNames = once(async () => addNames(await json("/data/item-names-en.json")));

const asked = new Set();
const PER_CALL = 300;
/** Names and prices of what lies in these chests; true when something new came in. */
export async function loadChestItems(region, stores, keys = []) {
  const inChests = Object.values(stores || {}).flatMap((s) => (s.chests || []).flatMap((c) => Object.keys(c.items)));
  const all = [...inChests, ...keys];
  if (!all.length) return false;
  const unknown = all.some((k) => !idByName(k.split("|")[0]));
  if (unknown) await loadNames();
  const wanted = keys.map((k) => k.split("|")).flatMap(([name, e]) => (idByName(name) ? [marketId(idByName(name), +e || 0)] : []));
  const ids = [...new Set([...storedIds(stores), ...wanted])].filter((id) => !hasPrice(id) && !asked.has(id)).slice(0, PER_CALL);
  if (!ids.length) return unknown;
  for (const id of ids) asked.add(id);
  const { prices } = await json(`/api/aodp/prices?region=${region}&ids=${ids.sort().map(encodeURIComponent).join(",")}`).catch((error) => {
    for (const id of ids) asked.delete(id); // the next look into a chest asks again
    throw error;
  });
  const more = {};
  for (const [id, rows] of Object.entries(prices)) {
    const [, , buys, sells] = plainRow(rows);
    more[id] = [sells, buys];
  }
  setPrices(more, null, { add: true });
  const rare = ids.filter(isRare);
  if (rare.length) {
    // rarely offered: what they really sold for; without it the few orders have to do
    const { sales } = await json(`/api/aodp/sales?region=${region}&ids=${rare.sort().map(encodeURIComponent).join(",")}`).catch(() => ({ sales: {} }));
    setPrices(Object.fromEntries(Object.entries(sales).map(([id, sold]) => [id, [...(more[id] ?? [[], []]), sold]])), null, { add: true });
  }
  return true;
}

/** What makes potions and food better, by the enchantment. */
const EXTRA = { arcaneExtractQty: "T1_ALCHEMY_EXTRACT_LEVEL", fishSauceQty: "T1_FISHSAUCE_LEVEL" };
/** Everything a station crafts from materials: id -> { name, mats: [[id, amount]], out?: how many one craft makes }: gear T4 to T8, .0 to .3, potions and food. */
export const loadRecipes = once(async () => {
  const [gear, potions, food] = await Promise.all(["/items-categorized-crafting.json", "/data/recipes-potions.json", "/data/recipes-food.json"].map(json));
  const { items } = normalizeRecipesPayload(gear);
  await loadNames();
  const out = new Map();
  for (const r of items)
    for (let t = 4; t <= 8; t++)
      for (let e = 0; e <= 3; e++) {
        const id = marketId(`T${t}_${r.itemId}`, e);
        const mats = r.materials.map((m) => [marketId(`T${t}_${m.itemId}`, e), m.qty]);
        if (r.artifactId) mats.push([`T${t}_${r.artifactId}`, 1]);
        out.set(id, { name: nm(id), mats });
      }
  for (const r of [...potions.recipes, ...food.recipes]) {
    if (!/_(POTION|MEAL)_/.test(r.itemId)) continue;
    const [extra] = Object.entries(EXTRA).filter(([key]) => r[key] > 0);
    for (let e = 0; e <= (extra ? 3 : 0); e++) {
      const id = marketId(r.itemId, e);
      out.set(id, { name: nm(id), mats: [...r.ingredients.map((m) => [m.itemId, m.qty]), ...(e ? [[extra[1] + e, r[extra[0]]]] : [])], out: r.outputQty });
    }
  }
  return out;
});

/** What the crafting list needs altogether: { material id: amount }. */
export function materialsFor(recipes, list) {
  const need = {};
  for (const [id, n] of Object.entries(list)) {
    const { mats = [], out = 1 } = recipes.get(id) ?? {};
    for (const [mat, k] of mats) need[mat] = (need[mat] || 0) + k * Math.ceil(n / out);
  }
  return need;
}
