// Albion's island numbers (seeds, animals, laborers, buildings, upgrade costs), read by the Islands
// tool in the browser and by the islands API (the value of an island in the ranking, the price list).
// Numbers from the game's own data files (ao-bin-dumps).

/** The seven islands: city, colour, short name. */
export const CITIES = [
  ["Lymhurst", "#4ade80", "Lym"],
  ["Bridgewatch", "#fb923c", "BW"],
  ["Martlock", "#60a5fa", "ML"],
  ["Thetford", "#a78bfa", "TF"],
  ["Fort Sterling", "#e2e8f0", "FS"],
  ["Caerleon", "#f87171", "CL"],
  ["Brecilien", "#c084fc", "Brc"],
];

export const CITY_NAMES = CITIES.map((c) => c[0]);

/** Seeds: what they cost at the merchant, how many come back dry and what focus adds, the cities with the bonus. */
export const SEEDS = [
  ["CARROT", "Carrots", 1, "crop", 2000, 0, 2.0, ["Lymhurst", "Brecilien"], "#f97316"],
  ["BEAN", "Beans", 2, "crop", 3000, 0.3333, 1.3333, ["Bridgewatch", "Brecilien"], "#84cc16"],
  ["WHEAT", "Sheaf of Wheat", 3, "crop", 5000, 0.6, 0.8, ["Martlock", "Brecilien"], "#facc15"],
  ["TURNIP", "Turnips", 4, "crop", 7500, 0.7333, 0.5333, ["Fort Sterling", "Brecilien"], "#e9d5ff"],
  ["CABBAGE", "Cabbage", 5, "crop", 10000, 0.8, 0.4, ["Thetford", "Brecilien"], "#86efac"],
  ["POTATO", "Potatoes", 6, "crop", 15000, 0.8667, 0.2667, ["Martlock", "Brecilien"], "#d6b27a"],
  ["CORN", "Bundle of Corn", 7, "crop", 22500, 0.9111, 0.1778, ["Bridgewatch", "Brecilien"], "#fde047"],
  ["PUMPKIN", "Pumpkin", 8, "crop", 30000, 0.9333, 0.1333, ["Lymhurst", "Brecilien"], "#fb923c"],
  ["AGARIC", "Arcane Agaric", 2, "herb", 3000, 0.3333, 1.3333, ["Thetford"], "#a78bfa"],
  ["COMFREY", "Brightleaf Comfrey", 3, "herb", 5000, 0.6, 0.8, ["Caerleon"], "#bef264"],
  ["BURDOCK", "Crenellated Burdock", 4, "herb", 7500, 0.7333, 0.5333, ["Lymhurst"], "#a3e635"],
  ["TEASEL", "Dragon Teasel", 5, "herb", 10000, 0.8, 0.4, ["Bridgewatch", "Caerleon"], "#f472b6"],
  ["FOXGLOVE", "Elusive Foxglove", 6, "herb", 15000, 0.8667, 0.2667, ["Martlock"], "#c084fc"],
  ["MULLEIN", "Firetouched Mullein", 7, "herb", 22500, 0.9111, 0.1778, ["Thetford", "Caerleon"], "#fb7185"],
  ["YARROW", "Ghoul Yarrow", 8, "herb", 30000, 0.9333, 0.1333, ["Fort Sterling"], "#94a3b8"],
].map(([k, name, t, kind, npc, base, bonus, cities, color]) => ({
  k,
  name,
  t,
  kind,
  npc,
  base,
  bonus,
  cities,
  color,
  id: `T${t}_${k}`,
  seed: `T${t}_FARM_${k}_SEED`,
}));

