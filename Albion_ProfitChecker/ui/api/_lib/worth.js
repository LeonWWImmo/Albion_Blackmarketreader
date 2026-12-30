// What one piece of an item is worth, from the few numbers AODP has. One file for the server (the ranking,
// the trophies) and the browser (chests and bank of the Islands tool), so both show the same silver.
//
// The cheapest believable sell order counts. Rare things (a mammoth) often have none, or a single odd one:
// then what they really sold for lately decides. A buy order alone is only a wish ("7M for a mammoth"), it
// counts when nothing else is known.

/** Further away from the middle (or from the last sales) than this, an offer is a troll or a typo. */
const FAR = 3;

const middle = (sorted) => sorted[Math.floor((sorted.length - 1) / 2)];
const real = (prices) => prices.filter((p) => p > 0).sort((a, b) => a - b);

/** With fewer offers than this nobody can tell whether they are honest: ask for the last sales. */
const ENOUGH = 2;
export const needsSales = (sells) => real(sells).length < ENOUGH;

/**
 * sells, buys: orders of every city (0 = none); sales: [average price, pieces sold] of the last weeks, if known.
 * Answers { p, src }: src "offer", "sales" or "bid"; p 0 when nobody trades it.
 */
export function worthOf(sells, buys = [], sales = null) {
  const offers = real(sells);
  const low = offers.length ? offers.find((p) => p >= middle(offers) / FAR) : 0;
  const sold = sales?.[0] ?? 0;
  if (low && (!sold || (low > sold / FAR && low < sold * FAR))) return { p: low, src: "offer" };
  if (sold) return { p: sold, src: "sales" };
  const bids = real(buys);
  // the middle one: a single huge buy order is not the value
  return bids.length ? { p: middle(bids), src: "bid" } : { p: 0, src: "" };
}

/** Of an item's rows [quality, bm, buys, sells] the lowest quality somebody sells, else the lowest one. */
export const plainRow = (rows) => rows.find(([, , , sells]) => sells.some((p) => p > 0)) ?? rows[0];
