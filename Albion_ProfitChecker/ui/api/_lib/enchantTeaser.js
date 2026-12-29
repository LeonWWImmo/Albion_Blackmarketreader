// The Enchant Flipper's free preview: how many enchants pay in every city, and the best 3 in
// Lymhurst only (with the ladder of the best one), worked out on the server with the page's standard settings (EnchantFlipperPage.tsx DEFAULTS: sell orders, sold where
// bought, any start level, live prices up to 24 hours old and the daily data where there is
// none, dailyFill.js). Only those rows leave the server, so a
// visitor without premium has nothing more in the browser to unlock. A plain-JS copy of
// src/features/enchant-flipper/core/enchant.ts (the functions cannot load the TypeScript in src/);
// api/_tests/enchant-teaser.test.js checks both give the same rows.
import { createRequire } from "node:module";

// a plain require() with a fixed path, so Vercel's file tracer packs the JSON into the function
const require = createRequire(import.meta.url);
const counts = require("../../src/features/enchant-flipper/core/enchantCounts.json");

import { fillSnapshot } from "./dailyFill.js";

export const ENCHANT_TEASER_CITY = "Lymhurst";
export const ENCHANT_TEASER_ROWS = 3;
/** The Enchant Flipper's standard settings (EnchantFlipperPage.tsx DEFAULTS). */
export const ENCHANT_SETTINGS = { mode: "order", albionPremium: true, maxAgeH: 24, minProfitPct: 10, minSold: 1, tier: "ALL", buyCity: "ALL", sellCity: "SAME", from: "ALL", sort: "day" };

const BLACK_MARKET = "Black Market";
const SALES_TAX = { premium: 0.04, normal: 0.08 };
const SETUP_FEE = 0.025;
const MATERIALS = ["", "RUNE", "SOUL", "RELIC"];
const MAX_LEVEL = 3;
const SUSPECT = 3;

