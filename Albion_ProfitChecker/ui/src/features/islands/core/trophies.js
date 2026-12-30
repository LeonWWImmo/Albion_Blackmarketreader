// Battle trophies: the best kills of the character the player linked. The server reads them from
// Albion's killboard (api/_lib/trophies.js); this side shows them and asks again now and then.
import { api, signedIn } from "./api.js";
import { ui } from "./state.js";

const LOOK_AGAIN_MS = 10 * 60_000;
const AGAIN_MIN_MS = 15_000;
const NONE = { fighter: null, kills: [], days: [], error: "", known: false, linking: "", next: 0 };
/** known: the server answered once; linking: the name whose kills are being fetched; next: when the killboard is asked again; days: all kill fame day by day, [{ d: "2026-12-30", f }]. */
export const trophies = { ...NONE };

/** A trophy's rank by the kill's fame, the highest first. */
export const TIERS = [
  ["legendary", "Legendary", 1_000_000, "#c9a5ff"],
  ["gold", "Gold", 250_000, "#e5b84b"],
  ["silver", "Silver", 75_000, "#c3cad3"],
  ["bronze", "Bronze", 0, "#c98a5a"]
].map(([k, name, from, color]) => ({ k, name, from, color }));
/** What a kill's fame makes it. */
export const tierOf = (kill) => TIERS.find((t) => kill.fame >= t.from);

/** What somebody wears, laid out like Albion's own equipment window: rows of three, null is a gap. */
export const SLOTS = ["Bag", "Head", "Cape", "MainHand", "Armor", "OffHand", "Potion", "Shoes", "Food", null, "Mount", null];
const SLOT_OF = [["Bag", /^T\d_BAG/], ["Cape", /^T\d_CAPE/], ["Head", /_HEAD_/], ["Armor", /_ARMOR_/], ["Shoes", /_SHOES_/], ["OffHand", /_OFF_/], ["MainHand", /_(MAIN|2H)_/], ["Potion", /_POTION_/], ["Food", /_MEAL_/], ["Mount", /_MOUNT|_FARM_/]];
/** One side's set by slot. A kill kept before both sets were has only the loser's things, without their slots, and the winner's weapon. */
export function setOf(kill, side) {
  const { set, w } = kill[side];
  if (set && Object.keys(set).length) return set;
  if (side === "killer") return w ? { MainHand: w } : {};
  return Object.fromEntries(kill.gear.flatMap((id) => { const slot = SLOT_OF.find(([, is]) => is.test(id)); return slot ? [[slot[0], id]] : []; }));
}

/** The ranking's length and how many of it one player may hold, as on the server (api/_lib/trophies.js). */
const TOP_MAX = 50;
const TOP_EACH = 3;
const WEEK_MS = 7 * 86_400_000;
/**
 * The ranking with the player's own kills as they are now: the server's list may be some minutes older than the
 * link or the last kill. `range`: "week" or "all".
 */
export function withOwn(rows, { fighter, kills }, range, now = Date.now()) {
  if (!fighter) return rows;
  const mine = (k) => k.killer.n === fighter.name;
  const isle = rows.find(mine)?.isle;
  const own = kills
    .filter((k) => range === "all" || k.at >= now - WEEK_MS)
    .sort((a, b) => b.fame - a.fame)
    .slice(0, TOP_EACH)
    .map((k) => ({ ...k, ...(isle && { isle }) }));
  return [...rows.filter((k) => !mine(k)), ...own].sort((a, b) => b.fame - a.fame).slice(0, TOP_MAX);
}

