import fs from "node:fs/promises";
import path from "node:path";
import { AodpStop, createAodpClient, packIds } from "../api/_lib/aodpClient.js";
import { REGIONS as REGION_LIST } from "../api/_lib/regions.js";
import { eachRegion, regionsFromArgs } from "./region-args.mjs";

/**
 * Refreshes Food & Potion price data from the Albion Online Data Project.
 * Reads item IDs from the bundled recipe/ingredient JSON and writes per-city price files
 * consumed by src/features/food-potion-crafter/data (consumable-ingredient-prices-*, {category}-prices-*).
 *
 * Usage:
 *   node scripts/refresh-food-potion-data.mjs          # every region (regions.js)
 *   node scripts/refresh-food-potion-data.mjs eu       # EU only (or us, asia)
 */

/** AODP host per server (regions.js): https://<host>.albion-online-data.com */
const REGIONS = Object.fromEntries(REGION_LIST.map((r) => [r.id, r.aodp]));

const CITIES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon", "Brecilien"];
const MAX_PRICE_AGE_DAYS = 30;
const aodp = createAodpClient();

const rootDir = process.cwd();
const publicDataDir = path.join(rootDir, "public", "data");

function parseApiDate(raw) {
  const date = new Date(String(raw || ""));
  return Number.isNaN(date.getTime()) ? null : date;
}

async function readJson(file) {
  const raw = await fs.readFile(path.join(publicDataDir, file), "utf8");
  return JSON.parse(raw);
}

const priceUrl = (host, itemIds, cities) =>
  `https://${host}.albion-online-data.com/api/v2/stats/prices/${itemIds.map(encodeURIComponent).join(",")}.json?locations=${encodeURIComponent(cities.join(","))}`;

function pickBestPrices(rows) {
  const best = new Map();
  const ageLimit = new Date(Date.now() - MAX_PRICE_AGE_DAYS * 24 * 60 * 60 * 1000);

  for (const row of rows) {
    const itemId = String(row.item_id || "").trim();
    const city = String(row.city || "").trim();
    const price = Number(row.sell_price_min || 0);
    if (!itemId || !city || !Number.isFinite(price) || price <= 0) continue;

    const date = parseApiDate(row.sell_price_min_date);
    const isFresh = date && date >= ageLimit;
    const key = `${itemId}::${city}`;
    const current = best.get(key);

    if (!current) {
      best.set(key, { price, date, isFresh });
      continue;
    }
    if (isFresh && !current.isFresh) {
      best.set(key, { price, date, isFresh });
      continue;
    }
    if (isFresh === current.isFresh) {
      const currentTime = current.date ? current.date.getTime() : 0;
      const nextTime = date ? date.getTime() : 0;
      if (nextTime >= currentTime) best.set(key, { price, date, isFresh });
    }
  }
  return best;
}

// as many ids per request as the URL takes; the client keeps AODP's limits and waits out a 429
async function fetchAllPrices(host, itemIds, cities) {
  const best = new Map();
  for (const batch of packIds(itemIds, (ids) => priceUrl(host, ids, cities))) {
    const rows = await aodp.getJson(priceUrl(host, batch, cities));
    for (const [key, value] of pickBestPrices(rows)) best.set(key, value);
  }
  return best;
}

const HISTORY_BATCH_SIZE = 20;

/** One history batch (daily item_count) for the given items across all cities. */
function fetchHistoryBatch(host, itemIds, cities) {
  return aodp.getJson(`https://${host}.albion-online-data.com/api/v2/stats/history/${itemIds.map(encodeURIComponent).join(",")}.json?time-scale=24&locations=${encodeURIComponent(cities.join(","))}`);
}

/**
 * Average units sold per day per item, aggregated across all cities.
 * AODP history (time-scale 24) returns daily item_count buckets; we average the
 * total daily volume over the days returned. A failed batch leaves its items without a volume;
 * only AodpStop (AODP keeps throttling) ends the job. Returns Map(itemId -> sold).
 */
async function fetchAllSold(host, itemIds, cities) {
  const sold = new Map();
  for (let i = 0; i < itemIds.length; i += HISTORY_BATCH_SIZE) {
    const batch = itemIds.slice(i, i + HISTORY_BATCH_SIZE);
    let rows;
    try {
      rows = await fetchHistoryBatch(host, batch, cities);
    } catch (error) {
      if (error instanceof AodpStop) throw error;
      console.error("history batch failed", error instanceof Error ? error.message : error);
      rows = [];
    }
    const totals = new Map(); // itemId -> { total, days:Set }
    for (const row of Array.isArray(rows) ? rows : []) {
      const itemId = String(row.item_id || "").trim();
      if (!itemId || !Array.isArray(row.data)) continue;
      if (!totals.has(itemId)) totals.set(itemId, { total: 0, days: new Set() });
      const acc = totals.get(itemId);
      for (const point of row.data) {
        const count = Number(point.item_count || 0);
        if (!Number.isFinite(count) || count <= 0) continue;
        acc.total += count;
        const day = String(point.timestamp || "").slice(0, 10);
        if (day) acc.days.add(day);
      }
    }
    for (const [itemId, acc] of totals) {
      const days = Math.max(1, acc.days.size);
      sold.set(itemId, Math.round(acc.total / days));
    }
  }
  return sold;
}

