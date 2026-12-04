// The Enchant Flipper's math (premium): buy gear in a city, enchant it with runes, souls or relics
// and sell it one or more levels up in the same city, from the live snapshot (every 30 minutes).
// Enchanting keeps the quality, so a sell order is bought and sold in the same quality.
import { BLACK_MARKET, type LiveCell, type LiveSnapshot } from "@shared/live/liveData";
import { SALES_TAX, SETUP_FEE } from "../../city-flipper/core/flips";
import COUNTS from "./enchantCounts.json";

/** what each step takes: .0 -> .1 runes, .1 -> .2 souls, .2 -> .3 relics (there is no .3 -> .4) */
export const MATERIALS = ["", "RUNE", "SOUL", "RELIC"] as const;
export const MATERIAL_NAME = ["", "Rune", "Soul", "Relic"];
export const QUALITY_NAME = ["Any", "Normal", "Good", "Outstanding", "Excellent", "Masterpiece"];
export const MAX_LEVEL = 3;
/** a sale this far above the cost is probably a stale listing, not a deal */
const SUSPECT = 3;

const counts: Record<string, number> = COUNTS;

export type EnchantOptions = {
  /** order: buy and list a sell order in the same quality; instant: buy the cheapest of any quality, sell into the best buy order */
  mode: "order" | "instant";
  albionPremium: boolean;
  /** every price at most this old */
  maxAgeH: number;
  minProfitPct: number;
  minSold: number;
  /** "ALL" or "T4".."T8" */
  tier: string;
  /** "ALL" or a city */
  city: string;
  /** "ALL" or the level you buy at, "0".."2" */
  from: string;
  search: string;
};

export type EnchantSort = "day" | "silver" | "pct";

export type MaterialUse = { level: number; id: string; count: number; price: number; at: number; city: string };

export type EnchantFlip = {
  /** item id without enchant, e.g. T5_BAG */
  base: string;
  tier: number;
  from: number;
  to: number;
  city: string;
  /** 1..5; 0 when bought in any quality and sold into a buy order */
  quality: number;
  buy: number;
  buyAt: number;
  sell: number;
  sellAt: number;
  instant: boolean;
  materials: MaterialUse[];
  materialCost: number;
  /** what the sale pays after tax (and the setup fee for a sell order) */
  net: number;
  profit: number;
  profitPct: number;
  /** sold a day of the enchanted item in that city, null when unknown */
  sold: number | null;
  perDay: number;
  suspect: boolean;
};

/** Runes, souls or relics one step of this item takes (the same for every step and tier), 0 when it cannot be enchanted. */
export const enchantCount = (base: string) => counts[base.replace(/^T\d_/, "")] ?? 0;
export const idAt = (base: string, level: number) => (level ? `${base}@${level}` : base);
export const tierOf = (id: string) => Number(id.match(/^T(\d)_/)?.[1] ?? 0);

/** The cheapest sell order of one quality (1 Normal .. 5 Masterpiece) in a cell, 0 when none. */
export function qualityPrice(cell: LiveCell | undefined, quality: number): number {
  if (!cell) return 0;
  if (cell.length > 4) return cell[3 + quality] ?? 0;
  // only Normal is listed there, so the cheapest listing is the Normal one
  return quality === 1 ? cell[0] : 0;
}

/** A material's price in the city, else the cheapest other city (runes, souls and relics are light to carry). */
export function materialPrice(snap: LiveSnapshot, id: string, cityAt: number, oldest: number): Omit<MaterialUse, "level" | "count"> | null {
  const cells = snap.prices[id];
  if (!cells) return null;
  const fresh = (i: number) => {
    const cell = cells[i];
    return cell && cell[0] && cell[1] >= oldest && snap.locations[i] !== BLACK_MARKET ? cell : null;
  };
  const here = fresh(cityAt);
  if (here) return { id, price: here[0], at: here[1], city: snap.locations[cityAt] };
  let best: Omit<MaterialUse, "level" | "count"> | null = null;
  for (let i = 0; i < cells.length; i += 1) {
    const cell = fresh(i);
    if (cell && (!best || cell[0] < best.price)) best = { id, price: cell[0], at: cell[1], city: snap.locations[i] };
  }
  return best;
}

