// The homepage's deals: today's best from every city, from the same small file the Blackmarket Flipper reads.
import { useEffect, useState } from "react";
import { filterDeals, loadToday, type Deal } from "../../features/dashboard/deals";
import { useDataVersion } from "@shared/data/dataVersion";
import type { RegionId } from "@shared/region/regions";

export type HomeDeals = { count: number; top: Deal[]; byCity: Deal[] };

/** Caerleon has the Black Market itself: nothing to ride there. */
const ROYAL = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch"];

export function pickDeals(all: Deal[]): HomeDeals {
  const real = filterDeals(all, { search: "", tiers: [], minPercent: 30, maxCost: null, minSold: 0 }).filter((deal) => !deal.suspect);
  // what one sells at least once a day and is worth the ride most
  const worth = (deal: Deal) => deal.gain * Math.min(deal.sold, 4);
  const best = real.filter((deal) => deal.sold >= 1 && deal.picture).sort((a, b) => worth(b) - worth(a));
  const kinds = new Set<string>();
  const top = best.filter((deal) => !kinds.has(deal.name) && kinds.add(deal.name));
  const used = new Set<string>();
  const byCity = ROYAL.flatMap((city) => {
    const deal = best.find((d) => d.city === city && !used.has(d.name)) ?? best.find((d) => d.city === city);
    if (deal) used.add(deal.name);
    return deal ? [deal] : [];
  }).sort((a, b) => worth(b) - worth(a));
  return { count: real.length, top: top.slice(0, 6).sort((a, b) => b.gain - a.gain), byCity };
}

/** null while it loads, "none" when it could not. */
export function useHomeDeals(region: RegionId): HomeDeals | "none" | null {
  const [deals, setDeals] = useState<{ of: string; is: HomeDeals | "none" } | null>(null);
  const version = useDataVersion(`/data/flipper-${region}.json`);
  useEffect(() => {
    let alive = true;
    loadToday(region).then(
      (today) => alive && setDeals({ of: region, is: pickDeals(today.deals) }),
      () => alive && setDeals({ of: region, is: "none" })
    );
    return () => {
      alive = false;
    };
  }, [region, version]);
  return deals?.of === region ? deals.is : null;
}
