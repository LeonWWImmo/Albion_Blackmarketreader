// What the player planned: islands, chests, timers and settings of one server, kept in this browser
// (and with the account, see core/sync.js). Everything the tool shows is worked out from here.
//
// P, LV, TIMERS and ST hold the islands of the character shown now, by city; the other
// characters wait packed in S.chars[].d (packCh / withCh).
import { CITY_NAMES, GUILD_PLOTS, MAPS, PLOTS, guildMapOf } from "./data.js";

/** Settings and what is open right now. Only SAVED is stored. */
export const S = {};
/** Spots by city: { farm: [16 spots], small: [stations] }; a spot is null or { type, k | id | t, lab, ... }. */
export const P = {};
/** Island level by city, 1 to 6. */
export const LV = {};
/** When a spot was planted, by city and spot ("farm3"). */
export const TIMERS = {};
/** Chests and silver by city and place ("farm3" = the house there, "bank"). */
export const ST = {};

/** Shared by the parts of the page, never stored: the 3D view, whose island is open, whether a page lies over it, a choice only tried out (hover). */
export const ui = { view: null, visit: null, busy: false, covered: false, trial: false, region: "eu", root: null, bar: null, pickRegion: () => {} };

/** The chest view: search text, tab, house, chest, new regear, message, collected stops. */
export const cv = { q: "", tab: "chests", house: null, open: null, draft: null, msg: "", done: {}, from: null };

const FRESH = {
  tab: "island",
  city: "Lymhurst",
  premium: true,
  water: true,
  spec: 300,
  first: true,
  sellMode: "order",
  sel: null,
  board: false,
  merchant: false,
  sea: false,
  cv: false,
  cropFilter: "all",
  feedA: "CHICKEN",
  feedStage: "baby",
  feedN: 9,
  moFilter: "all",
  labMode: "fill",
  costMode: "first",
  costT: 6,
  pCat: "all",
  pQ: "",
  seaCh: "all"
};
const SAVED = "detail px premium water first spec specs daily remind alerts sellMode city heat wx shareName signs chars ch look craft worth moves".split(" ");
/** How the player looks at it: kept in this browser, but no change of the plan. */
const VIEW = ["city", "heat", "wx", "detail", "signs", "worth"];
/** What belongs to a character, not to the account. */
const CH_KEYS = ["premium", "spec", "specs"];

export const saveKey = (region) => `bmr-islands:${region}`;

const fill = (list, n) => Array.from({ length: n }, (_, i) => (list && list[i]) || null);
/** The spots of a city, always as many as its map has. */
export const spots = (city, p) => ({ farm: fill(p?.farm, MAPS[city].plots.farm.length), small: fill(p?.small, MAPS[city].plots.small.length) });

const wipe = (o) => {
  for (const k of Object.keys(o)) delete o[k];
};

/** Puts a saved plan (or none) in place of the current one. */
export function setPlan(d) {
  for (const o of [S, P, LV, TIMERS, ST]) wipe(o);
  Object.assign(S, structuredClone(FRESH), d?.s);
  for (const c of CITY_NAMES) {
    P[c] = spots(c, d?.P?.[c]);
    LV[c] = Math.min(6, Math.max(1, d?.LV?.[c] || 6));
  }
  Object.assign(TIMERS, d?.TIMERS);
  Object.assign(ST, d?.ST);
  if (!MAPS[S.city]) S.city = "Lymhurst";
  chars();
}

/** The plan as it is stored. */
export function plan() {
  return { P, LV, TIMERS, ST, s: Object.fromEntries(SAVED.map((k) => [k, S[k]])) };
}

/** The player's plan as last stored, as text; also while somebody else's island is on screen. */
let stored = "";
/** When it was last changed (0 = there is none). */
let storedAt = 0;
export const planText = () => stored;
export const planAt = () => storedAt;

/** Shows this server's plan as it is in the browser. */
export function loadPlan(region) {
  clearTimeout(pending);
  pending = 0;
  ui.region = region;
  let d = null;
  try {
    d = JSON.parse(localStorage.getItem(saveKey(region)) || "null");
  } catch {
    // unreadable: start fresh
  }
  setPlan(d);
  stored = JSON.stringify(plan());
  storedAt = d?.at || 0;
}
/** Stores a plan with the time of its last change. */
export function storePlan(data, at) {
  stored = JSON.stringify(data);
  storedAt = at;
  try {
    localStorage.setItem(saveKey(ui.region), JSON.stringify({ ...data, at }));
  } catch {
    // storage full or blocked: the plan lives until the page closes
  }
}

