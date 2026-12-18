// The region loop of the data scripts (refresh-*.mjs): which servers a run covers, and one server
// at a time, so a server that fails does not cost the others their fresh data.
import { AodpStop } from "../api/_lib/aodpClient.js";
import { REGION_IDS, isRegionId } from "../api/_lib/regions.js";

/** The servers named on the command line ("eu", "asia", ...), or all of regions.js. An unknown name fails. */
export function regionsFromArgs(args) {
  const named = args.map((a) => String(a).toLowerCase());
  const unknown = named.filter((r) => !isRegionId(r));
  if (unknown.length) throw new Error(`unknown region: ${unknown.join(", ")} (use ${REGION_IDS.join(", ")})`);
  return named.length ? named : [...REGION_IDS];
}

/**
 * Runs `refresh(region)` for each server in turn. A server that fails is logged and the next one
 * still runs (each writes only its own files, so the failed one keeps its old data); at the end the
 * run fails if any did. AodpStop (AODP kept throttling) ends the run at once: no more asking.
 */
export async function eachRegion(regions, refresh, log = console.error) {
  const failed = [];
  for (const region of regions) {
    try {
      await refresh(region);
    } catch (error) {
      if (error instanceof AodpStop) throw error;
      log(`[${region}] failed, its old data stays: ${error instanceof Error ? error.message : error}`);
      failed.push(region);
    }
  }
  if (failed.length) throw new Error(`refresh failed for: ${failed.join(", ")}`);
}
