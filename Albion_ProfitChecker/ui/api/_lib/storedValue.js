// What a player has stored on their islands, in silver: the ranking of the Islands tool. The items
// in every chest at today's market prices plus the silver noted in the houses and the bank, for all
// characters. What islands and buildings cost does not count. Worked out here on every save, never
// taken from the browser; what lies in the chests is what the player (or our Windows program) wrote.
import { createRequire } from "node:module";
import { CITY_NAMES, marketId } from "./islandData.js";
import { unitValue } from "./itemValue.js";

const require = createRequire(import.meta.url);
const PLACE = /^(bank|farm\d{1,2})$/;
const CHARACTERS_MAX = 20;
const ITEM_MAX = 1e6;
const SILVER_MAX = 1e12;
const PRICE_MS = 60 * 60_000;
const PRICES_KEPT = 20_000;

let names = null;
/** The id of an item by its English name, as the game's chest log writes it. */
const idOfName = (name) => {
  names ??= new Map(Object.entries(require("../../public/data/item-names-en.json")));
  return names.get(name);
};

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const amount = (x, max) => (Number.isFinite(+x) && +x > 0 ? Math.min(max, Math.floor(+x)) : 0);

/** Everything in a plan's chests and houses: { items: Map(market id -> how many), silver }. */
export function storedIn(data, idOf = idOfName) {
  const items = new Map();
  let silver = 0;
  const packed = Array.isArray(data?.s?.chars) ? data.s.chars.slice(0, CHARACTERS_MAX).map((c) => c?.d) : [];
  for (const { ST, P } of [data, ...packed].filter(isObject))
    for (const city of CITY_NAMES)
      for (const [key, store] of Object.entries(isObject(ST?.[city]) ? ST[city] : {})) {
        // like the page: a chest counts as long as its house stands
        const [, spot] = PLACE.exec(key) ?? [];
        if (!spot || !isObject(store) || (spot !== "bank" && P?.[city]?.farm?.[+spot.slice(4)]?.type !== "house")) continue;
        silver += amount(store.silver, SILVER_MAX);
        for (const chest of Array.isArray(store.chests) ? store.chests : [])
          for (const [name, n] of Object.entries(isObject(chest?.items) ? chest.items : {})) {
            const [plain, enchant] = name.split("|");
            const id = amount(n, ITEM_MAX) && idOf(plain);
            if (id) items.set(marketId(id, +enchant || 0), (items.get(marketId(id, +enchant || 0)) ?? 0) + amount(n, ITEM_MAX));
          }
      }
  return { items, silver: Math.min(silver, SILVER_MAX) };
}

/** valueOf(region, plan) -> silver, or null when the prices cannot be had right now. Prices are kept for an hour. */
export function createValuer(loadValues, now = Date.now, idOf = idOfName) {
  const kept = new Map();
  return async (region, data) => {
    const { items, silver } = storedIn(data, idOf);
    const at = now();
    const key = (id) => `${region}|${id}`;
    if (kept.size > PRICES_KEPT) kept.clear();
    // this plan's own prices: another save may empty `kept` while this one waits
    const prices = new Map([...items.keys()].map((id) => [id, kept.get(key(id))]));
    const ask = [...items.keys()].filter((id) => !(prices.get(id)?.until > at));
    if (ask.length) {
      try {
        const { table, complete } = await loadValues(region, ask);
        // a very long list is priced in part; the rest is asked for with the next save
        for (const id of ask) {
          if (!complete && !table.has(id)) continue;
          const now = { price: unitValue(table, id), until: at + PRICE_MS };
          kept.set(key(id), now);
          prices.set(id, now);
        }
      } catch {
        return null;
      }
    }
    let sum = silver;
    for (const [id, n] of items) sum += n * (prices.get(id)?.price ?? 0);
    return Math.round(Math.min(sum, SILVER_MAX));
  };
}