function buildPricesPayload(region, itemIds, priceMap, soldMap = null) {
  const items = itemIds.map((itemId) => {
    const tierMatch = itemId.match(/^T(\d+)_/);
    const prices = Object.fromEntries(
      CITIES.map((city) => [city, Number(priceMap.get(`${itemId}::${city}`)?.price || 0)]).filter(([, value]) => value > 0)
    );
    const item = { itemId, tier: tierMatch ? Number(tierMatch[1]) : 0, prices };
    if (soldMap) {
      const sold = Number(soldMap.get(itemId) || 0);
      if (sold > 0) item.sold = sold;
    }
    return item;
  });
  return { generatedAt: new Date().toISOString(), region, cities: CITIES, count: items.length, items };
}

// Enchant materials, fetched as ingredients so enchanted-craft costs resolve.
// Food .1/.2/.3 = Basic/Fancy/Special Fish Sauce; Potion .1/.2/.3 = Basic/Refined/Pure Arcane Extract.
const FISH_SAUCE_IDS = ["T1_FISHSAUCE_LEVEL1", "T1_FISHSAUCE_LEVEL2", "T1_FISHSAUCE_LEVEL3"];
const ARCANE_EXTRACT_IDS = ["T1_ALCHEMY_EXTRACT_LEVEL1", "T1_ALCHEMY_EXTRACT_LEVEL2", "T1_ALCHEMY_EXTRACT_LEVEL3"];

async function loadItemIds() {
  const [foodDoc, potionDoc, ingredientsDoc] = await Promise.all([
    readJson("recipes-food.json"),
    readJson("recipes-potions.json"),
    readJson("consumable-ingredients.json"),
  ]);
  const foodRecipes = foodDoc.recipes || [];
  const potionRecipes = potionDoc.recipes || [];
  const baseFoodIds = foodRecipes.map((r) => r.itemId).filter(Boolean);
  // Enchanted food has real Albion ids of the form T8_MEAL_STEW@1 / @2 / @3 (fish-sauce enchant).
  const enchantedFoodIds = foodRecipes
    .filter((r) => (r.fishSauceQty || 0) > 0)
    .flatMap((r) => [1, 2, 3].map((e) => `${r.itemId}@${e}`));
  const foodIds = [...new Set([...baseFoodIds, ...enchantedFoodIds])];
  const basePotionIds = potionRecipes.map((r) => r.itemId).filter(Boolean);
  // Enchanted potions have real Albion ids of the form T6_POTION_HEAL@1 / @2 / @3 (arcane-extract enchant).
  const enchantedPotionIds = potionRecipes
    .filter((r) => (r.arcaneExtractQty || 0) > 0)
    .flatMap((r) => [1, 2, 3].map((e) => `${r.itemId}@${e}`));
  const potionIds = [...new Set([...basePotionIds, ...enchantedPotionIds])];
  const ingredientIds = [
    ...new Set([
      ...(ingredientsDoc.ingredients || []).map((i) => i.itemId).filter(Boolean),
      ...FISH_SAUCE_IDS,
      ...ARCANE_EXTRACT_IDS,
    ]),
  ];
  return { foodIds, potionIds, ingredientIds };
}

async function refreshRegion(region, ids) {
  const host = REGIONS[region];
  if (!host) throw new Error(`unknown region: ${region}`);

  console.log(`[${region}] fetching ${ids.ingredientIds.length} ingredients + ${ids.foodIds.length} food + ${ids.potionIds.length} potions...`);

  const ingredientPrices = await fetchAllPrices(host, ids.ingredientIds, CITIES);
  const foodPrices = await fetchAllPrices(host, ids.foodIds, CITIES);
  const potionPrices = await fetchAllPrices(host, ids.potionIds, CITIES);

  // Real units-sold-per-day for the crafted outputs (food + potions).
  const foodSold = await fetchAllSold(host, ids.foodIds, CITIES);
  const potionSold = await fetchAllSold(host, ids.potionIds, CITIES);

  await fs.writeFile(
    path.join(publicDataDir, `consumable-ingredient-prices-${region}.json`),
    JSON.stringify(buildPricesPayload(region, ids.ingredientIds, ingredientPrices), null, 2)
  );
  await fs.writeFile(
    path.join(publicDataDir, `food-prices-${region}.json`),
    JSON.stringify(buildPricesPayload(region, ids.foodIds, foodPrices, foodSold), null, 2)
  );
  await fs.writeFile(
    path.join(publicDataDir, `potion-prices-${region}.json`),
    JSON.stringify(buildPricesPayload(region, ids.potionIds, potionPrices, potionSold), null, 2)
  );

  console.log(`[${region}] wrote consumable-ingredient-prices, food-prices, potion-prices.`);
}

async function main() {
  const regions = regionsFromArgs(process.argv.slice(2));
  const ids = await loadItemIds();

  await eachRegion(regions, (region) => refreshRegion(region, ids));
  console.log("Food & Potion price refresh complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => aodp.report());
