// Packs a server's daily files into the one small file the Blackmarket Flipper loads
// (public/data/flipper-<region>.json, written by vite.flipper.ts; read by unpack() in deals.ts).
// It holds what the page shows and nothing twice: an item's name, price and sales once for all cities.
import { baseName } from "../../shared/albion/itemNames";

export const CITIES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon"] as const;
export type City = (typeof CITIES)[number];
/** Albion's name of a tier, in front of the item's: "Elder's Bow" is the T8 one. */
export const TIER_NAMES: Record<string, string> = { 4: "Adept's", 5: "Expert's", 6: "Master's", 7: "Grandmaster's", 8: "Elder's" };

/** [level (52: T5, enchantment 2), Black Market price, sold a day, then city number and price there, for every city] */
export type PackedRow = number[];
/** name, the end of its page's address in the Price Checker ("" when it has none), rows */
export type PackedKind = [string, string, ...PackedRow[]];
/** public/data/flipper-items.json: kind -> name, end of its page's address */
export type PackedItems = Record<string, [string, string]>;
export type PackedDays = {
  /** the last day; the lists end with it */
  to: string;
  /** average profit % per day, "ALL" or a city; null: a day without data */
  avg: Record<string, (number | null)[]>;
};
export type Packed = {
  /** when the prices were fetched */
  at: string | null;
  span: string;
  days: PackedDays;
  kinds: Record<string, PackedKind>;
  /** items without a small picture of ours */
  bare: string[];
};

const plain = (value: string) => value.toLowerCase().replace(/[.\s]+/g, " ").trim();

/** "BAG" and "CAPE" have no name of their own in the list: written like the others. */
export function itemName(id: string): string {
  const name = baseName(id);
  return /[a-z]/.test(name) ? name : name.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** The rows of public/results-*.js: "window.results = [[city, id, city price, Black Market price, sold a day, profit %, span], ...]". */
export function readRows(text: string): unknown[] {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  return start < 0 || end <= start ? [] : (JSON.parse(text.slice(start, end + 1)) as unknown[]);
}

/** Every tier's page is "<tier name>-<kind>": the end of that address, "" for an item that breaks the rule. */
function slugEnd(tier: string, slug = ""): string {
  const prefix = `${TIER_NAMES[tier]?.toLowerCase().replace("'", "")}-`;
  return slug.startsWith(prefix) ? slug.slice(prefix.length) : "";
}

/** Every kind of item with a tier from 4 to 8, from the Price Checker's list. */
export function packItems(slugs: Map<string, string>): PackedItems {
  const items: PackedItems = {};
  for (const [id, slug] of slugs) {
    const [, tier, kind] = id.match(/^T([4-8])_([^@]+)$/) ?? [];
    if (!kind) continue;
    const end = slugEnd(tier, slug);
    const entry = (items[kind] ??= [itemName(id), end]);
    if (entry[1] !== end) entry[1] = "";
  }
  return items;
}

export function packDeals(rows: unknown[], slugs: Map<string, string>): Pick<Packed, "span" | "kinds"> {
  const kinds: Record<string, PackedKind> = {};
  const seen = new Set<string>();
  let span = "14d";
  const read = rows.filter(Array.isArray).map((row) => ({ city: CITIES.findIndex((name) => plain(name) === plain(String(row[0]))), id: String(row[1] ?? ""), row }));
  // alike next to alike: the file compresses better
  read.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.city - b.city));
  for (const { city, id, row } of read) {
    const [, tier, kind, enchant = "0"] = id.match(/^T(\d)_([^@]+)(?:@(\d))?$/) ?? [];
    if (city < 0 || !kind || seen.has(`${city}|${id}`)) continue;
    seen.add(`${city}|${id}`);
    const [buy, sell, sold] = [row[2], row[3], row[4]].map((value) => Number(value) || 0);
    if (row[6]) span = String(row[6]);
    const end = slugEnd(tier, slugs.get(id.split("@")[0]));
    const entry = (kinds[kind] ??= [itemName(id), end]);
    if (entry[1] !== end) entry[1] = "";
    const level = Number(tier) * 10 + Number(enchant);
    const same = (entry.slice(2) as PackedRow[]).find((other) => other[0] === level && other[1] === sell && other[2] === sold);
    if (same) same.push(city, buy);
    else entry.push([level, sell, sold, city, buy]);
  }
  return { span, kinds };
}

type HistoryDay = { date: string; avg: number };

/** The history of a server as lists without dates, `keep` days long. */
export function packDays(block: Record<string, HistoryDay[]> | undefined, keep: number): PackedDays {
  const dates = Object.values(block ?? {}).flatMap((list) => list.map((day) => day.date)).sort();
  const to = dates[dates.length - 1] ?? "";
  if (!to) return { to, avg: {} };
  const first = Date.parse(dates[0]);
  const length = Math.min(keep, Math.round((Date.parse(to) - first) / 86_400_000) + 1);
  const avg = Object.fromEntries(
    Object.entries(block ?? {}).map(([where, list]) => {
      const byDate = new Map(list.map((day) => [day.date, Math.round(day.avg * 10) / 10]));
      return [where, Array.from({ length }, (_, i) => byDate.get(new Date(Date.parse(to) - (length - 1 - i) * 86_400_000).toISOString().slice(0, 10)) || null)];
    })
  );
  return { to, avg };
}
