// The game servers for the site: the list itself lives in api/_lib/regions.js (shared with the API,
// the data jobs and the Discord bot); these are the helpers the pages use around it.
import { REGIONS, REGION_IDS, isRegionId, regionById } from "../../../api/_lib/regions";
import type { RegionId, RegionInfo } from "../../../api/_lib/regions";

export { REGIONS, REGION_IDS, isRegionId };
export type { RegionId, RegionInfo };

/** The region of a stored or sent value ("EU", "asia", ...), or null for anything else: never a guess. */
export function parseRegion(value: unknown): RegionId | null {
  const text = String(value ?? "").trim().toLowerCase();
  return isRegionId(text) ? text : null;
}

/** "Europe" for "eu" */
export const regionName = (id: RegionId): string => regionById(id)?.name ?? id.toUpperCase();

/** "EU" for "eu" */
export const regionShort = (id: RegionId): string => regionById(id)?.short ?? id.toUpperCase();

/** Every region but this one, in list order (the choices of a "switch region" dialog). */
export const otherRegions = (id: RegionId): readonly RegionInfo[] => REGIONS.filter((r) => r.id !== id);

/**
 * The Black Market results files of a region (the dashboard and the Crafting Calculator read them).
 * America's have no suffix: results-1.js, results-2.js; the others carry the region id.
 */
export function blackMarketResultsFiles(region: RegionId): string[] {
  const prefix = region === "us" ? "results" : `results-${region}`;
  return [`${prefix}-1.js`, `${prefix}-2.js`];
}