/** Baby id, building, merchant price, grown id, seconds to grow, babies back, more back per nurture, nurtures, nutrition per second, food kind, favourite plant. */
const ANIMAL_ROWS = [
  ["T8_FARM_DRAKE_BABY", "kennel", null, "T8_FARM_DRAKE_GROWN", 2404800, 0, 0.004, 14, 1.17, "mount", null],
  ["T3_FARM_OX_BABY", "pasture", 25000, "T3_FARM_OX_GROWN", 158400, 0.84, 0.2, 1, 330, "plants", null],
  ["T4_FARM_OX_BABY", "pasture", 75000, "T4_FARM_OX_GROWN", 331200, 0.7867, 0.1333, 2, 230, "plants", null],
  ["T5_FARM_OX_BABY", "pasture", 225000, "T5_FARM_OX_GROWN", 504000, 0.7867, 0.0889, 3, 116.67, "plants", null],
  ["T6_FARM_OX_BABY", "pasture", 675000, "T6_FARM_OX_GROWN", 676800, 0.8104, 0.0593, 4, 52.22, "plants", null],
  ["T7_FARM_OX_BABY", "pasture", 2025000, "T7_FARM_OX_GROWN", 849600, 0.842, 0.0395, 5, 21.85, "plants", null],
  ["T8_FARM_OX_BABY", "pasture", 6075000, "T8_FARM_OX_GROWN", 1022400, 0.8736, 0.0263, 6, 8.77, "plants", null],
  ["T3_FARM_HORSE_BABY", "pasture", 25000, "T3_FARM_HORSE_GROWN", 158400, 0.84, 0.2, 1, 330, "plants", null],
  ["T4_FARM_HORSE_BABY", "pasture", 75000, "T4_FARM_HORSE_GROWN", 331200, 0.7867, 0.1333, 2, 230, "plants", null],
  ["T5_FARM_HORSE_BABY", "pasture", 225000, "T5_FARM_HORSE_GROWN", 504000, 0.7867, 0.0889, 3, 116.67, "plants", null],
  ["T6_FARM_HORSE_BABY", "pasture", 675000, "T6_FARM_HORSE_GROWN", 676800, 0.8104, 0.0593, 4, 52.22, "plants", null],
  ["T7_FARM_HORSE_BABY", "pasture", 2025000, "T7_FARM_HORSE_GROWN", 849600, 0.842, 0.0395, 5, 21.85, "plants", null],
  ["T8_FARM_HORSE_BABY", "pasture", 6075000, "T8_FARM_HORSE_GROWN", 1022400, 0.8736, 0.0263, 6, 8.77, "plants", null],
  ["T6_FARM_DIREWOLF_BABY", "kennel", null, "T6_FARM_DIREWOLF_GROWN", 676800, 0, 0.06, 4, 52.22, "meat", null],
  ["T7_FARM_DIREBOAR_BABY", "kennel", null, "T7_FARM_DIREBOAR_GROWN", 849600, 0, 0.04, 5, 21.85, "meat", null],
  ["T8_FARM_DIREBEAR_BABY", "kennel", null, "T8_FARM_DIREBEAR_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T7_FARM_SWAMPDRAGON_BABY", "kennel", null, "T7_FARM_SWAMPDRAGON_GROWN", 849600, 0, 0.04, 5, 21.85, "meat", null],
  ["T8_FARM_MAMMOTH_BABY", "kennel", null, "T8_FARM_MAMMOTH_GROWN", 1022400, 0, 0.025, 6, 8.77, "plants", null],
  ["T5_FARM_COUGAR_BABY", "kennel", null, "T5_FARM_COUGAR_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T8_FARM_DIREWOLF_BABY", "kennel", null, "T8_FARM_DIREWOLF_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T4_FARM_GIANTSTAG_BABY", "pasture", null, "T4_FARM_GIANTSTAG_GROWN", 331200, 0, 0.175, 2, 230, "plants", null],
  ["T6_FARM_GIANTSTAG_BABY", "pasture", null, "T6_FARM_GIANTSTAG_GROWN", 676800, 0, 0.06, 4, 52.22, "plants", null],
  ["T6_FARM_GIANTSTAG_MOOSE_BABY", "pasture", null, "T6_FARM_GIANTSTAG_MOOSE_GROWN", 676800, 0, 0.06, 4, 52.22, "plants", null],
  ["T5_FARM_MOABIRD_FW_BRIDGEWATCH_BABY", "kennel", null, "T5_FARM_MOABIRD_FW_BRIDGEWATCH_GROWN", 504000, 0, 0.1, 3, 116.67, "plants", null],
  ["T5_FARM_DIREBEAR_FW_FORTSTERLING_BABY", "kennel", null, "T5_FARM_DIREBEAR_FW_FORTSTERLING_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T5_FARM_DIREBOAR_FW_LYMHURST_BABY", "kennel", null, "T5_FARM_DIREBOAR_FW_LYMHURST_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T5_FARM_RAM_FW_MARTLOCK_BABY", "kennel", null, "T5_FARM_RAM_FW_MARTLOCK_GROWN", 504000, 0, 0.1, 3, 116.67, "plants", null],
  ["T5_FARM_SWAMPDRAGON_FW_THETFORD_BABY", "kennel", null, "T5_FARM_SWAMPDRAGON_FW_THETFORD_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T5_FARM_GREYWOLF_FW_CAERLEON_BABY", "kennel", null, "T5_FARM_GREYWOLF_FW_CAERLEON_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T5_FARM_OWL_FW_BRECILIEN_BABY", "kennel", null, "T5_FARM_OWL_FW_BRECILIEN_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T5_FARM_SPIDER_HELL_BABY", "kennel", null, "T5_FARM_SPIDER_HELL_GROWN", 504000, 0, 0.1, 3, 116.67, "meat", null],
  ["T8_FARM_MOABIRD_FW_BRIDGEWATCH_BABY", "kennel", null, "T8_FARM_MOABIRD_FW_BRIDGEWATCH_GROWN", 1022400, 0, 0.025, 6, 8.77, "plants", null],
  ["T8_FARM_DIREBEAR_FW_FORTSTERLING_BABY", "kennel", null, "T8_FARM_DIREBEAR_FW_FORTSTERLING_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T8_FARM_DIREBOAR_FW_LYMHURST_BABY", "kennel", null, "T8_FARM_DIREBOAR_FW_LYMHURST_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T8_FARM_RAM_FW_MARTLOCK_BABY", "kennel", null, "T8_FARM_RAM_FW_MARTLOCK_GROWN", 1022400, 0, 0.025, 6, 8.77, "plants", null],
  ["T8_FARM_SWAMPDRAGON_FW_THETFORD_BABY", "kennel", null, "T8_FARM_SWAMPDRAGON_FW_THETFORD_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T8_FARM_GREYWOLF_FW_CAERLEON_BABY", "kennel", null, "T8_FARM_GREYWOLF_FW_CAERLEON_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T8_FARM_OWL_FW_BRECILIEN_BABY", "kennel", null, "T8_FARM_OWL_FW_BRECILIEN_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T8_FARM_SPIDER_HELL_BABY", "kennel", null, "T8_FARM_SPIDER_HELL_GROWN", 1022400, 0, 0.025, 6, 8.77, "meat", null],
  ["T3_FARM_CHICKEN_BABY", "pasture", 5000, "T3_FARM_CHICKEN_GROWN", 158400, 0.6, 0.8, 1, 183.34, "plants", "T3_WHEAT"],
  ["T4_FARM_GOAT_BABY", "pasture", 7500, "T4_FARM_GOAT_GROWN", 158400, 0.7333, 0.5333, 1, 183.34, "plants", "T4_TURNIP"],
  ["T5_FARM_GOOSE_BABY", "pasture", 10000, "T5_FARM_GOOSE_GROWN", 158400, 0.8, 0.4, 1, 183.34, "plants", "T5_CABBAGE"],
  ["T6_FARM_SHEEP_BABY", "pasture", 15000, "T6_FARM_SHEEP_GROWN", 158400, 0.8667, 0.2667, 1, 183.34, "plants", "T6_POTATO"],
  ["T7_FARM_PIG_BABY", "pasture", 22500, "T7_FARM_PIG_GROWN", 158400, 0.9111, 0.1778, 1, 183.34, "plants", "T7_CORN"],
  ["T8_FARM_COW_BABY", "pasture", 30000, "T8_FARM_COW_GROWN", 158400, 0.9333, 0.1333, 1, 183.34, "plants", "T8_PUMPKIN"]
];
export const ANIMALS = ANIMAL_ROWS.map(([id, b, npc, g, gt, off, bo, cy, spn, fc, fav]) => ({ id, t: +id[1], b, npc, g, gt, off, bo, cy, spn, fc, fav }));

