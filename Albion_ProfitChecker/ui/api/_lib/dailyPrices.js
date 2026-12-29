// The daily files (public/data) for the functions: the free previews fill their gaps with them
// (dailyFill.js). Every data update builds the site again, so the bundled files are the current ones.
import { createRequire } from "node:module";
import { dailyFromFiles } from "./dailyFill.js";

// a plain require() with fixed paths, so Vercel's file tracer packs the JSON into the function; only
// the asked server's files are read
const require = createRequire(import.meta.url);
const FILES = {
  eu: () => [require("../../public/data/crafting-results-eu.json"), require("../../public/data/materials-cities-eu.json"), require("../../public/data/artefacts-eu.json"), require("../../public/data/bm-crafter-eu.json")],
  us: () => [require("../../public/data/crafting-results-us.json"), require("../../public/data/materials-cities-us.json"), require("../../public/data/artefacts-us.json"), require("../../public/data/bm-crafter-us.json")],
  asia: () => [require("../../public/data/crafting-results-asia.json"), require("../../public/data/materials-cities-asia.json"), require("../../public/data/artefacts-asia.json"), require("../../public/data/bm-crafter-asia.json")]
};
export const DAILY_REGIONS = Object.keys(FILES);

const loaded = new Map();

/** A server's daily prices, or null when its files are not there (a new server before its first data). */
export function dailyPricesOf(region) {
  if (!loaded.has(region)) {
    let daily = null;
    try {
      daily = dailyFromFiles(...FILES[region]());
    } catch (err) {
      console.warn(`no daily prices for ${region}:`, err instanceof Error ? err.message : err);
    }
    loaded.set(region, daily);
  }
  return loaded.get(region);
}
