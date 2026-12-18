import fs from "node:fs/promises";
import path from "node:path";
import { createAodpClient, packIds } from "../api/_lib/aodpClient.js";
import { REGIONS as REGION_LIST } from "../api/_lib/regions.js";
import { eachRegion, regionsFromArgs } from "./region-args.mjs";

// Fetches empty/full crafting-journal ("book") prices per city, per region, from the Albion
// Online Data Project. Output feeds the journal-profit feature in the BM Crafter and Crafting
// Calculator. Asks AODP through the shared client (api/_lib/aodpClient.js), like refresh-crafting-data.mjs.

/** AODP host per server (regions.js): https://<host>.albion-online-data.com */
const REGIONS = Object.fromEntries(REGION_LIST.map((r) => [r.id, r.aodp]));

const CITIES = ["Lymhurst", "Martlock", "Fort Sterling", "Thetford", "Bridgewatch", "Caerleon", "Brecilien"];
const TIERS = [4, 5, 6, 7, 8];
const PROFESSIONS = ["WARRIOR", "HUNTER", "MAGE", "TOOLMAKER"];
const STATES = ["EMPTY", "FULL"];

const MAX_PRICE_AGE_DAYS = 30;
const aodp = createAodpClient();

const rootDir = process.cwd();
const publicDataDir = path.join(rootDir, "public", "data");

function parseApiDate(raw) {
  const date = new Date(String(raw || ""));
  return Number.isNaN(date.getTime()) ? null : date;
}

function buildJournalIds() {
  const ids = [];
  for (const tier of TIERS) {
    for (const prof of PROFESSIONS) {
      for (const state of STATES) ids.push(`T${tier}_JOURNAL_${prof}_${state}`);
    }
  }
  return ids;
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
    if (!current || (isFresh && !current.isFresh)) {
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

function pricesByCity(itemId, priceMap) {
  const prices = {};
  for (const city of CITIES) {
    const price = Number(priceMap.get(`${itemId}::${city}`)?.price || 0);
    if (price > 0) prices[city] = price;
  }
  return prices;
}

function buildPayload(region, priceMap) {
  const journals = {};
  for (const prof of PROFESSIONS) {
    const key = prof.toLowerCase();
    journals[key] = {};
    for (const tier of TIERS) {
      journals[key][tier] = {
        empty: pricesByCity(`T${tier}_JOURNAL_${prof}_EMPTY`, priceMap),
        full: pricesByCity(`T${tier}_JOURNAL_${prof}_FULL`, priceMap)
      };
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    region,
    cities: CITIES,
    tiers: TIERS,
    professions: PROFESSIONS.map((p) => p.toLowerCase()),
    journals
  };
}

async function writeJson(filename, payload) {
  await fs.writeFile(path.join(publicDataDir, filename), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function refreshRegion(region) {
  const host = REGIONS[region];
  const ids = buildJournalIds();
  console.log(`[${region}] fetching ${ids.length} journal prices across ${CITIES.length} cities…`);
  const priceMap = await fetchAllPrices(host, ids, CITIES);
  await writeJson(`journals-${region}.json`, buildPayload(region, priceMap));
  console.log(`[${region}] wrote journals-${region}.json (${priceMap.size} priced entries)`);
}

async function main() {
  await eachRegion(regionsFromArgs(process.argv.slice(2)), refreshRegion);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => aodp.report());
