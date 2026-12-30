// The Blackmarket Flipper's numbers: reading the packed deals, filters, order, what lies in the pot and
// the average profit per day. No React here (deals.test.ts).
import { fetchData } from "@shared/data/dataVersion";
import { itemIcon } from "@shared/assets/assets";
import type { PriceSource } from "@shared/live/liveData";
import type { RegionId } from "@shared/region/regions";
import { CITIES, TIER_NAMES, type City, type Packed, type PackedDays, type PackedItems, type PackedRow } from "./pack";

export { CITIES, type City };
export type Sort = "silver" | "percent" | "sold";
export const TIERS = ["T4", "T5", "T6", "T7", "T8"] as const;
export const RANGES = { "1W": 7, "1M": 30, "6M": 180, "1Y": 365 } as const;
export type Range = keyof typeof RANGES;

export type Deal = {
  key: string;
  id: string;
  /** without the tier: "Prowling Staff" */
  name: string;
  /** as the game writes it: "Elder's Prowling Staff" */
  fullName: string;
  tier: string;
  enchant: number;
  /** "8.2" */
  level: string;
  city: City;
  buy: number;
  sell: number;
  /** silver per item */
  gain: number;
  percent: number;
  /** pieces the Black Market buys a day, on average */
  sold: number;
  /** its page in the Price Checker, null when it has none */
  page: string | null;
  /** we have a small picture of it (scripts/flipper-icons.mjs) */
  picture: boolean;
  /** the Black Market price is many times the city's: probably not real */
  suspect: boolean;
  /** on live prices (liveDeals.ts): where both prices come from and when the live ones were seen (minutes since 1970) */
  from?: { buy: PriceSource; sell: PriceSource; buyAt: number | null; sellAt: number | null };
};

export type Filters = {
  search: string;
  /** "T4" to "T8", several at once; none: all */
  tiers: string[];
  minPercent: number;
  maxCost: number | null;
  minSold: number;
};

const lower = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

type DealParts = Pick<Deal, "name" | "enchant" | "city" | "buy" | "sell" | "sold" | "picture"> & {
  /** the id without tier and enchantment */
  kind: string;
  /** the end of its page's address in the Price Checker, "" when it has none */
  slug: string;
  tier: number;
  /** a Black Market price this many times the city's is probably not real */
  suspectFrom?: number;
};

export function makeDeal({ kind, slug, tier, suspectFrom = 20, ...deal }: DealParts): Deal {
  const { name, enchant, city, buy, sell } = deal;
  const id = `T${tier}_${kind}${enchant ? `@${enchant}` : ""}`;
  const tierName = TIER_NAMES[tier] ?? "";
  return {
    ...deal,
    key: `${city}|${id}`,
    id,
    fullName: `${tierName} ${name}`.trim(),
    tier: `T${tier}`,
    level: `${tier}.${enchant}`,
    gain: sell - buy,
    percent: buy > 0 ? (sell / buy - 1) * 100 : 0,
    page: slug ? `/prices/${tierName.toLowerCase().replace("'", "")}-${slug}${enchant ? `?e=${enchant}` : ""}` : null,
    suspect: buy > 0 && sell >= suspectFrom * buy
  };
}

/** The deals of a packed file (pack.ts). */
export function unpack({ kinds, bare }: Pick<Packed, "kinds" | "bare">): Deal[] {
  const without = new Set(bare);
  return Object.entries(kinds).flatMap(([kind, [name, slug, ...rows]]) =>
    (rows as PackedRow[]).flatMap(([level, sell, sold, ...places]) => {
      const tier = Math.floor(level / 10);
      const enchant = level % 10;
      const picture = !without.has(`T${tier}_${kind}${enchant ? `@${enchant}` : ""}`);
      return Array.from({ length: places.length / 2 }, (_, i) =>
        makeDeal({ kind, name, slug, tier, enchant, city: CITIES[places[2 * i]], buy: places[2 * i + 1], sell, sold, picture })
      );
    })
  );
}

declare global {
  interface Window {
    /** the data the HTML asked for before any code was here (vite.flipperData.ts) */
    __flipper?: { region: string; data: Promise<Packed> };
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetchData(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

export type Today = Omit<Packed, "kinds" | "bare"> & { deals: Deal[] };

/** A server's deals of the day. */
export async function loadToday(region: RegionId): Promise<Today> {
  const url = `/data/flipper-${region}.json`;
  const early = window.__flipper;
  delete window.__flipper;
  const packed = await (early?.region === region ? early.data.catch(() => getJson<Packed>(url)) : getJson<Packed>(url));
  return { at: packed.at, span: packed.span, days: packed.days, deals: unpack(packed) };
}

/** A year of average profits, for the chart. */
export const loadYear = (region: RegionId) => getJson<PackedDays>(`/data/flipper-days-${region}.json`);

/** Names and pages of every item, for live deals that are not in the daily list. */
export const loadItems = () => getJson<PackedItems>("/data/flipper-items.json");

/** What a player types into a number field: "100.000", "100,000", "1,5" (null: empty or no number). */
export function parseAmount(raw: string): number | null {
  const compact = raw.replace(/\s+/g, "");
  if (!compact) return null;
  const value = Number(compact.replace(/[.,](?=\d{3}(?:\D|$))/g, "").replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

export function filterDeals(deals: Deal[], { search, tiers, minPercent, maxCost, minSold }: Filters): Deal[] {
  const kept = deals.filter(
    (deal) =>
      deal.percent >= minPercent &&
      (!tiers.length || tiers.includes(deal.tier)) &&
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

export type ProfitDay = { date: string; value: number; day: number };

/**
 * The average profit per day of a range, which ends with the last day there is. Days without data are
 * left out, and so are broken ones: a single fake price can lift a day's average to thousands of
 * percent, many times a usual day.
 */
export function profitDays({ to, avg }: PackedDays, city: City | null, range: Range): ProfitDay[] {
  const list = (city && avg[city]) || avg.ALL || [];
  const days = RANGES[range];
  const out = list.slice(-days).flatMap((value, i, part) => {
    const back = part.length - 1 - i;
    return value ? [{ date: new Date(Date.parse(to) - back * 86_400_000).toISOString().slice(0, 10), value, day: days - 1 - back }] : [];
  });
  const usual = out.map((entry) => entry.value).sort((a, b) => a - b)[Math.floor((out.length - 1) / 2)];
  return out.filter((entry) => entry.value <= 3 * usual);
}

/** The picture of exactly this item, small (96 px) or large (217 px), made at the build (scripts/flipper-icons.mjs). */
export const dealIcon = (id: string, large: boolean) => `/itemicons/deals/${id}${large ? "-l" : ""}.avif`;
/** What to try when a picture does not load: the game's own, then ours of the same kind of item. */
export const spareIcons = (id: string, large: boolean) => [
  `https://render.albiononline.com/v1/item/${id}.png?size=${large ? 217 : 100}`,
  itemIcon(`T4_${id.split("@")[0].replace(/^T\d+_/, "")}`)
];

export const silver = (value: number) => Math.round(value).toLocaleString("de-DE");
/** Pieces sold a day. */
export const pieces = (value: number) => (value < 10 ? value.toFixed(1) : silver(value));
export const signed = (value: number) => `${value >= 0 ? "+" : ""}${silver(value)}`;
export const percent = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
/** "950m", "1.10b": big sums at a glance. */
export function short(value: number): string {
  if (value >= 999.5e6) return `${(value / 1e9).toFixed(2)}b`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 99.95e6 ? 0 : 1)}m`;
  return value >= 1e4 ? `${Math.round(value / 1e3)}k` : silver(value);
}
