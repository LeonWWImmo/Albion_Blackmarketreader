import { readFile, readdir, writeFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { writeVersions } from "./vite.dataVersions";
import { packDays, packDeals, packItems, readRows, type Packed } from "./src/features/dashboard/pack";
import { packCities } from "./src/features/crafting-calculator/cityPack";
import { packIndex } from "./src/features/price-checker/core/itemPack";
import type { ItemRow } from "./src/features/price-checker/core/items";
import { REGIONS, blackMarketResultsFiles } from "./src/shared/region/regions";

const PUBLIC = new URL("public/", import.meta.url);
const read = (file: string) => readFile(new URL(file, PUBLIC), "utf8");

/**
 * public/data/flipper-<region>.json (deals, the last month's average, the prices' time) and
 * flipper-days-<region>.json (a year of averages, loaded with the chart), from the daily data; and
 * crafting-<region>.json (city prices of the Crafting Calculator); items.json (the item list); and
 * flipper-items.json (every item's name, loaded with live prices).
 */
async function writeData() {
  const index = JSON.parse(await read("data/items-index.json")) as ItemRow[];
  // needs no daily data: it is there in every case
  await writeFile(new URL("data/items.json", PUBLIC), JSON.stringify(packIndex(index)));
  const slugs = new Map(index.map(([id, , slug]) => [id, slug]));
  const history = JSON.parse(await read("avg-profit-history.json"));
  const pictures = new Set(await readdir(new URL("itemicons/deals/", PUBLIC)).catch(() => []));
  await writeFile(new URL("data/flipper-items.json", PUBLIC), JSON.stringify(packItems(slugs)));
  await Promise.all(
    REGIONS.map(async ({ id }) => {
      const files = await Promise.all(blackMarketResultsFiles(id).map(read));
      const bm = JSON.parse(await read(`data/bm-crafter-${id}.json`)) as { generatedAt?: string; items?: [string, number, number][] };
      const at = bm.generatedAt ?? null;
      const sold = new Set((bm.items ?? []).filter((item) => item[2] > 0).map((item) => item[0]));
      const rows = files.flatMap(readRows);
      const ids = new Set(rows.map((row) => String((row as unknown[])[1] ?? "")));
      const bare = [...ids].filter((item) => item && !pictures.has(`${item}-l.avif`));
      const deals: Packed = { at, days: packDays(history[id], 30), bare, ...packDeals(rows, slugs) };
      await writeFile(new URL(`data/flipper-${id}.json`, PUBLIC), JSON.stringify(deals));
      const cities = JSON.parse(await read(`data/crafting-results-${id}.json`));
      await writeFile(new URL(`data/crafting-${id}.json`, PUBLIC), JSON.stringify(packCities(cities, rows, sold)));
      await writeFile(new URL(`data/flipper-days-${id}.json`, PUBLIC), JSON.stringify(packDays(history[id], 365)));
    })
  );
}

/**
 * The Blackmarket Flipper is the page most visitors see first, so the build packs its data small
 * (what its HTML asks for at once: vite.pageHeads.ts).
 */
export function flipper(): Plugin {
  let building = false;
  return {
    name: "flipper",
    configResolved(config) {
      building = config.command === "build";
    },
    async buildStart() {
      if (process.env.VITEST) return;
      try {
        await writeData();
        await writeVersions();
      } catch (error) {
        // the dev server also starts without the daily data
        if (building) throw error;
        this.warn(`the flipper has no deals, run "npm run data:pull" (${(error as Error).message})`);
      }
    }
  };
}
