// The Blackmarket Flipper's deals on live prices (premium): the same six cities and the same sums as the
// daily deals, from the snapshot every 30 minutes (shared/live/liveData.ts). No React here (liveDeals.test.ts).
import { BLACK_MARKET, cellOf, liveBuy, liveSell, pick, type LiveMode, type LiveSnapshot } from "@shared/live/liveData";
import { CITIES, makeDeal, type Deal } from "./deals";
import type { PackedItems } from "./pack";

/** The daily list has no deals below this, so the live ones start there too unless the player says otherwise. */
export const LEAST_PERCENT = 30;

const minute = () => Math.round(Date.now() / 60000);

/**
 * Every item the Black Market buys for more than a city asks. "live": both prices from the snapshot;
 * "fill": a price the snapshot has not got comes from the daily deals.
 */
export function liveDeals(daily: Deal[], items: PackedItems, snap: LiveSnapshot, mode: Exclude<LiveMode, "daily">, now = minute()): Deal[] {
  const byKey = new Map(daily.map((deal) => [deal.key, deal]));
  const byId = new Map(daily.map((deal) => [deal.id, deal]));
  const out: Deal[] = [];
  for (const id of new Set([...byId.keys(), ...Object.keys(snap.prices)])) {
    const known = byId.get(id);
    const [, tier, kind, enchant = "0"] = id.match(/^T([4-8])_([^@]+)(?:@(\d))?$/) ?? [];
    const item = items[kind];
    if (!kind || (!known && !item)) continue;
    const sell = pick(mode, liveBuy(snap, id, BLACK_MARKET, now), known?.sell ?? 0);
    if (!sell.source) continue;
    const volume = snap.volume[id]?.[snap.locations.indexOf(BLACK_MARKET)];
    for (const city of CITIES) {
      const buy = pick(mode, liveSell(snap, id, city, now), byKey.get(`${city}|${id}`)?.buy ?? 0);
      if (!buy.source || sell.price <= buy.price) continue;
      const isLive = buy.source === "live" || sell.source === "live";
      const deal = makeDeal({
        kind,
        name: known?.name ?? item[0],
        slug: item?.[1] ?? "",
        tier: Number(tier),
        enchant: Number(enchant),
        city,
        buy: buy.price,
        sell: sell.price,
        sold: volume ? volume[0] : (known?.sold ?? 0),
        // the build makes pictures of the daily deals only
        picture: known?.picture ?? false,
        // one old listing makes a live price wrong more easily than an average (as in the City Flipper)
        suspectFrom: isLive ? 5 : undefined
      });
      const city4 = cellOf(snap, id, city);
      const market4 = cellOf(snap, id, BLACK_MARKET);
      out.push({
        ...deal,
        page: known ? known.page : deal.page,
        from: { buy: buy.source, sell: sell.source, buyAt: buy.source === "live" && city4 ? city4[1] : null, sellAt: sell.source === "live" && market4 ? market4[3] : null }
      });
    }
  }
  return out;
}

/** How long ago a live price was seen: "just now", "12 min ago", "3 h ago". */
export function seenAgo(at: number, now = minute()): string {
  const minutes = Math.max(0, now - at);
  return minutes < 2 ? "just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}
