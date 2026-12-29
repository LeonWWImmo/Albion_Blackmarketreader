// "Live + daily": fills the gaps of a live snapshot (marketLive.js) with the daily data, so every tool
// and every free preview has something to show on every server. One file for both sides: the browser
// imports it (types in dailyFill.d.ts), the previews use it with the files of dailyPrices.js.
//
// A missing price, or one older than allowed, becomes
// - in a city: the price of the daily files (public/data)
// - what the daily files do not cover (the Black Market's buy orders, runes, souls, relics): the
//   average it was sold for there over the last 7 days, which the snapshot brings along
// Live times are whole minutes; a daily price's time ends in .5, so every price keeps its source
// through all the maths (isDailyAt).

const BLACK_MARKET = "Black Market";
/** A daily city price above this times the item's middle city price is a leftover listing, not a price (marketLive.js does the same with live ones). */
const CAP = 1.5;

/** Did this price come from the daily data? */
export const isDailyAt = (at) => at % 1 !== 0;

/**
 * public/data crafting-results-*, materials-cities-* and artefacts-* in one map: id -> city -> price;
 * `sales`: what the Black Market buys of an item a day and its average price (bm-crafter-*).
 */
export function dailyFromFiles(results, materials, artefacts, blackMarket = {}) {
  const prices = new Map();
  for (const file of [results, materials]) {
    for (const row of file.items ?? []) if (row.itemId && row.prices) prices.set(row.itemId, { ...(prices.get(row.itemId) ?? {}), ...row.prices });
  }
  for (const row of artefacts.items ?? []) {
    if (!row.itemId || !row.city || !(Number(row.price) > 0)) continue;
    prices.set(row.itemId, { ...(prices.get(row.itemId) ?? {}), [row.city]: Number(row.price) });
  }
  const stamps = [results, materials, artefacts].map((f) => Date.parse(f.generatedAt ?? "")).filter(Number.isFinite);
  const sales = new Map();
  for (const [id, price, sold] of blackMarket.items ?? []) if (id && price > 0 && sold > 0) sales.set(id, [sold, price]);
  return { at: Math.round((stamps.length ? Math.min(...stamps) : Date.now()) / 60000), prices, sales };
}

/**
 * A snapshot that came without its sales a day (they are stored apart from the prices) gets the Black
 * Market's from the daily data; any other stays as it is.
 */
export function withSales(snap, daily) {
  if (!daily?.sales?.size || Object.values(snap.volume ?? {}).some(Boolean)) return snap;
  const volume = {};
  for (const [id, cell] of daily.sales) volume[id] = snap.locations.map((market) => (market === BLACK_MARKET ? cell : 0));
  return { ...snap, volume };
}

/**
 * The snapshot with its gaps filled, its sales a day too (withSales). `maxAgeH`: a live price older than this counts as missing;
 * `live: false`: only the daily data. `daily` null: the files did not load, only the averages fill.
 * Ages are settled here, so the maths after it needs no age filter.
 */
export function fillSnapshot(given, daily, { maxAgeH, now, live = true }) {
  const snap = withSales(given, daily);
  const oldest = live ? now - maxAgeH * 60 : Infinity;
  const at = Math.floor(daily?.at ?? now) + 0.5;
  const prices = {};
  for (const id of new Set([...Object.keys(snap.prices), ...Object.keys(snap.volume ?? {}), ...(daily?.prices.keys() ?? [])])) {
    const file = daily?.prices.get(id);
    const volume = snap.volume?.[id];
    const cells = snap.locations.map((market, i) => {
      const cell = snap.prices[id]?.[i] || [0, 0, 0, 0];
      const isBlackMarket = market === BLACK_MARKET;
      const sells = cell[0] > 0 && cell[1] >= oldest;
      const buys = cell[2] > 0 && cell[3] >= oldest;
      if (sells && buys) return cell;
      const average = volume?.[i] ? volume[i][1] : 0;
      const buy = buys ? [cell[2], cell[3]] : isBlackMarket && average ? [average, at] : [0, 0];
      if (sells) return [cell[0], cell[1], ...buy, ...cell.slice(4)];
      // the Black Market sells nothing; a daily price says no quality, so it counts as Normal
      const price = isBlackMarket ? 0 : file ? Number(file[market]) || 0 : average;
      return price || buy[0] ? [price, price ? at : 0, ...buy] : 0;
    });
    const listed = cells.filter((cell, i) => cell && cell[0] && snap.locations[i] !== BLACK_MARKET).map((cell) => cell[0]).sort((a, b) => a - b);
    const cap = listed.length ? listed[Math.floor((listed.length - 1) / 2)] * CAP : 0;
    const kept = cells.map((cell) => (cell && isDailyAt(cell[1]) && cell[0] > cap ? (cell[2] ? [0, 0, cell[2], cell[3]] : 0) : cell));
    if (kept.some(Boolean)) prices[id] = kept;
  }
  return { ...snap, prices };
}
