// The game data as the browser needs it: the shared numbers (api/_lib/islandData.js) plus names,
// the island maps and what only the pages show.
import { ANIMALS, CITIES, CITY_NAMES, STATIONS } from "../../../../api/_lib/islandData.js";
import GUILD_INDEX from "../maps/guild-index.json";
import MAP_INDEX from "../maps/index.json";
import NAMES from "./names.json";

export {
  BUILD,
  CITIES,
  CITY_NAMES,
  HOUSE_LAB,
  ISLAND_FIRST,
  ISLAND_GUILD,
  ISLAND_STD,
  LAB,
  MOUNTS,
  PLOTS,
  SEEDS,
  STATIONS,
  furniture,
  houseMats,
  islandCost,
  marketId,
  npcPrice,
  placesFor,
  spotCost,
  stationMats
} from "../../../../api/_lib/islandData.js";

/** Item names by id: the items the tool knows, more once a chest needs them (core/items.js). */
export const names = { ...NAMES };

/** What an animal gives besides itself: product, its name, the city with the bonus. */
const PRODUCTS = {
  CHICKEN: ["Chicken", "T3_EGG", "Hen Eggs", "Fort Sterling"],
  GOAT: ["Goat", "T4_MILK", "Goat's Milk", "Bridgewatch"],
  GOOSE: ["Goose", "T5_EGG", "Goose Eggs", "Lymhurst"],
  SHEEP: ["Sheep", "T6_MILK", "Sheep's Milk", "Fort Sterling"],
  PIG: ["Pig", null, null, null],
  COW: ["Cow", "T8_MILK", "Cow's Milk", "Martlock"]
};
const kindOf = (a) => a.id.split("_")[2];

/** Animals of the pasture that give meat, eggs or milk. */
export const LIVE = ANIMALS.filter((a) => PRODUCTS[kindOf(a)])
  .map((a) => {
    const [short, prod, prodName, prodCity] = PRODUCTS[kindOf(a)];
    return { ...a, k: kindOf(a), short, prod, prodName, prodCity, meat: `T${a.t}_MEAT`, meatCity: prodCity ?? "Thetford" };
  })
  .sort((a, b) => a.t - b.t);

/** Animals raised for riding. */
export const PETS = ANIMALS.filter((a) => !PRODUCTS[kindOf(a)]).map((a) => ({ ...a, group: a.npc ? "npc" : /_FW_|SPIDER/.test(a.id) ? "faction" : "rare" }));

/** Items per full journal by tier (gatherers, crafters) and silver per mercenary journal. */
export const GATHER_BASE = { 2: 38, 3: 60, 4: 48, 5: 32, 6: 32, 7: 38.4, 8: 38.4 };
export const CRAFT_BASE = { 2: 38, 3: 24, 4: 16, 5: 8, 6: 5.3333, 7: 4.4, 8: 4.2 };
export const MERC = { 2: 371, 3: 660, 4: 1123, 5: 1746, 6: 2690, 7: 4202, 8: 6584 };

/** Edge length of a spot in map units. */
export const PSIZE = { farm: 18, small: 8 };
export const TYPE_NAME = { farm: "Farm", herb: "Herb garden", pasture: "Pasture", kennel: "Kennel" };
export const EMPTY_HOUSE = "T5_FURNITUREITEM_CHEST";
export const CHEST_IMG = "T5_FURNITUREITEM_CHEST";

export const CITY_COLOR = Object.fromEntries(CITIES.map(([name, color]) => [name, color]));

/** The first level whose island has this spot. */
export const unlockLevel = (kind, i, plots) => plots[kind].findIndex((c) => c > i) + 1;

/** Where the islands lie on the sea map, around Caerleon as in the game. */
export const SEA_AT = {
  Thetford: [-128, -62],
  "Fort Sterling": [0, -92],
  Lymhurst: [132, -58],
  Caerleon: [6, 4],
  Martlock: [-122, 48],
  Bridgewatch: [14, 100],
  Brecilien: [140, 58]
};

// ---- maps: where the spots are is part of the bundle, the terrain comes when an island is drawn

/** Per city: biome, plots, points of interest; loadMap adds the terrain. */
export const MAPS = structuredClone(MAP_INDEX);

const terrain = import.meta.glob("../maps/!(index|guild-index).json", { query: "?url", import: "default", eager: true });
const loading = new Map();
/** The terrain of a city's island (about 20 KB, kept by the browser for a year), merged into MAPS. */
export function loadMap(city) {
  if (MAPS[city].raster) return Promise.resolve(MAPS[city]);
  if (!loading.has(city)) {
    const url = terrain[`../maps/${city.toLowerCase().replace(" ", "-")}.json`];
    loading.set(
      city,
      fetch(url)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`map ${res.status}`))))
        .then((map) => Object.assign(MAPS[city], map))
        .finally(() => loading.delete(city))
    );
  }
  return loading.get(city);
}

// ---- the guild's island: the same shape in six cities, none in Brecilien (scripts/guild-map.mjs)

export const GUILD_CITIES = CITY_NAMES.filter((c) => c !== "Brecilien");
/** Spots a guild island has open at each of its levels: { farm, small }. */
export const GUILD_PLOTS = GUILD_INDEX.opens;
const { opens: _, ...GUILD_PLACES } = GUILD_INDEX;
const guildMaps = new Map();
/** Like MAPS[city], of the guild's island there. */
export function guildMapOf(city) {
  const { biome } = MAPS[city].biome === "MISTS" ? MAPS.Lymhurst : MAPS[city];
  if (!guildMaps.has(biome)) guildMaps.set(biome, { ...GUILD_PLACES, biome, guild: true });
  return guildMaps.get(biome);
}
let guildTerrain = null;
export async function loadGuildMap(city) {
  guildTerrain ??= fetch(terrain["../maps/guild.json"]).then((res) => (res.ok ? res.json() : Promise.reject(new Error(`map ${res.status}`))));
  guildTerrain.catch(() => (guildTerrain = null));
  const { plants, ...map } = await guildTerrain;
  const m = guildMapOf(city);
  return Object.assign(m, map, plants[m.biome]);
}

// ---- crafting stations

const STATION_BY_KEY = new Map(STATIONS.map((s) => [s.k, s]));
export const stationOf = (k) => STATION_BY_KEY.get(k);

/** What a station of this tier makes, best first. */
export function stationMake(p) {
  const d = stationOf(p.k);
  const t = d.fixed ? 8 : p.t || 6;
  return d.list
    .filter((id) => +id[1] <= t)
    .reverse()
    .slice(0, 8);
}

export function stationImg(p) {
  const d = stationOf(p.k);
  return d.img || stationMake({ k: p.k, t: Math.max(p.t || 6, d.min || 2) })[0];
}