/** Saddled mounts: id, grown animal, materials, crafting focus. */
const MOUNT_ROWS = [
  ["T3_MOUNT_HORSE", "T3_FARM_HORSE_GROWN", [["T3_LEATHER", 20]], 613],
  ["T4_MOUNT_HORSE", "T4_FARM_HORSE_GROWN", [["T4_LEATHER", 20]], 1072],
  ["T5_MOUNT_HORSE", "T5_FARM_HORSE_GROWN", [["T5_LEATHER", 20]], 1876],
  ["T6_MOUNT_HORSE", "T6_FARM_HORSE_GROWN", [["T6_LEATHER", 20]], 3283],
  ["T7_MOUNT_HORSE", "T7_FARM_HORSE_GROWN", [["T7_LEATHER", 20]], 5745],
  ["T8_MOUNT_HORSE", "T8_FARM_HORSE_GROWN", [["T8_LEATHER", 20]], 10053],
  ["T5_MOUNT_ARMORED_HORSE", "T5_FARM_HORSE_GROWN", [["T5_CLOTH", 10], ["T5_METALBAR", 20]], 2814],
  ["T6_MOUNT_ARMORED_HORSE", "T6_FARM_HORSE_GROWN", [["T6_CLOTH", 10], ["T6_METALBAR", 20]], 4924],
  ["T7_MOUNT_ARMORED_HORSE", "T7_FARM_HORSE_GROWN", [["T7_CLOTH", 10], ["T7_METALBAR", 20]], 8617],
  ["T8_MOUNT_ARMORED_HORSE", "T8_FARM_HORSE_GROWN", [["T8_CLOTH", 10], ["T8_METALBAR", 20]], 15080],
  ["T3_MOUNT_OX", "T3_FARM_OX_GROWN", [["T3_PLANKS", 30]], 919],
  ["T4_MOUNT_OX", "T4_FARM_OX_GROWN", [["T4_PLANKS", 30]], 1608],
  ["T5_MOUNT_OX", "T5_FARM_OX_GROWN", [["T5_PLANKS", 30]], 2814],
  ["T6_MOUNT_OX", "T6_FARM_OX_GROWN", [["T6_PLANKS", 30]], 4924],
  ["T7_MOUNT_OX", "T7_FARM_OX_GROWN", [["T7_PLANKS", 30]], 8617],
  ["T8_MOUNT_OX", "T8_FARM_OX_GROWN", [["T8_PLANKS", 30]], 15080],
  ["T4_MOUNT_GIANTSTAG", "T4_FARM_GIANTSTAG_GROWN", [["T4_LEATHER", 20]], 1072],
  ["T6_MOUNT_GIANTSTAG_MOOSE", "T6_FARM_GIANTSTAG_MOOSE_GROWN", [["T6_LEATHER", 20]], 3283],
  ["T6_MOUNT_DIREWOLF", "T6_FARM_DIREWOLF_GROWN", [["T6_LEATHER", 20]], 3283],
  ["T7_MOUNT_DIREBOAR", "T7_FARM_DIREBOAR_GROWN", [["T7_LEATHER", 20]], 5745],
  ["T7_MOUNT_SWAMPDRAGON", "T7_FARM_SWAMPDRAGON_GROWN", [["T7_LEATHER", 20]], 5745],
  ["T8_MOUNT_DIREBEAR", "T8_FARM_DIREBEAR_GROWN", [["T8_LEATHER", 20]], 10053],
  ["T8_MOUNT_MAMMOTH_TRANSPORT", "T8_FARM_MAMMOTH_GROWN", [["T8_LEATHER", 20]], 10053],
  ["T5_MOUNT_MOABIRD_FW_BRIDGEWATCH", "T5_FARM_MOABIRD_FW_BRIDGEWATCH_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_STEPPE_TOKEN_1", 5]], 1876],
  ["T5_MOUNT_DIREBEAR_FW_FORTSTERLING", "T5_FARM_DIREBEAR_FW_FORTSTERLING_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_MOUNTAIN_TOKEN_1", 5]], 1876],
  ["T5_MOUNT_DIREBOAR_FW_LYMHURST", "T5_FARM_DIREBOAR_FW_LYMHURST_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_FOREST_TOKEN_1", 5]], 1876],
  ["T5_MOUNT_RAM_FW_MARTLOCK", "T5_FARM_RAM_FW_MARTLOCK_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_HIGHLAND_TOKEN_1", 5]], 1876],
  ["T5_MOUNT_SWAMPDRAGON_FW_THETFORD", "T5_FARM_SWAMPDRAGON_FW_THETFORD_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_SWAMP_TOKEN_1", 5]], 1876],
  ["T5_MOUNT_GREYWOLF_FW_CAERLEON", "T5_FARM_GREYWOLF_FW_CAERLEON_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_CAERLEON_TOKEN_1", 5]], 1876],
  ["T5_MOUNT_OWL_FW_BRECILIEN", "T5_FARM_OWL_FW_BRECILIEN_GROWN", [["T5_LEATHER", 20], ["QUESTITEM_TOKEN_MISTS", 5]], 1876],
  ["T8_MOUNT_MOABIRD_FW_BRIDGEWATCH_ELITE", "T8_FARM_MOABIRD_FW_BRIDGEWATCH_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_STEPPE_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_DIREBEAR_FW_FORTSTERLING_ELITE", "T8_FARM_DIREBEAR_FW_FORTSTERLING_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_MOUNTAIN_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_DIREBOAR_FW_LYMHURST_ELITE", "T8_FARM_DIREBOAR_FW_LYMHURST_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_FOREST_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_RAM_FW_MARTLOCK_ELITE", "T8_FARM_RAM_FW_MARTLOCK_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_HIGHLAND_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_SWAMPDRAGON_FW_THETFORD_ELITE", "T8_FARM_SWAMPDRAGON_FW_THETFORD_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_SWAMP_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_GREYWOLF_FW_CAERLEON_ELITE", "T8_FARM_GREYWOLF_FW_CAERLEON_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_CAERLEON_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_OWL_FW_BRECILIEN_ELITE", "T8_FARM_OWL_FW_BRECILIEN_GROWN", [["T8_LEATHER", 20], ["QUESTITEM_TOKEN_MISTS", 20]], 10053],
  ["T5_MOUNT_SPIDER_HELL", "T5_FARM_SPIDER_HELL_GROWN", [["T5_LEATHER", 20], ["T1_FACTION_CAERLEON_TOKEN_1", 5]], 1876],
  ["T8_MOUNT_SPIDER_HELL", "T8_FARM_SPIDER_HELL_GROWN", [["T8_LEATHER", 20], ["T1_FACTION_CAERLEON_TOKEN_1", 20]], 10053],
  ["T8_MOUNT_DRAKE_FIRE", "T8_FARM_DRAKE_GROWN", [["T8_LEATHER", 20]], 10053],
  ["T5_MOUNT_COUGAR_KEEPER@1", "T5_FARM_COUGAR_GROWN", [["T5_LEATHER", 20]], 1876]
];
export const MOUNTS = MOUNT_ROWS.map(([id, a, mats, f]) => ({ id, a, mats, f }));

