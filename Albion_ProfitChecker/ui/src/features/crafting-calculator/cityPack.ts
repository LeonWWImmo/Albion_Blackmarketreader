// The daily city prices of every crafted item (crafting-results-<region>.json, 2 MB of text) packed into the
// one small file this page loads: public/data/crafting-<region>.json, written by vite.flipper.ts.
export type PackedCities = {
  at: string | null;
  cities: string[];
  tiers: number[];
  enchants: number[];
  /** kind ("MAIN_SWORD") -> its prices, city by city, there enchantment by enchantment, tier by tier; "" is no price */
  kinds: Record<string, string>;
  /** sold a day on the Black Market, for the items bm-crafter-<region>.json has no number for */
  sold: Record<string, number>;
};
type Source = {
  generatedAt?: string;
  cities: string[];
  tiers: number[];
  enchants: number[];
  items: { itemId: string; baseId: string; tier: number; enchant: number; prices: Record<string, number> }[];
};

/**
 * `rows` are the Black Market deals ([city, item, price there, Black Market price, sold a day]): they fill a
 * city the daily prices miss, and the sales of items that are not in `known` (bm-crafter's own numbers).
 */
export function packCities(source: Source, rows: readonly unknown[], known: ReadonlySet<string> = new Set()): PackedCities {
  const spare = new Map(rows.map((row) => [`${(row as unknown[])[0]} ${(row as unknown[])[1]}`, Number((row as unknown[])[2]) || 0]));
  const sold: Record<string, number> = {};
  for (const row of rows as [string, string, number, number, number][]) if (!known.has(row[1]) && row[4] > (sold[row[1]] ?? 0)) sold[row[1]] = row[4];
  const { cities, tiers, enchants } = source;
  const kinds: Record<string, number[]> = {};
  for (const item of source.items) {
    const prices = (kinds[item.baseId] ??= new Array(cities.length * enchants.length * tiers.length).fill(0));
    cities.forEach((city, c) => {
      prices[(c * enchants.length + enchants.indexOf(item.enchant)) * tiers.length + tiers.indexOf(item.tier)] =
        item.prices[city] || spare.get(`${city} ${item.itemId}`) || 0;
    });
  }
  return {
    at: source.generatedAt ?? null,
    cities,
    tiers,
    enchants,
    kinds: Object.fromEntries(Object.entries(kinds).map(([kind, prices]) => [kind, prices.map((price) => price || "").join()])),
    sold
  };
}

/** item id -> city -> price */
export function unpackCities({ cities, tiers, enchants, kinds }: Omit<PackedCities, "sold">): Map<string, Record<string, number>> {
  const items = new Map<string, Record<string, number>>();
  for (const [kind, text] of Object.entries(kinds)) {
    const prices = text.split(",");
    prices.forEach((price, i) => {
      if (!price) return;
      const enchant = enchants[Math.floor(i / tiers.length) % enchants.length];
      const id = `T${tiers[i % tiers.length]}_${kind}${enchant ? `@${enchant}` : ""}`;
      const item = items.get(id) ?? {};
      item[cities[Math.floor(i / tiers.length / enchants.length)]] = Number(price);
      items.set(id, item);
    });
  }
  return items;
}
