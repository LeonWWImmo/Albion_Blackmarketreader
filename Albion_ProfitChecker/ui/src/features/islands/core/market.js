// Prices of the server shown: today's cheapest sell order and best buy order per city, plus what the
// merchants in game charge. Loaded by core/prices.js.
import { needsSales, worthOf } from "../../../../api/_lib/worth.js";
import { SEEDS, marketId, names, npcPrice } from "./data.js";
import { nm } from "./format.js";
import { S } from "./state.js";

/** Item id -> [sell orders, buy orders, last sales?]: one price per city of `cities` (0 = none); sales [price, sold] only of what is rarely offered. */
let table = {};
let cities = [];
const cache = new Map();
/** Counts up with every new price list: part of the key of what is worked out from it and kept. */
export let priceVersion = 0;

/** Puts a price list in place, or adds more items to the one there. */
export function setPrices(list, order, { add = false } = {}) {
  table = add ? { ...table, ...list } : list;
  if (!add) cities = order;
  cache.clear();
  priceVersion++;
}
export const hasPrice = (id) => id in table;
/** Every item with a price today. */
export const pricedIds = () => Object.keys(table);

/** One row per city that lists or wants the item: [city, sell, buy]. */
export function cityRows(id) {
  const [sells, buys] = table[id] || [[], []];
  return cities.map((city, i) => [city, sells[i] || 0, buys[i] || 0]).filter(([, s, b]) => s || b);
}

export const SETUP_FEE = 0.025;
export const taxRate = () => (S.premium ? 0.04 : 0.08);
/** Too few offers to trust: the last sales are needed too (core/items.js). */
export const isRare = (id) => needsSales(table[id]?.[0] ?? []);

/** What a sell order at this price leaves after tax and fee. */
export const afterTax = (p) => p * (1 - taxRate() - SETUP_FEE);

/** The cheapest offer and the best bid of all cities. */
export function mk(id) {
  let m = cache.get(id);
  if (m) return m;
  m = { low: null, best: null, n: 0 };
  for (const [city, sell, buy] of cityRows(id)) {
    if (sell) {
      m.n++;
      if (!m.low || sell < m.low.p) m.low = { p: sell, city };
    }
    if (buy && (!m.best || buy > m.best.p)) m.best = { p: buy, city };
  }
  cache.set(id, m);
  return m;
}
/** An offer far above the best bid: few or odd offers, the price is a guess. */
export const thin = (m) => !!(m.low && m.best && m.low.p > 3 * m.best.p);

/** What buying one costs: the merchant or the cheapest city. */
export function buyP(id) {
  const npc = npcPrice(id);
  const m = mk(id).low;
  if (npc != null && (!m || npc <= m.p)) return { p: npc, src: "npc" };
  return m ? { p: m.p, src: "mkt", city: m.city } : { p: null, src: null };
}
export const buyPrice = (id) => buyP(id).p;

/** What selling one brings after tax (p) and the price it sells for (g). */
export function sellP(id) {
  const { low, best } = mk(id);
  const sold = table[id]?.[2]?.[0];
  // rare things: nobody sells one today, or for an odd price; the last sales say what it brings
  if (sold && idWorth(id).src === "sales") return { p: afterTax(sold), g: sold, src: "sales", city: null };
  const order = low && { p: low.p * (1 - taxRate() - SETUP_FEE), g: low.p, src: "order", city: low.city };
  const instant = best && { p: best.p * (1 - taxRate()), g: best.p, src: "instant", city: best.city };
  return (S.sellMode === "order" ? order || instant : instant || order) || { p: null, src: null };
}

export const matCost = (list) => list.reduce((sum, [id, n]) => sum + (buyPrice(id) ?? 0) * n, 0);

/** The cheapest food per nutrition: plants (the favourite counts double) or meat. */
export function feedFor(favId, cat = "plants") {
  const foods = cat === "meat" ? [3, 4, 5, 6, 7, 8].map((t) => ({ id: `T${t}_MEAT`, name: nm(`T${t}_MEAT`), nut: 52 })) : SEEDS.map((s) => ({ id: s.id, name: s.name, nut: s.id === favId ? 96 : 48, fav: s.id === favId }));
  let best = null;
  for (const f of foods) {
    const price = buyPrice(f.id);
    if (price != null && (!best || price / f.nut < best.cpn)) best = { ...f, price, cpn: price / f.nut };
  }
  return best;
}

export function priceCat(id) {
  if (/_SEED$/.test(id)) return "seed";
  if (/_FARM_/.test(id)) return "animal";
  if (/_MOUNT_/.test(id)) return "mount";
  if (/^T\d_(EGG|MILK|MEAT)$/.test(id) || SEEDS.some((s) => s.id === id)) return "crop";
  return /JOURNAL/.test(id) ? "journal" : "mat";
}

/** A material's price at an enchantment, falling back to the plain one. */
export function encPrice(base, e) {
  const p = sellP(marketId(base, e)).p;
  return p != null || !e ? p : encPrice(base, 0);
}

// ---- items in chests: stored as "Name|enchantment", the way the game's chest log writes them

const byName = new Map(Object.entries(names).map(([id, name]) => [name, id]));
/** Teaches the tool more item names (core/items.js): name -> id. */
export function addNames(list) {
  for (const [name, id] of Object.entries(list)) {
    byName.set(name, id);
    names[id] ??= name;
  }
}
export const idByName = (name) => byName.get(name);

/** Item names with every word of the text, the shortest first; "t8" picks a tier. */
export function matchNames(text, max) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (text.trim().length < 2) return [];
  const hits = [];
  for (const [name, id] of byName) {
    const hay = `${name.toLowerCase()} ${id.slice(0, 2).toLowerCase()}`;
    if (/^T[2-8]_/.test(id) && words.every((w) => hay.includes(w))) hits.push(name);
  }
  return hits.sort((a, b) => a.length - b.length || a.localeCompare(b)).slice(0, max);
}

export function itemOf(key) {
  const [n, e] = key.split("|");
  const id = byName.get(n);
  return { n, e: +e || 0, id: id && marketId(id, +e || 0), img: id || "T4_FURNITUREITEM_CHEST" };
}

/** What one piece of an item is worth and how we know: { p, src: "offer" | "sales" | "bid" | "npc" | "", sold }. */
export function idWorth(id) {
  const [sells, buys, sales] = table[id] || [[], []];
  const found = worthOf(sells, buys, sales);
  const npc = found.p ? null : npcPrice(id);
  return npc != null ? { p: npc, src: "npc", sold: 0 } : { ...found, sold: sales?.[1] ?? 0 };
}
export const idPrice = (id) => idWorth(id).p;
/** The same for an item of a chest; the player's own price comes first ("own"). */
export function itemWorth(key) {
  if (S.px?.[key] != null) return { p: +S.px[key], src: "own", sold: 0 };
  const { id } = itemOf(key);
  return id ? idWorth(id) : { p: 0, src: "", sold: 0 };
}
export const itemPrice = (key) => itemWorth(key).p || null;
