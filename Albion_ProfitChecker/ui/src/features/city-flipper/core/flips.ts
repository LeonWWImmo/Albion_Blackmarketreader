// The live market's math (premium, see api/_lib/marketLive.js for the snapshot): every route of
// every item from the prices as they stand now, after Albion's market fees.

/** One market of one item: 0 for nothing, else [sell, sellAt, buy, buyAt] (prices in silver, times in minutes since 1970); gear can carry the cheapest listing of each quality after it (Normal .. Masterpiece). */
export type PriceCell = 0 | [number, number, number, number];
/** One market of one item: 0 for nothing, else [soldPerDay, avgPrice] over the last 7 days. */
export type VolumeCell = 0 | [number, number];

export type LiveSnapshot = {
  region: string;
  locations: string[];
  pricesAt: string;
  volumeAt: string | null;
  prices: Record<string, PriceCell[]>;
  volume: Record<string, VolumeCell[]>;
};

import { isDailyAt } from "../../../../api/_lib/dailyFill.js";

export const BLACK_MARKET = "Black Market";
/** Sales tax with and without Albion Premium, and the fee for listing a sell order. */
export const SALES_TAX = { premium: 0.04, normal: 0.08 };
export const SETUP_FEE = 0.025;

export type FlipOptions = {
  /** instant: sell into the best buy order; order: list a sell order at the cheapest listing (the Black Market is always instant) */
  mode: "instant" | "order";
  albionPremium: boolean;
  /** both prices at most this old */
  maxAgeH: number;
  minProfitPct: number;
  maxCost: number | null;
  minSold: number;
  /** "ALL" or "T4".."T8" */
  tier: string;
  search: string;
  sort: "pct" | "silver" | "sold";
};

export type Flip = {
  id: string;
  from: string;
  to: string;
  buy: number;
  buyAt: number;
  sell: number;
  sellAt: number;
  /** true when the sale fills a buy order (always at the Black Market) */
  instant: boolean;
  /** silver per item after the fees */
  profit: number;
  profitPct: number;
  /** sold per day at the target, null when unknown */
  sold: number | null;
  /** pieces a day one could move: what the target sells, but never more than the city you buy in trades (at least the one listed); null when unknown */
  pieces: number | null;
  /** so far above the cost that the price is probably not real */
  suspect: boolean;
};

export const tierOf = (id: string) => id.match(/^(T\d)_/)?.[1] ?? "";

/** The quality (1 Normal .. 5 Masterpiece) of a cell's cheapest listing; a 4-long cell lists only Normal. */
function cheapestQuality(cell: readonly number[]): number {
  if (cell.length <= 4) return 1;
  for (let q = 1; q <= 5; q += 1) if (cell[3 + q] === cell[0]) return q;
  return 1;
}

/** What a sell order of one quality can ask: its cheapest listing, capped by any better quality listed for less; 0 when none. */
function listingOf(cell: readonly number[], quality: number): number {
  if (cell.length <= 4) return quality === 1 ? cell[0] : 0;
  const own = cell[3 + quality] ?? 0;
  if (!own) return 0;
  let price = own;
  for (let q = quality + 1; q <= 5; q += 1) if (cell[3 + q] && cell[3 + q] < price) price = cell[3 + q];
  return price;
}

/**
 * What one item earns on one route, or null when one side has no fitting price. A sell order is
 * priced in the quality you bought (the cheapest listing's): a Normal does not sell for an
 * Excellent's price.
 */
