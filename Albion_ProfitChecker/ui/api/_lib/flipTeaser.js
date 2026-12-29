// The City Flipper's free preview: what the flips of each city could make a day, and the best 3
// flips out of Lymhurst only, worked out on the server from the live snapshot with the page's
// standard settings (CityFlipperPage.tsx DEFAULTS: sell orders, to the Black Market, prices up to
// 6 hours old, 24 where few are that young). Only those rows leave the server, so a visitor without premium has nothing more in
// the browser to unlock. A plain-JS copy of src/features/city-flipper/core/flips.ts (the functions
// cannot load the TypeScript in src/); api/_tests/flip-teaser.test.js checks both give the same rows.

export const FLIP_TEASER_CITY = "Lymhurst";
export const FLIP_TEASER_ROWS = 3;
/** The City Flipper's standard settings (CityFlipperPage.tsx DEFAULTS). */
export const FLIP_SETTINGS = { to: "Black Market", mode: "order", albionPremium: true, maxAgeH: 6, minProfitPct: 10, maxCost: null, minSold: 1, tier: "ALL" };
/** The markets you can buy in (the Black Market only buys), in the page's order. */
export const FLIP_CITIES = ["Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];

const BLACK_MARKET = "Black Market";
const SALES_TAX = { premium: 0.04, normal: 0.08 };
const SETUP_FEE = 0.025;

/** Below this share of prices from the last 6 hours, the filter opens to 24 hours. */
const FEW_FRESH = 0.2;

/** flips.ts autoAgeH: how old prices may be, 6 hours or 24 on a server with few fresh ones. */
export function autoAgeH(snap, nowMinute) {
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

/** The quality (1 Normal .. 5 Masterpiece) of a cell's cheapest listing; a 4-long cell lists only Normal. */
function cheapestQuality(cell) {
  if (cell.length <= 4) return 1;
  for (let q = 1; q <= 5; q += 1) if (cell[3 + q] === cell[0]) return q;
  return 1;
}

/** What a sell order of one quality can ask: its cheapest listing, capped by any better quality listed for less; 0 when none. */
function listingOf(cell, quality) {
  if (cell.length <= 4) return quality === 1 ? cell[0] : 0;
  const own = cell[3 + quality] ?? 0;
  if (!own) return 0;
  let price = own;
  for (let q = quality + 1; q <= 5; q += 1) if (cell[3 + q] && cell[3 + q] < price) price = cell[3 + q];
  return price;
}

/** flips.ts routeFor: what one item earns on one route, or null. */
export function teaserRoute(id, snap, fromAt, toAt, opts, nowMinute) {
  const cells = snap.prices[id];
  const source = cells?.[fromAt];
  const target = cells?.[toAt];
  if (!source || !target || fromAt === toAt) return null;
  const from = snap.locations[fromAt];
  const to = snap.locations[toAt];
  if (from === BLACK_MARKET) return null;
  const oldest = nowMinute - opts.maxAgeH * 60;
  const [buy, buyAt] = [source[0], source[1]];
  if (!buy || buyAt < oldest) return null;
  const instant = opts.mode === "instant" || to === BLACK_MARKET;
  const [sell, sellAt] = instant ? [target[2], target[3]] : [listingOf(target, cheapestQuality(source)), target[1]];
  if (!sell || sellAt < oldest) return null;
  const fee = (opts.albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (instant ? 0 : SETUP_FEE);
  const profit = Math.round(sell * (1 - fee) - buy);
  const volume = snap.volume?.[id]?.[toAt];
  const supply = snap.volume?.[id]?.[fromAt];
  const pieces = volume ? Math.min(volume[0], Math.max(1, supply ? supply[0] : 0)) : null;
  return { id, from, to, buy, buyAt, sell, sellAt, instant, profit, profitPct: (profit / buy) * 100, sold: volume ? volume[0] : null, pieces, suspect: sell >= 5 * buy };
}

/** flips.ts computeRoutes with the standard settings and no search, only to the standard target. */
function teaserRoutes(snap, nowMinute, opts) {
  const all = snap.locations.map((_, i) => i);
  const sources = all.filter((i) => snap.locations[i] !== BLACK_MARKET);
  const targets = all.filter((i) => snap.locations[i] === opts.to);
  const minSold = Object.keys(snap.volume ?? {}).length ? opts.minSold : 0;
  const out = [];
  for (const id of Object.keys(snap.prices)) {
    for (const s of sources) {
      for (const t of targets) {
        const flip = teaserRoute(id, snap, s, t, opts, nowMinute);
        if (!flip || flip.profit <= 0 || flip.profitPct < opts.minProfitPct) continue;
        if (minSold > 0 && (flip.sold ?? 0) < minSold) continue;
        out.push(flip);
      }
    }
  }
  return out;
}

/** flips.ts bestPerItem with sort "silver": each item's best route, most profit first. */
function bestPerItem(routes) {
  const pick = (a, b) => b.profit - a.profit;
  const best = new Map();
  for (const r of routes) {
    const hit = best.get(r.id);
    if (!hit || pick(r, hit) < 0) best.set(r.id, r);
  }
  return [...best.values()].sort(pick);
}

/**
 * Per city you can buy in, what its flips could make a day (flips.ts cityPotential: profit ×
 * pieces a day of the 10 best items, no suspect prices) and how many items flip; and the best three
 * flips out of the preview city.
 */
export function flipTeaser(snap, nowMinute = Math.round(Date.now() / 60000)) {
  const settings = { ...FLIP_SETTINGS, maxAgeH: autoAgeH(snap, nowMinute) };
  const routes = teaserRoutes(snap, nowMinute, settings);
  const cities = FLIP_CITIES.map((city) => {
    const top = bestPerItem(routes.filter((r) => r.from === city && !r.suspect));
    const daily = top
      .map((f) => f.profit * (f.pieces ?? 0))
      .sort((a, b) => b - a)
      .slice(0, 10);
    return { city, perDay: Math.round(daily.reduce((sum, perDay) => sum + perDay, 0)), count: top.length };
  });
  const here = bestPerItem(routes.filter((r) => r.from === FLIP_TEASER_CITY && !r.suspect));
  return {
    city: FLIP_TEASER_CITY,
    settings,
    cities,
    top: here.slice(0, FLIP_TEASER_ROWS).map((f) => ({ ...f, profitPct: Math.round(f.profitPct * 10) / 10 }))
  };
}
