// A player's avatar and ring. Albion's killboard says which ones somebody wears ("AVATAR_WOLF_01", "RING1") but
// Albion gives out no pictures of them, so each one is shown by an item of the game that comes closest: the hood
// or helmet of that kind, a wolf, a pickaxe. Names from the game's own list (avatars.xml in ao-bin-dumps).

const HEAD = (t, kind) => `T${t}_HEAD_${kind}`;
/** The faces everybody can pick from the start. */
const PLAIN = ["LEATHER_SET2", "PLATE_SET2", "CLOTH_SET2", "LEATHER_SET1", "PLATE_SET1", "CLOTH_SET3", "PLATE_SET3", "LEATHER_SET3", "CLOTH_SET1", "LEATHER_SET2", "PLATE_SET2"].map((k, i) => HEAD(i < 9 ? 4 : 5, k));

const ONE = {
  AVATAR_MERCENARY_01: HEAD(6, "LEATHER_SET1"),
  AVATAR_BEAR_01: "T8_MOUNT_DIREBEAR",
  AVATAR_WOLF_01: "T6_MOUNT_DIREWOLF",
  AVATAR_HARVESTER_01: HEAD(6, "GATHERER_FIBER"),
  AVATAR_MORGANA_01: HEAD(8, "CLOTH_MORGANA"),
  AVATAR_MIST: HEAD(8, "LEATHER_FEY"),
  AVATAR_SMUGGLER: "T8_CAPEITEM_SMUGGLER",
  AVATAR_HELLDUNGEON1: HEAD(8, "PLATE_HELL"),
  AVATAR_FACTION_WARFARE_SOLDIER: "T8_CAPEITEM_FW_CAERLEON",
  AVATAR_DRAGON_FACTION: "T7_MOUNT_SWAMPDRAGON",
  AVATAR_AJ_PVE_01: HEAD(8, "PLATE_KEEPER"),
  AVATAR_AJ_GATHERING_01: HEAD(8, "GATHERER_ORE"),
  AVATAR_AJ_ECONOMY_01: "T8_BAG",
  AVATAR_AJ_EXPLORATION_01: HEAD(8, "GATHERER_HIDE"),
  AVATAR_AJ_PVP_01: "T8_2H_DUALSWORD",
  AVATAR_AJ_GUILD_01: HEAD(8, "PLATE_SET2"),
  AVATAR_AJ_FARMER_01: "T8_PUMPKIN",
  AVATAR_AJ_CREATURES_01: HEAD(6, "PLATE_KEEPER"),
  AVATAR_AJ_CHARACTER_PROGRESSION_01: "T4_SKILLBOOK_STANDARD",
  AVATAR_ADC_TOKENLOCKED_01: HEAD(6, "LEATHER_SET2"),
  AVATAR_TELLAFRIEND_01: "T5_CAPE",
  VANITY_BARBARIAN_01: HEAD(5, "PLATE_KEEPER"),
  GVGSEASON_AVALON_INVASION: HEAD(8, "PLATE_AVALON")
};
/** What the avatars of a guild season show; before the 19th they had no theme of their own. */
const SEASON = {
  19: "2H_DUALSWORD",
  20: "HEAD_PLATE_SET3",
  21: "HEAD_CLOTH_HELL",
  22: "2H_BOW",
  23: "HEAD_PLATE_SET1",
  24: "HEAD_PLATE_UNDEAD",
  25: "HEAD_CLOTH_SET2",
  26: "MAIN_RAPIER_MORGANA",
  27: "HEAD_GATHERER_ORE",
  28: "HEAD_GATHERER_FISH",
  29: "HEAD_LEATHER_SET2",
  30: "HEAD_GATHERER_FIBER",
  31: "HEAD_GATHERER_WOOD",
  32: "HEAD_PLATE_SET2",
  33: "HEAD_LEATHER_MORGANA",
  34: "HEAD_PLATE_HELL",
  35: "HEAD_CLOTH_FEY",
  36: "HEAD_LEATHER_FEY"
};
const OLD_SEASON = ["HEAD_PLATE_AVALON", "HEAD_CLOTH_AVALON", "HEAD_LEATHER_AVALON", "HEAD_PLATE_SET3"];
/** The tier whose picture has the colour of the metal: red, white, yellow, blue. */
const METAL_TIER = { BRONZE: 5, SILVER: 8, GOLD: 7, CRYSTAL: 4 };
const FOUNDER = { SILVER: HEAD(8, "CLOTH_AVALON"), GOLD: HEAD(7, "PLATE_AVALON"), CRYSTAL: HEAD(4, "PLATE_AVALON") };