const HOUR = 3600e3;
/** A set from a tier and the names in the order of the slots worn. */
const worn = (tier, e, ids) => Object.fromEntries(Object.entries(ids).map(([slot, id]) => [slot, `T${tier}_${id}${e && !/MEAL|POTION|MOUNT/.test(id) ? `@${e}` : ""}`]));
const example = (i, fame, worth, set, name, guild, gear, group) => ({
  eid: -1 - i,
  at: Date.now() - (i + 1) * 31 * HOUR,
  fame,
  worth,
  killer: { n: "You", g: "", ip: 1420 - i * 25, w: set.MainHand, set },
  victim: { n: name, g: guild, ip: 1450 - i * 60 },
  gear,
  group
});
/** Made-up kills to show how it looks before a character is linked. */
export const EXAMPLES = [
  example(0, 1_240_000, 18_600_000, { ...worn(8, 2, { Bag: "BAG", Head: "HEAD_PLATE_SET1", Cape: "CAPE", MainHand: "2H_CLAYMORE", Armor: "ARMOR_PLATE_SET3", Shoes: "SHOES_LEATHER_SET1", Mount: "MOUNT_HORSE" }), Potion: "T6_POTION_HEAL", Food: "T7_MEAL_OMELETTE" }, "Grimbold", "Example Guild", ["T8_MAIN_FIRESTAFF@2", "T8_HEAD_CLOTH_SET2@1", "T8_ARMOR_CLOTH_SET2@2", "T8_SHOES_LEATHER_SET1@1", "T8_CAPE@1", "T8_BAG@1"], 1),
  example(1, 318_000, 6_900_000, worn(7, 1, { Bag: "BAG", Head: "HEAD_LEATHER_SET3", Cape: "CAPE", MainHand: "2H_BOW", Armor: "ARMOR_LEATHER_SET2", Shoes: "SHOES_CLOTH_SET1", Mount: "MOUNT_HORSE" }), "Seraphine", "", ["T7_MAIN_HOLYSTAFF@1", "T7_HEAD_PLATE_SET1", "T7_ARMOR_CLOTH_SET1@1", "T7_SHOES_CLOTH_SET1", "T7_BAG"], 2),
  example(2, 96_000, 1_800_000, worn(6, 1, { Bag: "BAG", Head: "HEAD_PLATE_SET1", Cape: "CAPE", MainHand: "MAIN_SWORD", OffHand: "OFF_SHIELD", Armor: "ARMOR_LEATHER_SET1", Shoes: "SHOES_PLATE_SET1", Mount: "MOUNT_HORSE" }), "Oswin", "Example Guild", ["T6_2H_AXE", "T6_HEAD_LEATHER_SET1", "T6_ARMOR_PLATE_SET1", "T6_SHOES_PLATE_SET1"], 1),
  example(3, 22_000, 340_000, worn(5, 0, { Bag: "BAG", Head: "HEAD_LEATHER_SET1", MainHand: "MAIN_DAGGER", OffHand: "OFF_TORCH", Armor: "ARMOR_LEATHER_SET1", Shoes: "SHOES_LEATHER_SET1", Mount: "MOUNT_HORSE" }), "Tilda", "", ["T5_MAIN_SPEAR", "T5_ARMOR_LEATHER_SET1", "T5_BAG"], 1)
];

let timer = 0;
let turn = 0;
/** Another number for every player and server the page is open for. */
let round = 0;
let misses = 0;
const RETRY_MS = 15_000;
let onNews = () => {};
/** Calls back with the kills that are new since the last look (none when only the list is there). */
export function watchTrophies(news) {
  onNews = news;
}
function take(answer, tell) {
  const had = new Set(trophies.kills.map((k) => k.eid));
  const fresh = tell && trophies.known ? answer.kills.filter((k) => !had.has(k.eid)) : [];
  Object.assign(trophies, { fighter: answer.fighter, kills: answer.kills, days: answer.days ?? [], error: "", known: true, linking: "", next: Date.now() + (answer.next ?? 0) });
  onNews(fresh);
}

/** Loads what is stored, and lets the server ask the killboard when it is time. */
export async function loadTrophies() {
  clearTimeout(timer);
  if (!signedIn()) return onNews([]);
  const mine = ++turn;
  const { region } = ui;
  const still = () => mine === turn && region === ui.region && !!ui.root;
  try {
    const answer = await api.trophies(region);
    if (!still()) return;
    misses = 0;
    take(answer, true);
    if (answer.due) {
      const fresh = await api.trophies(region, true);
      if (!still()) return;
      take(fresh, true);
    }
  } catch (error) {
    if (!still()) return;
    trophies.error = error.message;
    onNews([]);
  }
  if (trophies.fighter) again();
  else if (!trophies.known) again(Math.min(LOOK_AGAIN_MS, RETRY_MS * 2 ** misses++)); // the first look failed
}
/** While the page is in sight: a look every ten minutes, or sooner while the first kills are not there yet. */
function again(ms = Math.min(LOOK_AGAIN_MS, Math.max(AGAIN_MIN_MS, trophies.next - Date.now())) + 5000) {
  timer = setTimeout(() => (document.hidden ? again(ms) : void loadTrophies()), ms);
}

/** Changes the link; false when the page went on to another server or player meanwhile. */
async function change(action, body) {
  const mine = round;
  const answer = await api.fighter(action, { region: ui.region, ...body });
  if (mine !== round || !ui.root) return false;
  turn++;
  clearTimeout(timer);
  take(answer, false);
  return true;
}
/** `who`: what our program on the PC says, or nothing. False when the page went on meanwhile. */
export async function linkFighter(name, who) {
  const mine = round;
  trophies.linking = name;
  onNews([]);
  try {
    const here = await change("link", { name, who });
    if (here) again();
    return here;
  } catch (error) {
    if (mine === round) {
      trophies.linking = "";
      onNews([]);
    }
    throw error;
  }
}
/** Our program sees a character on its own island: is it the linked one? True when it just got confirmed. */
export async function verifyFighter(who) {
  const { fighter } = trophies;
  if (!fighter || fighter.sure) return false;
  const { sure } = await api.fighter("verify", { region: ui.region, who });
  if (sure) fighter.sure = true;
  return sure;
}
export const unlinkFighter = () => change("unlink");

export function resetTrophies() {
  clearTimeout(timer);
  turn++;
  round++;
  misses = 0;
  Object.assign(trophies, NONE, { kills: [] });
}