const enchantCount = (base) => counts[base.replace(/^T\d_/, "")] ?? 0;
const idAt = (base, level) => (level ? `${base}@${level}` : base);
const tierOf = (id) => Number(id.match(/^T(\d)_/)?.[1] ?? 0);
const feeOf = (albionPremium, instant) => (albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (instant ? 0 : SETUP_FEE);

function qualityPrice(cell, quality) {
  if (!cell) return 0;
  if (cell.length > 4) return cell[3 + quality] ?? 0;
  return quality === 1 ? cell[0] : 0;
}

function sellPrice(cell, quality) {
  const own = qualityPrice(cell, quality);
  if (!own) return 0;
  let price = own;
  for (let q = quality + 1; q <= 5; q += 1) {
    const better = qualityPrice(cell, q);
    if (better && better < price) price = better;
  }
  return price;
}

function materialPrice(snap, id, cityAt, oldest) {
  const cells = snap.prices[id];
  if (!cells) return null;
  const fresh = (i) => {
    const cell = cells[i];
    return cell && cell[0] && cell[1] >= oldest && snap.locations[i] !== BLACK_MARKET ? cell : null;
  };
  const here = fresh(cityAt);
  if (here) return { id, price: here[0], at: here[1], city: snap.locations[cityAt] };
  let best = null;
  for (let i = 0; i < cells.length; i += 1) {
    const cell = fresh(i);
    if (cell && (!best || cell[0] < best.price)) best = { id, price: cell[0], at: cell[1], city: snap.locations[i] };
  }
  return best;
}

/** enchant.ts enchantFor */
export function teaserEnchant(snap, base, buyAt, sellAt, from, to, opts, nowMinute) {
  const count = enchantCount(base);
  const source = snap.prices[idAt(base, from)]?.[buyAt];
  const target = snap.prices[idAt(base, to)]?.[sellAt];
  if (!count || !source || !target || from >= to || to > MAX_LEVEL) return null;
  const oldest = nowMinute - opts.maxAgeH * 60;
  if (source[1] < oldest) return null;
  const tier = tierOf(base);

  const materials = [];
  for (let level = from + 1; level <= to; level += 1) {
    const price = materialPrice(snap, `T${tier}_${MATERIALS[level]}`, buyAt, oldest);
    if (!price) return null;
    materials.push({ ...price, level, count });
  }
  const materialCost = materials.reduce((sum, m) => sum + m.count * m.price, 0);

  const instant = opts.mode === "instant";
  const fee = feeOf(opts.albionPremium, instant);
  const offers = instant
    ? [{ quality: 0, buy: source[0], sell: target[2], sellAt: target[3] }]
    : [1, 2, 3, 4, 5].map((quality) => ({ quality, buy: qualityPrice(source, quality), sell: sellPrice(target, quality), sellAt: target[1] }));
  const volume = snap.volume?.[idAt(base, to)]?.[sellAt];
  const sold = volume ? volume[0] : null;

  let best = null;
  for (const offer of offers) {
    if (!offer.buy || !offer.sell || offer.sellAt < oldest) continue;
    const net = offer.sell * (1 - fee);
    const cost = offer.buy + materialCost;
    const profit = Math.round(net - cost);
    if (best && profit <= best.profit) continue;
    best = {
      base,
      tier,
      from,
      to,
      buyCity: snap.locations[buyAt],
      sellCity: snap.locations[sellAt],
      quality: offer.quality,
      buy: offer.buy,
      buyAt: source[1],
      sell: offer.sell,
      sellAt: offer.sellAt,
      instant,
      materials,
      materialCost,
      net: Math.round(net),
      profit,
      profitPct: (profit / cost) * 100,
      sold,
      perDay: Math.max(0, profit) * (sold ?? 0),
      suspect: offer.sell > SUSPECT * cost
    };
  }
  return best;
}

/** enchant.ts enchantFlips with the standard settings, no search, sorted by silver a day. */
export function teaserEnchants(snap, nowMinute, opts = ENCHANT_SETTINGS) {
  const pick = (a, b) => b.perDay - a.perDay || b.profit - a.profit;
  const buyCities = snap.locations.map((_, i) => i).filter((i) => snap.locations[i] !== BLACK_MARKET);
  const minSold = Object.keys(snap.volume ?? {}).length ? opts.minSold : 0;
  const out = [];
  for (const base of Object.keys(snap.prices)) {
    if (base.includes("@") || !enchantCount(base) || tierOf(base) < 4) continue;
    for (const buyAt of buyCities) {
      let best = null;
      for (const from of [0, 1, 2]) {
        for (let to = from + 1; to <= MAX_LEVEL; to += 1) {
          const flip = teaserEnchant(snap, base, buyAt, buyAt, from, to, opts, nowMinute);
          if (!flip || flip.profit <= 0 || flip.profitPct < opts.minProfitPct) continue;
          if (minSold > 0 && (flip.sold ?? 0) < minSold) continue;
          if (!best || pick(flip, best) < 0) best = flip;
        }
      }
      if (best) out.push(best);
    }
  }
  return out.sort(pick);
}

/** enchant.ts ladderOf: each level's price, material, enchant cost and profit. */
export function teaserLadder(snap, flip, nowMinute, maxAgeH = ENCHANT_SETTINGS.maxAgeH) {
  const buyAt = snap.locations.indexOf(flip.buyCity);
  const sellAt = snap.locations.indexOf(flip.sellCity);
  const oldest = nowMinute - maxAgeH * 60;
  const fee = feeOf(ENCHANT_SETTINGS.albionPremium, flip.instant);
  const count = enchantCount(flip.base);
  let enchantCost = 0;
  return [0, 1, 2, 3].map((level) => {
    const sells = level > flip.from;
    const cell = snap.prices[idAt(flip.base, level)]?.[sells ? sellAt : buyAt];
    const price =
      level === flip.from ? flip.buy : level === flip.to ? flip.sell : flip.instant && sells ? (cell ? cell[2] : 0) : !flip.quality ? (cell ? cell[0] : 0) : sells ? sellPrice(cell, flip.quality) : qualityPrice(cell, flip.quality);
    const found = level ? (flip.materials.find((m) => m.level === level) ?? materialPrice(snap, `T${flip.tier}_${MATERIALS[level]}`, buyAt, oldest)) : null;
    const material = found ? { ...found, level, count } : null;
    if (!sells) return { price, material, enchantCost: null, profit: null };
    enchantCost = enchantCost != null && material ? enchantCost + material.count * material.price : null;
    const profit = price && enchantCost != null ? Math.round(price * (1 - fee) - flip.buy - enchantCost) : null;
    return { price, material, enchantCost, profit };
  });
}

/**
 * How many items pay to enchant in each city you can buy in, the best three in the preview city
 * (no suspect prices) and the ladder of the best one.
 */
export function enchantTeaser(snap, nowMinute = Math.round(Date.now() / 60000), daily = null) {
  const market = fillSnapshot(snap, daily, { maxAgeH: ENCHANT_SETTINGS.maxAgeH, now: nowMinute });
  const all = teaserEnchants(market, nowMinute, { ...ENCHANT_SETTINGS, maxAgeH: Infinity });
  const here = all.filter((f) => f.buyCity === ENCHANT_TEASER_CITY && !f.suspect);
  const top = here.slice(0, ENCHANT_TEASER_ROWS);
  return {
    city: ENCHANT_TEASER_CITY,
    settings: ENCHANT_SETTINGS,
    total: all.length,
    count: here.length,
    top,
    ladder: top.length ? teaserLadder(market, top[0], nowMinute, Infinity) : null
  };
}