/** The same letters always give the same number. */
const sumOf = (text) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);

/** The item that stands for an avatar; without a known one, one of the plain faces, always the same for a name. */
export function avatarItem(avatar, name = "") {
  if (Object.hasOwn(ONE, avatar ?? "")) return ONE[avatar];
  const [, no] = /^AVATAR_(\d\d)$/.exec(avatar ?? "") ?? [];
  if (no) return PLAIN[(+no - 1) % PLAIN.length];
  const [, season, metal] = /^GVGSEASON_(\d\d|ENERGY_RUSH)(?:_([A-Z]+))?$/.exec(avatar ?? "") ?? [];
  if (season) return `T${METAL_TIER[metal] ?? 6}_${SEASON[+season] ?? OLD_SEASON[(+season || 0) % OLD_SEASON.length]}`;
  const [, year] = /^AVATAR_ANNIVERSARY_(\d{4})$/.exec(avatar ?? "") ?? [];
  if (year) return `T7_HEAD_${["CLOTH_SET3", "PLATE_SET2", "LEATHER_SET3", "CLOTH_SET2", "PLATE_SET3"][+year % 5]}`;
  const [, rank] = /^AVATAR_FAMERANK_(\d\d)$/.exec(avatar ?? "") ?? [];
  if (rank) return HEAD(4 + Math.min(4, +rank), "PLATE_SET3");
  const [, founder] = /FOUNDER_\w*?(SILVER|GOLD|CRYSTAL)/.exec(avatar ?? "") ?? [];
  if (founder) return FOUNDER[founder];
  if (/FOUNDER|STARTER/.test(avatar ?? "")) return FOUNDER[/LEGENDARY/.test(avatar) ? "GOLD" : "SILVER"];
  return PLAIN[sumOf(name) % PLAIN.length];
}

/** The look of a ring: one of the metals or colours the page draws (`.av9` in islands.css). */
export function ringLook(ring) {
  const r = ring ?? "";
  if (!r) return "none";
  const [, metal] = /_(IRON|BRONZE|SILVER|GOLD|CRYSTAL)\d?(?:_|$)/.exec(r) ?? [];
  if (metal) return metal.toLowerCase();
  if (/_1ST$|LEGENDARY|CRUCIBLE/.test(r)) return "first";
  if (/_2ND$|ELITE|AVALON/.test(r)) return "silver";
  if (/_3RD$/.test(r)) return "bronze";
  if (/FIRE|HELL|DRAGON|JUN2019|APR2019/.test(r)) return "fire";
  if (/NATURE|FARM|GATHERING|KEEPER|MAR2019|CREATURES|EXPLORATION/.test(r)) return "green";
  if (/MIST|ARCANE|NECROMANCER|MORGANA|MAY2019|NOV2018|SMUGGLER/.test(r)) return "violet";
  if (/FISHING|JAN2019|DEC2018|PROGRESSION|GUILD/.test(r)) return "blue";
  if (/PVP|SOLDIER|AXES|SWORDS|BARBARIAN|PVE/.test(r)) return "red";
  if (/ANNIVERSARY|ECONOMY|ORIGINAL|CREATOR/.test(r)) return "gold";
  return "iron";
}