export function routeFor(
  id: string,
  snap: LiveSnapshot,
  fromAt: number,
  toAt: number,
  opts: Pick<FlipOptions, "mode" | "albionPremium" | "maxAgeH">,
  nowMinute: number
): Flip | null {
  const cells = snap.prices[id];
  const source = cells?.[fromAt];
  const target = cells?.[toAt];
  if (!source || !target || fromAt === toAt) return null;
  const from = snap.locations[fromAt];
  const to = snap.locations[toAt];
  if (from === BLACK_MARKET) return null; // the Black Market only buys
  const oldest = nowMinute - opts.maxAgeH * 60;
  const [buy, buyAt] = [source[0], source[1]];
  if (!buy || buyAt < oldest) return null;
  const instant = opts.mode === "instant" || to === BLACK_MARKET;
  const [sell, sellAt] = instant ? [target[2], target[3]] : [listingOf(target, cheapestQuality(source)), target[1]];
  if (!sell || sellAt < oldest) return null;
  const fee = (opts.albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (instant ? 0 : SETUP_FEE);
  const profit = Math.round(sell * (1 - fee) - buy);
  const volume = snap.volume[id]?.[toAt];
  const supply = snap.volume[id]?.[fromAt];
  return {
    id,
    from,
    to,
    buy,
    buyAt,
    sell,
    sellAt,
    instant,
    profit,
    profitPct: (profit / buy) * 100,
    sold: volume ? volume[0] : null,
    pieces: volume ? Math.min(volume[0], Math.max(1, supply ? supply[0] : 0)) : null,
    suspect: sell >= 5 * buy
  };
}

const better = (sort: FlipOptions["sort"]) => (a: Flip, b: Flip) =>
  sort === "silver" ? b.profit - a.profit : sort === "sold" ? (b.sold ?? -1) - (a.sold ?? -1) || b.profitPct - a.profitPct : b.profitPct - a.profitPct;

export type RouteOptions = Omit<FlipOptions, "sort">;

/**
 * Every route of every item that passes the filters, not only the best one: each city to each
 * other city (sold as `mode` says) and to the Black Market (always into its buy orders). The trade
 * matrix groups these by route; the list takes the best per item from them.
 */
export function computeRoutes(snap: LiveSnapshot, opts: RouteOptions, nowMinute: number, nameOf: (id: string) => string): Flip[] {
  const term = opts.search.trim().toLowerCase();
  const all = snap.locations.map((_, i) => i);
  const sources = all.filter((i) => snap.locations[i] !== BLACK_MARKET);
  const minSold = Object.keys(snap.volume).length ? opts.minSold : 0;
  const out: Flip[] = [];
  for (const id of Object.keys(snap.prices)) {
    if (opts.tier !== "ALL" && tierOf(id) !== opts.tier) continue;
    if (term && !id.toLowerCase().includes(term) && !nameOf(id).toLowerCase().includes(term)) continue;
    for (const s of sources) {
      for (const t of all) {
        const flip = routeFor(id, snap, s, t, opts, nowMinute);
        if (!flip || flip.profit <= 0 || flip.profitPct < opts.minProfitPct) continue;
        if (opts.maxCost != null && flip.buy > opts.maxCost) continue;
        if (minSold > 0 && (flip.sold ?? 0) < minSold) continue;
        out.push(flip);
      }
    }
  }
  return out;
}

/** The best of each item's routes (by `sort`), best first. */
export function bestPerItem(routes: readonly Flip[], sort: FlipOptions["sort"]): Flip[] {
  const pick = better(sort);
  const best = new Map<string, Flip>();
  for (const r of routes) {
    const hit = best.get(r.id);
    if (!hit || pick(r, hit) < 0) best.set(r.id, r);
  }
  return [...best.values()].sort(pick);
}

/**
 * What the flips out of one city could make a day: profit × pieces of its 10 best items (no suspect
 * prices), and how many items flip there.
 */
export function cityPotential(routes: readonly Flip[], city: string): { perDay: number; count: number } {
  const top = bestPerItem(routes.filter((r) => r.from === city && !r.suspect), "silver");
  const daily = top.map((f) => f.profit * (f.pieces ?? 0)).sort((a, b) => b - a).slice(0, 10);
  return { perDay: daily.reduce((sum, perDay) => sum + perDay, 0), count: top.length };
}

/** Below this share of prices from the last 6 hours, the filter opens to 24 hours. */
const FEW_FRESH = 0.2;

/**
 * How old prices may be when the player has not said: 6 hours, but 24 on a server where few players
 * send prices (Asia had 1 % of the Black Market's within 6 hours: hardly a flip was left).
 */
export function autoAgeH(snap: { locations: string[]; prices: Record<string, ReadonlyArray<0 | readonly number[]>> }, nowMinute: number): number {
  const bm = snap.locations.indexOf(BLACK_MARKET);
  let all = 0;
  let fresh = 0;
  for (const id of Object.keys(snap.prices)) {
    snap.prices[id].forEach((cell, i) => {
      const at = cell ? (i === bm ? cell[3] : cell[1]) : 0;
      if (!at) return;
      all += 1;
      if (nowMinute - at <= 6 * 60) fresh += 1;
    });
  }
  return all && fresh / all < FEW_FRESH ? 24 : 6;
}

/** "now", "12m", "3h", "2d"; "daily" for a price from the daily data */
export function ageLabel(atMinute: number, nowMinute: number): string {
  if (isDailyAt(atMinute)) return "daily";
  const minutes = Math.max(0, nowMinute - atMinute);
  if (minutes < 2) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}
