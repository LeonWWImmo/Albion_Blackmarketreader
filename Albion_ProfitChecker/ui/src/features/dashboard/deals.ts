// The Blackmarket Flipper's numbers: reading the daily deals, filters, order, what lies in the pot and
// the average profit per day. No React here (deals.test.ts).
import { baseName } from "@shared/albion/itemNames";
import { itemIcon } from "@shared/assets/assets";
import { blackMarketResultsFiles, type RegionId } from "@shared/region/regions";

export const CITIES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon"] as const;
export type City = (typeof CITIES)[number];
export type Sort = "silver" | "percent" | "sold";
export const TIERS = ["T4", "T5", "T6", "T7", "T8"] as const;
export const RANGES = { "1W": 7, "1M": 30, "6M": 180, "1Y": 365 } as const;
export type Range = keyof typeof RANGES;

export type Deal = {
  key: string;
  id: string;
  name: string;
  tier: string;
  enchant: number;
  /** "8.2" */
  level: string;
  city: string;
  buy: number;
  sell: number;
  /** silver per item */
  gain: number;
  percent: number;
  /** pieces the Black Market buys a day, on average */
  sold: number;
  /** the days the average is from, e.g. "14d" */
  span: string;
  /** the Black Market price is 20 times the city's or more: probably not real */
  suspect: boolean;
};

export type Filters = {
  search: string;
  /** "ALL" or "T4" to "T8" */
  tier: string;
  minPercent: number;
  maxCost: number | null;
  minSold: number;
};

const lower = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
/** "BAG" and "CAPE" have no name of their own in the list: written like the others. */
const itemName = (id: string) => {
  const name = baseName(id);
  return /[a-z]/.test(name) ? name : name.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
};
const cityKey = (value: string) => lower(value).replace(/\./g, "");

/** A row of public/results-*.js: [city, id, city price, Black Market price, sold a day, profit %, span]. */
export function toDeal(row: unknown): Deal | null {
  if (!Array.isArray(row)) return null;
  const [rawCity, rawId, lym, bm, sold, profit, span] = row;
  const id = String(rawId || "").trim();
  const city = CITIES.find((name) => cityKey(name) === cityKey(String(rawCity || ""))) ?? String(rawCity || "").trim();
  if (!city || !id) return null;
  const buy = Number(lym) || 0;
  const sell = Number(bm) || 0;
  const tier = id.match(/^T\d+/)?.[0] ?? "";
  const enchant = Number(id.match(/@([0-4])/)?.[1] ?? 0);
  return {
    key: `${city}|${id}`,
    id,
    name: itemName(id),
    tier,
    enchant,
    level: `${tier.slice(1) || "?"}.${enchant}`,
    city,
    buy,
    sell,
    gain: sell - buy,
    percent: Number(profit) || 0,
    sold: Number(sold) || 0,
    span: String(span || "14d"),
    suspect: buy > 0 && sell >= 20 * buy
  };
}

/** The deals of one file's text ("window.results = [...]"). */
export function parseDeals(text: string): Deal[] {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  const rows = JSON.parse(text.slice(start, end + 1)) as unknown[];
  return rows.map(toDeal).filter((deal): deal is Deal => deal !== null);
}

/** The deals of a server. A missing file is skipped; no file at all is an error. */
export async function loadDeals(region: RegionId): Promise<Deal[]> {
  const parts = await Promise.all(
    blackMarketResultsFiles(region).map(async (file) => {
      try {
        const response = await fetch(`/${file}`);
        return response.ok ? parseDeals(await response.text()) : null;
      } catch {
        return null;
      }
    })
  );
  if (parts.every((part) => part === null)) throw new Error("no deals");
  // an item can be in both files
  const byKey = new Map<string, Deal>();
  for (const deal of parts.flatMap((part) => part ?? [])) if (!byKey.has(deal.key)) byKey.set(deal.key, deal);
  return [...byKey.values()];
}