/** Laborers: journal, name, kind, what they bring back. */
export const LAB = [
  ["WOOD", "Lumberjack", "gather", "WOOD"],
  ["STONE", "Stonecutter", "gather", "ROCK"],
  ["ORE", "Prospector", "gather", "ORE"],
  ["FIBER", "Cropper", "gather", "FIBER"],
  ["HIDE", "Gamekeeper", "gather", "HIDE"],
  ["WARRIOR", "Blacksmith", "craft", { METALBAR: 0.7, PLANKS: 0.2, CLOTH: 0.1 }],
  ["HUNTER", "Fletcher", "craft", { LEATHER: 0.45, PLANKS: 0.27, METALBAR: 0.27 }],
  ["MAGE", "Imbuer", "craft", { CLOTH: 0.5, PLANKS: 0.4, METALBAR: 0.1 }],
  ["TOOLMAKER", "Tinker", "craft", { PLANKS: 0.44, METALBAR: 0.22, CLOTH: 0.22, LEATHER: 0.11 }],
  ["MERCENARY", "Mercenary", "merc"],
  ["FISHING", "Fisherman", "fish"],
].map(([k, name, kind, res]) => ({ k, name, kind, res }));

/** Silver per island level: the first island, every further one, a guild island. */
export const ISLAND_FIRST = [20000, 500000, 1125000, 1312500, 1500000, 2000000],
  ISLAND_STD = [1000000, 2500000, 4000000, 5000000, 6000000, 8000000],
  ISLAND_GUILD = [5000000, 3750000, 4000000, 5000000, 6000000, 8000000];

