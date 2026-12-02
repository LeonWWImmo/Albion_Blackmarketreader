// What a crafted piece of gear sells for, given the quality it comes out in.
//
// Albion rolls the quality of a crafted item: one roll, plus one more for every full 100 points of
// crafting quality bonus (the rest of the points is the chance of one further roll), and the item
// keeps its best roll. The bonus comes from the specs (crafting-calculator/specs/data.ts,
// computeQualityBonus) and focus. Numbers from Albion Free Market's write-up of the mechanics
// ("How Crafting Quality Chances Work in Albion Online", 2026); the official wiki has no formula.
import { SETUP_FEE_RATE } from "@shared/albion/marketTax";
import type { CityCraftRow, SellMode } from "./cityCraft";

export const QUALITY_NAMES = ["Normal", "Good", "Outstanding", "Excellent", "Masterpiece"] as const;

/** The chance of each quality in one roll, Normal to Masterpiece. */
export const ROLL_ODDS = [0.689, 0.25, 0.05, 0.01, 0.001] as const;

/** Every full 100 points of quality bonus is one more roll. */
export const POINTS_PER_ROLL = 100;

/** Shares of the qualities when the best of `rolls` rolls counts. */
function bestOf(rolls: number): number[] {
  let below = 0;
  let before = 0;
  return ROLL_ODDS.map((odds) => {
    below += odds;
    // P(best <= this quality) - P(best <= the quality before)
    const atMost = Math.min(1, below) ** rolls;
    const share = atMost - before;
    before = atMost;
    return share;
  });
}

/** The share of each quality, Normal to Masterpiece, for a crafting quality bonus (0 = one roll). */
export function qualityShares(bonus: number): number[] {
  const points = Math.max(0, bonus);
  const rolls = 1 + Math.floor(points / POINTS_PER_ROLL);
  const extra = (points % POINTS_PER_ROLL) / POINTS_PER_ROLL;
  const without = bestOf(rolls);
  if (!extra) return without;
  const withOne = bestOf(rolls + 1);
  return without.map((share, q) => share * (1 - extra) + withOne[q] * extra);
}

/** A share that sells only one quality: picked by the player. */
export const onlyQuality = (quality: number): number[] => QUALITY_NAMES.map((_, q) => (q === quality ? 1 : 0));

/** A better quality listed above this many times the Normal price is taken for a troll listing. */
export const QUALITY_PRICE_CAP = 3;

/**
 * The price of each quality for selling. A better piece sells for at least what the next worse
 * quality sells for (listed at that price it is the better buy), so a quality nobody lists, or one
 * listed cheaper, takes the worse quality's price: more quality never lowers the price. A listing
 * above QUALITY_PRICE_CAP × Normal counts as not listed (one city's lone Masterpiece listing at a
 * fantasy price would top the ranking). Without a Normal listing, `normal` (the cheapest listing of
 * any quality) stands in; without either there is no quality pricing (null).
 */
export function fillQualityPrices(prices: readonly number[], normal = 0): number[] | null {
  const base = prices[0] > 0 ? prices[0] : normal;
  if (!(base > 0)) return null;
  const cap = base * QUALITY_PRICE_CAP;
  let last = base;
  return QUALITY_NAMES.map((_, q) => (q === 0 ? base : (last = prices[q] > 0 && prices[q] <= cap ? Math.max(prices[q], last) : last)));
}

/**
 * The row priced at the quality shares instead of the cheapest listing: sale, fees, profit and
 * everything that follows. Only sell orders differ by quality (a buy order of Normal takes any
 * quality), so instant selling and rows without quality prices come back as they were.
 */
export function withQuality(row: CityCraftRow, shares: readonly number[] | null, sell: SellMode, taxRate: number): CityCraftRow {
  if (!shares || !row.qualityPrices || sell !== "order") return row;
  const unit = row.qualityPrices.reduce((sum, price, q) => sum + price * (shares[q] ?? 0), 0);
  if (!(unit > 0)) return row;
  const fees = unit * (taxRate + SETUP_FEE_RATE);
  const net = unit - fees;
  const profit = net - row.cost + row.journal;
  return {
    ...row,
    sale: { ...row.sale, unit },
    fees,
    net,
    profit,
    roi: row.cost > 0 ? (profit / row.cost) * 100 : 0,
    dailyProfit: profit * row.sold,
    qualityShares: [...shares]
  };
}
