// What an item is worth on the market, for the guild killboard's "value", the trophies and the ranking of
// the Islands tool: the rule is in worth.js, prices and last sales come from api/_lib/aodp.js.

import { getPrices, getSales } from "./aodp.js";
import { needsSales, worthOf } from "./worth.js";

/** The ids AODP's price list accepts; anything else (non-tradable, malformed) has no price. */
const PRICED_ID = /^[A-Z0-9_]{2,80}(@[1-4])?$/;
/** AODP answers up to this many ids in one call; a board needs a few calls at most. */
const IDS_PER_CALL = 300;
const MAX_CALLS = 4;
/**
 * item id -> quality -> silver, from AODP price rows [quality, blackMarket, buys[], sells[]]. Buy orders only count
 * for an item nobody sells in any quality; sales: { id: [average price, sold] } of rarely offered ones.
 */
export function valueTable(prices, sales = {}) {
  const table = new Map();
  for (const [id, rows] of Object.entries(prices ?? {})) {
    const byQuality = new Map();
    for (const [quality, , , sells] of rows) {
      const { p, src } = worthOf(sells, [], sales[id]);
      if (src === "offer") byQuality.set(quality, p);
    }
    if (!byQuality.size) {
      const [quality, bm, buys] = rows[0];
      const { p } = worthOf([], [bm, ...buys], sales[id]);
      if (p) byQuality.set(quality, p);
    }
    if (byQuality.size) table.set(id, byQuality);
  }
  // sold lately, but no order anywhere right now
  for (const [id, sold] of Object.entries(sales)) if (!table.has(id)) table.set(id, new Map([[1, sold[0]]]));
  return table;
}

/** The items whose offers are too few to trust, or that have none. */
export const rareIn = (prices, ids) => ids.filter((id) => needsSales((prices[id] ?? []).flatMap(([, , , sells]) => sells)));

/** The silver one item of this type and quality is worth, or 0 when the market does not know it. */
export function unitValue(table, type, quality = 1) {
  const byQuality = table.get(type);
  if (!byQuality) return 0;
  if (byQuality.has(quality)) return byQuality.get(quality);
  // another quality: the nearest one below, else the lowest known
  const known = [...byQuality.keys()].sort((a, b) => a - b);
  const below = known.filter((q) => q < quality).at(-1);
  return byQuality.get(below ?? known[0]);
}

/**
 * Looks up the given item ids (priced ones only) in calls of IDS_PER_CALL. `complete` is false when
 * the list was longer than MAX_CALLS calls take: the rest then has no value.
 */
export async function loadValues(region, ids) {
  const priced = [...new Set(ids)].filter((id) => PRICED_ID.test(id));
  const asked = priced.slice(0, IDS_PER_CALL * MAX_CALLS);
  const chunks = [];
  for (let i = 0; i < asked.length; i += IDS_PER_CALL) chunks.push(asked.slice(i, i + IDS_PER_CALL));
  const results = await Promise.all(chunks.map((chunk) => getPrices(region, chunk.join(","))));
  if (results.some((r) => r.status !== 200)) throw new Error("prices unavailable");
  const prices = Object.assign({}, ...results.map((r) => r.body.prices));
  const rare = rareIn(prices, asked);
  // without the last sales the offers have to do
  const sales = rare.length ? await getSales(region, rare.join(",")).then((r) => r.body.sales ?? {}) : {};
  const table = valueTable(prices, sales);
  return { table, complete: asked.length === priced.length };
}