/** Spots per island level. */
export const PLOTS = { farm: [1, 3, 6, 9, 12, 16], small: [0, 2, 2, 2, 2, 2] };

/** Laborers per house tier (T2 to T8). */
export const HOUSE_LAB = [1, 2, 2, 3, 3, 3, 3];

/** Materials of the farm buildings. */
export const BUILD = {
  farm: [
    ["T1_WOOD", 15],
    ["T1_ROCK", 15],
  ],
  herb: [
    ["T1_WOOD", 25],
    ["T1_ROCK", 25],
    ["T2_PLANKS", 25],
    ["T2_STONEBLOCK", 25],
  ],
  pasture: [
    ["T1_WOOD", 30],
    ["T1_ROCK", 30],
    ["T3_PLANKS", 30],
    ["T3_STONEBLOCK", 30],
  ],
  kennel: [
    ["T6_WOOD", 50],
    ["T6_ROCK", 50],
    ["T6_METALBAR", 10],
  ],
};

export const houseMats = (t) => [
  ["T1_WOOD", 30 * 2 ** (t - 2)],
  ["T1_ROCK", 3 * 2 ** (t - 2)],
  [`T${t}_STONEBLOCK`, 180],
];

/** Crafting stations of the small spots. */
export const STATIONS = [
    { k: "MILL", n: "Mill", img: "T4_BREAD", list: ["T3_FLOUR", "T4_BREAD"], what: "Wheat into flour and bread", fixed: 1 },
    {
      k: "BUTCHER",
      n: "Butcher",
      list: ["T3_MEAT", "T4_MEAT", "T5_MEAT", "T6_MEAT", "T7_MEAT", "T8_MEAT"],
      what: "Grown animals into meat",
      half: 1,
      min: 3,
    },
    {
      k: "COOK",
      n: "Cook",
      list: [
        "T1_MEAL_SOUP",
        "T2_MEAL_SALAD",
        "T3_MEAL_OMELETTE",
        "T3_MEAL_PIE",
        "T4_MEAL_STEW",
        "T4_MEAL_SANDWICH",
        "T5_MEAL_OMELETTE",
        "T5_MEAL_PIE",
        "T6_MEAL_STEW",
        "T6_MEAL_SANDWICH",
        "T7_MEAL_OMELETTE",
        "T7_MEAL_PIE",
        "T8_MEAL_STEW",
        "T8_MEAL_SANDWICH",
      ],
      what: "Food: soups, omelettes, stews",
      min: 2,
    },
    {
      k: "ALCHEMIST",
      n: "Alchemist",
      list: [
        "T2_POTION_HEAL",
        "T2_POTION_ENERGY",
        "T3_POTION_STONESKIN",
        "T4_POTION_HEAL",
        "T4_POTION_ENERGY",
        "T5_POTION_STONESKIN",
        "T5_POTION_ACID",
        "T6_POTION_HEAL",
        "T6_POTION_ENERGY",
        "T6_POTION_BERSERK",
        "T7_POTION_STONESKIN",
        "T7_POTION_ACID",
        "T8_POTION_BERSERK",
        "T8_POTION_CLEANSE",
      ],
      what: "Potions",
      min: 2,
    },
    {
      k: "STABLE",
      n: "Saddler",
      list: [
        "T3_MOUNT_HORSE",
        "T3_MOUNT_OX",
        "T4_MOUNT_HORSE",
        "T4_MOUNT_OX",
        "T5_MOUNT_HORSE",
        "T5_MOUNT_ARMORED_HORSE",
        "T5_MOUNT_OX",
        "T6_MOUNT_HORSE",
        "T6_MOUNT_ARMORED_HORSE",
        "T6_MOUNT_OX",
        "T7_MOUNT_HORSE",
        "T7_MOUNT_ARMORED_HORSE",
        "T7_MOUNT_OX",
        "T8_MOUNT_HORSE",
        "T8_MOUNT_ARMORED_HORSE",
        "T8_MOUNT_OX",
      ],
      what: "Mounts from grown animals",
      min: 3,
    },
    { k: "SMELTER", n: "Smelter", list: [2, 3, 4, 5, 6, 7, 8].map((t) => `T${t}_METALBAR`), what: "Ore into metal bars", half: 1, min: 2 },
    { k: "LUMBER", n: "Lumbermill", list: [2, 3, 4, 5, 6, 7, 8].map((t) => `T${t}_PLANKS`), what: "Logs into planks", half: 1, min: 2 },
    { k: "TANNERY", n: "Tannery", list: [2, 3, 4, 5, 6, 7, 8].map((t) => `T${t}_LEATHER`), what: "Hides into leather", half: 1, min: 2 },
    { k: "WEAVER", n: "Weaver", list: [2, 3, 4, 5, 6, 7, 8].map((t) => `T${t}_CLOTH`), what: "Fiber into cloth", half: 1, min: 2 },
  ];

