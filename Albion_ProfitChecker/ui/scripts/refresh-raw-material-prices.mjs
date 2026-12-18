// Raw material prices per city (ore, wood, fiber, hide, rock; T2-T8, .0-.4) for the Refining
// Calculator: public/data/raw-materials-cities-<region>.json. Run by
// .github/workflows/materials-prices-by-city.yml (it was inline code in that workflow before).
// Asks AODP through the shared client (api/_lib/aodpClient.js). A failed region writes nothing, so
// its old prices stay instead of zeros; AODP throttling us stops the job before anything is written.
//
// Usage: node scripts/refresh-raw-material-prices.mjs [eu|us|asia ...]   (default: every region)
import fs from "node:fs";
import path from "node:path";
import { AodpStop, createAodpClient, packIds } from "../api/_lib/aodpClient.js";
import { aodpBase } from "../api/_lib/regions.js";
import { eachRegion, regionsFromArgs } from "./region-args.mjs";

const materials = [
  { raw: "ORE", refined: "METALBAR" },
  { raw: "WOOD", refined: "PLANKS" },
  { raw: "FIBER", refined: "CLOTH" },
  { raw: "HIDE", refined: "LEATHER" },
  { raw: "ROCK", refined: "STONEBLOCK" }
];
const tiers = [2, 3, 4, 5, 6, 7, 8];
const enchants = [0, 1, 2, 3, 4];
const cities = ["Lymhurst", "Caerleon", "Bridgewatch", "Martlock", "Fort Sterling", "Thetford", "Brecilien"];

const outputDir = path.join("public", "data");

const aodp = createAodpClient();

function isEnchantAvailable(tier, enchant) {
  return tier >= 4 || enchant === 0;
}

function isItemAvailable(material, kind, tier, enchant) {
  if (!isEnchantAvailable(tier, enchant)) return false;
  return !(material.raw === "ROCK" && kind === "refined" && enchant > 0);
}

function buildItemIds(kind) {
  const ids = [];
  for (const material of materials) {
    const base = material[kind];
    for (const tier of tiers) {
      for (const enchant of enchants) {
        if (!isItemAvailable(material, kind, tier, enchant)) continue;
        if (enchant > 0) {
          ids.push(`T${tier}_${base}_LEVEL${enchant}@${enchant}`);
        } else {
          ids.push(`T${tier}_${base}`);
        }
      }
    }
  }
  return ids;
}

function parseMeta(itemId) {
  const tierMatch = itemId.match(/^T(\d+)_/);
  const enchantMatch = itemId.match(/@(\d+)/);
  const tier = tierMatch ? Number(tierMatch[1]) : null;
  const enchant = enchantMatch ? Number(enchantMatch[1]) : 0;
  return { tier, enchant };
}

async function fetchCurrentByCity(host, itemIds) {
  const byItem = new Map();
  const locations = encodeURIComponent(cities.join(","));
  const urlFor = (slice) => `${host}/prices/${slice.join(",")}.json?locations=${locations}`;

  for (const slice of packIds(itemIds, urlFor)) {
    const data = await aodp.getJson(urlFor(slice));
    for (const row of data) {
      const itemId = row.item_id;
      const city = row.city;
      if (!itemId || !city || !cities.includes(city)) continue;
      const price = Number(row.sell_price_min || 0);
      if (!byItem.has(itemId)) byItem.set(itemId, new Map());
      const perCity = byItem.get(itemId);
      const prev = perCity.get(city);
      if (!prev || (price > 0 && price < prev)) {
        perCity.set(city, price > 0 ? price : 0);
      }
    }
  }

  return byItem;
}

function buildItems(itemIds, byItem) {
  const items = [];
  for (const itemId of itemIds) {
    const { tier, enchant } = parseMeta(itemId);
    const cityPrices = {};
    const itemCityMap = byItem.get(itemId) || new Map();

    for (const city of cities) {
      cityPrices[city] = Number(itemCityMap.get(city) || 0);
    }

    items.push({
      itemId,
      tier,
      enchant,
      prices: cityPrices
    });
  }
  return items;
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });
  const rawItemIds = buildItemIds("raw");
  const generatedAt = new Date().toISOString();

  // every region first, then the files: AODP throttling us leaves all of them as they were, a
  // region that failed otherwise keeps its own old file
  const payloads = [];
  let failure = null;
  try {
    await eachRegion(regionsFromArgs(process.argv.slice(2)), async (region) => {
      const rawItems = buildItems(rawItemIds, await fetchCurrentByCity(aodpBase(region), rawItemIds));
      payloads.push({ region, payload: { generatedAt, region, cities, count: rawItems.length, items: rawItems } });
    });
  } catch (error) {
    if (!payloads.length || error instanceof AodpStop) throw error;
    failure = error;
  }
  for (const { region, payload } of payloads) {
    const rawOutPath = path.join(outputDir, `raw-materials-cities-${region}.json`);
    fs.writeFileSync(rawOutPath, JSON.stringify(payload));
    console.log(`Wrote ${rawOutPath}: ${payload.items.length} items x ${cities.length} cities`);
  }
  if (failure) throw failure;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => aodp.report());