/** What a player types into a number field: "100.000", "100,000", "1,5" (null: empty or no number). */
export function parseAmount(raw: string): number | null {
  const compact = raw.replace(/\s+/g, "");
  if (!compact) return null;
  const value = Number(compact.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

export function filterDeals(deals: Deal[], { search, tier, minPercent, maxCost, minSold }: Filters): Deal[] {
  const kept = deals.filter(
    (deal) =>
      deal.percent >= minPercent &&
      (tier === "ALL" || deal.tier === tier) &&
      (maxCost === null || (deal.buy > 0 && deal.buy <= maxCost)) &&
      deal.sold >= minSold
  );
  const term = lower(search);
  if (!term) return kept;
  // a picked suggestion means that item, not every name it is part of
  if (kept.some((deal) => lower(deal.name) === term)) return kept.filter((deal) => lower(deal.name) === term);
  return kept.filter((deal) => [deal.name, `${deal.level} ${deal.name}`, deal.id, deal.city, deal.tier].some((text) => lower(text).includes(term)));
}

const RANK: Record<Sort, (deal: Deal) => number> = {
  silver: (deal) => deal.gain,
  percent: (deal) => deal.percent,
  sold: (deal) => deal.sold
};

/** Best first; prices that are probably not real come last. */
export function sortDeals(deals: Deal[], sort: Sort): Deal[] {
  const rank = RANK[sort];
  return [...deals].sort((a, b) => Number(a.suspect) - Number(b.suspect) || rank(b) - rank(a));
}

/**
 * The silver in the pot: what the deals bring a day if every piece the Black Market buys came from
 * them. The same item from several cities is sold once, so only its best city counts.
 */
export function silverInPot(deals: Deal[]): number {
  const best = new Map<string, number>();
  for (const deal of deals) {
    if (deal.suspect || deal.gain <= 0) continue;
    best.set(deal.id, Math.max(best.get(deal.id) ?? 0, deal.gain * deal.sold));
  }
  return [...best.values()].reduce((sum, value) => sum + value, 0);
}

export type History = Record<string, Record<string, { date: string; avg: number }[]>>;
export type ProfitDay = { date: string; value: number; day: number };

/**
 * The average profit per day of a range. Days without data are left out, and so are broken ones: a
 * single fake price can lift a day's average to thousands of percent, many times a usual day.
 */
export function profitDays(history: History | null, region: RegionId, city: City | null, range: Range, today = new Date()): ProfitDay[] {
  const block = history?.[region];
  const byDate = new Map(((city && block?.[city]) || block?.ALL || []).map(({ date, avg }) => [date, Number(avg)]));
  const days = RANGES[range];
  const out: ProfitDay[] = [];
  for (let day = 0; day < days; day += 1) {
    const date = new Date(today.getTime() - (days - 1 - day) * 86_400_000).toISOString().slice(0, 10);
    const value = byDate.get(date);
    if (value && value > 0) out.push({ date, value, day });
  }
  const usual = out.map((entry) => entry.value).sort((a, b) => a - b)[Math.floor((out.length - 1) / 2)];
  return out.filter((entry) => entry.value <= 3 * usual);
}

/** The game's picture of exactly this item (tier frame and enchantment glow). */
export const dealIcon = (id: string, size: number) => `https://render.albiononline.com/v1/item/${id}.png?size=${size}`;
/** Our own picture, one per kind of item: for when the game's picture server does not answer. */
export const spareIcon = (id: string) => itemIcon(`T4_${id.split("@")[0].replace(/^T\d+_/, "")}`);

export const silver = (value: number) => Math.round(value).toLocaleString("de-DE");
export const signed = (value: number) => `${value >= 0 ? "+" : ""}${silver(value)}`;
export const percent = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
/** "950m", "1.10b": big sums at a glance. */
export function short(value: number): string {
  if (value >= 999.5e6) return `${(value / 1e9).toFixed(2)}b`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 99.95e6 ? 0 : 1)}m`;
  return value >= 1e4 ? `${Math.round(value / 1e3)}k` : silver(value);
}