export function stationMats(p) {
  const d = STATIONS.find((x) => x.k === p.k),
    t = p.t || 6;
  if (d.fixed)
    return [
      ["T1_WOOD", 50],
      ["T1_ROCK", 5],
      ["T3_STONEBLOCK", 150],
    ];
  return d.half
    ? [
        ["T1_WOOD", 25 * 2 ** (t - 2)],
        ["T1_ROCK", Math.ceil(5 * 2 ** (t - 3))],
        [`T${t}_STONEBLOCK`, 150],
      ]
    : [
        ["T1_WOOD", 25 * 2 ** (t - 1)],
        ["T1_ROCK", 5 * 2 ** (t - 2)],
        [`T${t}_STONEBLOCK`, 300],
      ];
}

/** Eggs and milk. */
const PRODUCTS = ["T3_EGG", "T4_MILK", "T5_EGG", "T6_MILK", "T8_MILK"];
const MATERIALS = ["WOOD", "ROCK", "ORE", "FIBER", "HIDE", "PLANKS", "STONEBLOCK", "METALBAR", "CLOTH", "LEATHER"];
const ENCHANTED = new Set(["WOOD", "ORE", "FIBER", "HIDE", "PLANKS", "METALBAR", "CLOTH", "LEATHER"]);
/** An item id with its enchantment as the market writes it: T4_BAG@1, but T4_WOOD_LEVEL1@1. */
export const marketId = (id, enchant = 0) => (!enchant || id.includes("@") ? id : ENCHANTED.has(id.slice(3)) ? `${id}_LEVEL${enchant}@${enchant}` : `${id}@${enchant}`);