/** One item enchanted from `from` to `to` in one city, the best quality for it; null without fitting prices. */
export function enchantFor(
  snap: LiveSnapshot,
  base: string,
  cityAt: number,
  from: number,
  to: number,
  opts: Pick<EnchantOptions, "mode" | "albionPremium" | "maxAgeH">,
  nowMinute: number
): EnchantFlip | null {
  const count = enchantCount(base);
  const source = snap.prices[idAt(base, from)]?.[cityAt];
  const target = snap.prices[idAt(base, to)]?.[cityAt];
  if (!count || !source || !target || from >= to || to > MAX_LEVEL) return null;
  const oldest = nowMinute - opts.maxAgeH * 60;
  const tier = tierOf(base);

  const materials: MaterialUse[] = [];
  for (let level = from + 1; level <= to; level += 1) {
    const price = materialPrice(snap, `T${tier}_${MATERIALS[level]}`, cityAt, oldest);
    if (!price) return null;
    materials.push({ ...price, level, count });
  }
  const materialCost = materials.reduce((sum, m) => sum + m.count * m.price, 0);

  const instant = opts.mode === "instant";
  const fee = (opts.albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (instant ? 0 : SETUP_FEE);
  if (source[1] < oldest) return null;
  // instant: any quality fills a buy order, so buy the cheapest listing of any quality
  const offers = instant
    ? [{ quality: 0, buy: source[0], sell: target[2], sellAt: target[3] }]
    : [1, 2, 3, 4, 5].map((quality) => ({ quality, buy: qualityPrice(source, quality), sell: qualityPrice(target, quality), sellAt: target[1] }));

  let best: EnchantFlip | null = null;
  for (const offer of offers) {
    if (!offer.buy || !offer.sell || offer.sellAt < oldest) continue;
    const net = offer.sell * (1 - fee);
    const cost = offer.buy + materialCost;
    const profit = Math.round(net - cost);
    if (best && profit <= best.profit) continue;
    const volume = snap.volume[idAt(base, to)]?.[cityAt];
    const sold = volume ? volume[0] : null;
    best = {
      base,
      tier,
      from,
      to,
      city: snap.locations[cityAt],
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

const better = (sort: EnchantSort) => (a: EnchantFlip, b: EnchantFlip) =>
  sort === "silver" ? b.profit - a.profit : sort === "pct" ? b.profitPct - a.profitPct : b.perDay - a.perDay || b.profit - a.profit;

/**
 * Every item that pays to enchant, one row per item and city: its best step (by what it makes a
 * day, then per item). Only the cities (not the Black Market: it buys .x items like any other).
 */
export function enchantFlips(snap: LiveSnapshot, opts: EnchantOptions, nowMinute: number, nameOf: (id: string) => string, sort: EnchantSort = "day"): EnchantFlip[] {
  const term = opts.search.trim().toLowerCase();
  const cities = snap.locations.map((_, i) => i).filter((i) => snap.locations[i] !== BLACK_MARKET && (opts.city === "ALL" || snap.locations[i] === opts.city));
  const starts = opts.from === "ALL" ? [0, 1, 2] : [Number(opts.from)];
  const minSold = Object.keys(snap.volume).length ? opts.minSold : 0;
  const pick = better(sort);
  const out: EnchantFlip[] = [];
  for (const base of Object.keys(snap.prices)) {
    if (base.includes("@") || !enchantCount(base) || tierOf(base) < 4) continue;
    if (opts.tier !== "ALL" && `T${tierOf(base)}` !== opts.tier) continue;
    if (term && !base.toLowerCase().includes(term) && !nameOf(base).toLowerCase().includes(term)) continue;
    for (const at of cities) {
      let best: EnchantFlip | null = null;
      for (const from of starts) {
        for (let to = from + 1; to <= MAX_LEVEL; to += 1) {
          const flip = enchantFor(snap, base, at, from, to, opts, nowMinute);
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

export type LadderStep = {
  /** what you pay at the buy level and below, what a sale fetches above it (in the flip's quality), 0 where none */
  price: number;
  /** the runes, souls or relics that lead up to this level (none for .0) */
  material: MaterialUse | null;
  /** above the buy level: the materials from the buy level up to here, null when one has no price */
  enchantCost: number | null;
  /** above the buy level: the profit when sold here, null without a price */
  profit: number | null;
};

/** Each level .0 to .3 in the flip's city: its price, the material that leads to it and, above the buy level, what enchanting up to it costs and makes. */
export function ladderOf(snap: LiveSnapshot, flip: EnchantFlip, opts: Pick<EnchantOptions, "albionPremium" | "maxAgeH">, nowMinute: number): LadderStep[] {
  const at = snap.locations.indexOf(flip.city);
  const oldest = nowMinute - opts.maxAgeH * 60;
  const fee = (opts.albionPremium ? SALES_TAX.premium : SALES_TAX.normal) + (flip.instant ? 0 : SETUP_FEE);
  const count = enchantCount(flip.base);
  let enchantCost: number | null = 0;
  return [0, 1, 2, 3].map((level) => {
    const cell = snap.prices[idAt(flip.base, level)]?.[at];
    const sells = level > flip.from;
    const price =
      level === flip.from ? flip.buy : level === flip.to ? flip.sell : flip.instant && sells ? (cell ? cell[2] : 0) : flip.quality ? qualityPrice(cell, flip.quality) : cell ? cell[0] : 0;
    const found = level ? (flip.materials.find((m) => m.level === level) ?? materialPrice(snap, `T${flip.tier}_${MATERIALS[level]}`, at, oldest)) : null;
    const material = found ? { ...found, level, count } : null;
    if (!sells) return { price, material, enchantCost: null, profit: null };
    enchantCost = enchantCost != null && material ? enchantCost + material.count * material.price : null;
    const profit = price && enchantCost != null ? Math.round(price * (1 - fee) - flip.buy - enchantCost) : null;
    return { price, material, enchantCost, profit };
  });
}