const content = (d) => JSON.stringify({ ...d, at: undefined, s: { ...d.s, ...Object.fromEntries(VIEW.map((k) => [k, undefined])) } });
/** Whether two plans hold the same, however they are looked at. */
export const sameContent = (a, b) => content(a) === content(b);

const listeners = new Set();
/** Calls back after every change of the plan that was stored. Returns the way out. */
export function onSave(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let pending = 0;
function write() {
  clearTimeout(pending);
  pending = 0;
  const now = plan();
  if (JSON.stringify(now) === stored) return;
  if (sameContent(now, JSON.parse(stored))) return storePlan(now, storedAt);
  storePlan(now, Math.max(Date.now(), storedAt + 1));
  for (const fn of listeners) fn();
}
/** Stores the plan shortly after the last change (a slider or typing would write on every step). */
export function save() {
  if (ui.visit || ui.trial) return;
  if (!pending) pending = setTimeout(write, 250);
}
/** Stores what is waiting right away (the page closes or shows another server). */
export function flushSave() {
  if (pending) write();
}

// ---- reading an island

export const fx = (p) => (p && p.focus != null ? p.focus : S.water);
export const inGuild = () => !!(ui.visit && ui.visit.d.guild);
/** The map of the island on screen: a guild's has a shape of its own. */
export const mapOf = (city = S.city) => (inGuild() ? guildMapOf(city) : MAPS[city]);
/** Which island the 3D view shows, as a key. */
export const mapKey = () => (inGuild() ? `guild ${S.city}` : S.city);
/** Spots per level of the kind of island on screen. */
export const plotsBy = () => (inGuild() ? GUILD_PLOTS : PLOTS);
export const pos = (city, kind, i) => mapOf(city).plots[kind][i];
export const unlocked = (kind, i) => i < plotsBy()[kind][LV[S.city] - 1];
/** The farm spots an island has open at its level. */
export const openSpots = (city) => plotsBy().farm[LV[city] - 1];
export const is3dOn = () => !!(ui.view && ui.view.on);

export function clearTimer(kind, i) {
  if (TIMERS[S.city]) delete TIMERS[S.city][kind + i];
}

export function storeOf(key, city = S.city) {
  return ((ST[city] ??= {})[key] ??= { chests: [], silver: 0 });
}

/** Numbers of the open farm spots nothing stands on. */
export function freeSpots() {
  return P[S.city].farm.slice(0, openSpots(S.city)).flatMap((p, i) => (p ? [] : [i]));
}

export const owned = () => CITY_NAMES.filter((c) => P[c].farm.some(Boolean));

// ---- characters

export function chars() {
  if (!S.chars || !S.chars.length) {
    S.chars = [{ id: 1, n: "Character 1" }];
    S.ch = 1;
  }
  return S.chars;
}
export const chOf = (id) => chars().find((c) => c.id === id) || chars()[0];

export function packCh() {
  return { P: { ...P }, LV: { ...LV }, TIMERS: { ...TIMERS }, ST: { ...ST }, s: Object.fromEntries(CH_KEYS.map((k) => [k, S[k]])) };
}

function putCh(d) {
  for (const [o, k] of [
    [P, "P"],
    [LV, "LV"],
    [TIMERS, "TIMERS"],
    [ST, "ST"]
  ]) {
    wipe(o);
    Object.assign(o, d[k]);
  }
  Object.assign(S, d.s);
}

export function blankCh() {
  const d = { P: {}, LV: {}, TIMERS: {}, ST: {}, s: { premium: S.premium, spec: 0, specs: null } };
  for (const c of CITY_NAMES) {
    d.P[c] = spots(c);
    d.LV[c] = 6;
  }
  return d;
}

/** Runs fn as if this character's islands were open. */
export function withCh(id, fn) {
  const c = chOf(id);
  if (c.id === S.ch || !c.d) return fn();
  const keep = packCh();
  putCh(c.d);
  try {
    return fn();
  } finally {
    c.d = packCh(); // fn may have changed something (the reader does)
    putCh(keep);
  }
}

/** Opens another character's islands. */
export function setCh(id) {
  if (id === S.ch) return;
  const to = chOf(id);
  if (!to.d) return;
  chOf(S.ch).d = packCh();
  putCh(to.d);
  delete to.d;
  S.ch = to.id;
}