/** Every item the tool needs a price of (about 530). */
export function islandPriceIds() {
  const ids = new Set(["T1_WORM", ...PRODUCTS]);
  for (const s of SEEDS) ids.add(s.seed).add(s.id);
  for (const a of ANIMALS) {
    ids.add(a.id).add(a.g);
  }
  for (const m of MOUNTS) {
    ids.add(m.id);
    for (const [id] of m.mats) ids.add(id);
  }
  for (const m of MATERIALS)
    for (let t = m === "WOOD" || m === "ROCK" ? 1 : 2; t <= 8; t++) {
      ids.add(`T${t}_${m}`);
      if (t >= 4 && ENCHANTED.has(m)) for (let e = 1; e <= 3; e++) ids.add(marketId(`T${t}_${m}`, e));
    }
  for (let t = 2; t <= 8; t++) {
    ids.add(`T${t}_FURNITUREITEM_BED`).add(`T${t}_FURNITUREITEM_TABLE`);
    if (t > 2) ids.add(`T${t}_MEAT`);
    for (const l of LAB) if (l.kind !== "fish") ids.add(`T${t}_JOURNAL_${l.k}_EMPTY`).add(`T${t}_JOURNAL_${l.k}_FULL`);
  }
  return [...ids].sort();
}

/** What an item costs at a merchant in game, or null. */
const NPC = new Map([...SEEDS.map((s) => [s.seed, s.npc]), ...ANIMALS.filter((a) => a.npc).map((a) => [a.id, a.npc])]);
export function npcPrice(id) {
  const known = NPC.get(id);
  if (known) return known;
  const journal = /^T(\d)_JOURNAL_[A-Z]+_EMPTY$/.exec(id);
  return journal ? 500 * 2 ** (journal[1] - 2) : null;
}

/** Bed and table of a tier: bought, or their materials when nobody sells one. */
export function furniture(t, buy) {
  const mats = (planks, cloth) => planks * (buy(`T${t}_PLANKS`) ?? 0) + cloth * (buy(`T${t}_CLOTH`) ?? 0);
  return { bed: buy(`T${t}_FURNITUREITEM_BED`) ?? mats(10, 20), table: buy(`T${t}_FURNITUREITEM_TABLE`) ?? mats(30, 30) };
}

/** Animals a building holds: four in a kennel, nine on a pasture. */
export const placesFor = (animal) => (animal.b === "kennel" ? 4 : 9);

/** Silver to put this on a spot: the building with its seeds, babies or laborers and their first journals. `buy(id)` is a price or null. */
export function spotCost(p, buy) {
  const cost = (list) => list.reduce((sum, [id, n]) => sum + (buy(id) ?? 0) * n, 0);
  if (!p) return 0;
  if (p.type === "station") return STATIONS.some((s) => s.k === p.k) ? cost(stationMats(p)) : 0;
  if (p.type === "house") {
    const house = cost(houseMats(p.t));
    if (!p.lab) return house;
    const n = HOUSE_LAB[p.t - 2];
    const f = furniture(p.t, buy);
    return house + n * f.bed + Math.ceil(n / (p.t <= 4 ? 4 : 6)) * f.table + n * 1000 + n * (buy(`T${Math.max(2, p.t - 1)}_JOURNAL_${p.lab}_EMPTY`) ?? 0);
  }
  // horses, oxen and stags are planned as mounts too, but stand on a pasture with nine places
  const mount = p.type === "kennel" ? ANIMALS.find((a) => a.id === p.id) : null;
  if (mount) return cost([...BUILD[mount.b], [p.id, placesFor(mount)]]);
  if (!BUILD[p.type]) return 0;
  const young = [(p.type === "pasture" ? ANIMALS.find((a) => a.id.endsWith(`_FARM_${p.k}_BABY`))?.id : SEEDS.find((s) => s.k === p.k)?.seed) ?? "", 9];
  return cost([...BUILD[p.type], young]);
}

/** Silver spent on one island: its level and everything that stands on it. */
export function islandCost({ farm = [], small = [] }, level, buy, levels = ISLAND_STD) {
  const open = (kind) => (kind === "farm" ? farm : small).slice(0, PLOTS[kind][level - 1]);
  const spots = [...open("farm"), ...open("small")].reduce((sum, p) => sum + spotCost(p, buy), 0);
  return levels.slice(0, level).reduce((a, b) => a + b, 0) + spots;
}
