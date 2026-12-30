// What our Windows program (reader/ in the repo) tells about the player's
// own island while they play, and how that becomes the plan: level, buildings, plants, animals,
// laborers, harvest times, chests and the character's silver. The game only tells what is near the player, so an island fills
// up while they walk; what was not seen yet stays as it was planned.
import { LAB, LIVE, MAPS, PETS, PSIZE, SEEDS, STATIONS } from "./data.js";
import { OPT, bestOf } from "./calc.js";
import { difference, noteMove } from "./ledger.js";
import { addNames } from "./market.js";
import { LV, P, ST, TIMERS, blankCh, chOf, chars, S, ui, withCh } from "./state.js";

const HOUR = 3600e3;
const JOB_H = 22;
/** Where the maps of the plan have their middle, when no fixed building was seen yet. */
const MIDDLE = [193, 118];
const FARMS = { FARMHOUSE: "farm", HERBGARDEN: "herb", PASTURE: "pasture", KENNEL: "kennel" };
const STATION = { CARPENTERSWORKSHOP: "LUMBER", WEAVINGMILL: "WEAVER" };
/** The game writes this for a bank tab nobody named. */
const TAB_NAME = /^@/;

/** What was read since the player came to the island; `fresh`: some of it is not in the plan yet. */
export const seen = {};
/** Islands the player left before their facts were in the plan (a demo or somebody else's island was on screen). */
let kept = [];
/** Forgets everything read. */
export function forget() {
  clear();
  kept = [];
}
/** Puts the island aside until the plan takes it. */
function putAside() {
  if (seen.fresh && seen.place?.city) kept.push({ ...seen });
  seen.fresh = false;
}
/** The connection is gone: what was read stays until it is in the plan. */
export function hangUp() {
  putAside();
  clear();
}
function clear() {
  Object.assign(seen, { fresh: false, focus: null, money: null, server: null, place: null, houses: [], point: null, things: new Map(), grown: new Map(), jobs: new Map(), tabs: new Map(), chests: new Map(), harvested: new Set(), log: [], changed: false, owner: null });
}
forget();

const note = (text) => (seen.log = [{ at: Date.now(), text }, ...seen.log].slice(0, 6));

/** "ISLAND-PLAYER-FOREST-0001f" -> { city, level }; islands from before the cities had their own look are Lymhurst's. */
export function islandOf(map) {
  const m = /^ISLAND-PLAYER-(?:([A-Z]+)-)?\d+([a-f])/.exec(map ?? "");
  const city = m && Object.keys(MAPS).find((c) => MAPS[c].biome === (m[1] ?? "FOREST"));
  return city ? { city, level: m[2].charCodeAt(0) - 96 } : null;
}

const TAKE = {
  hello(f) {
    const { log } = seen;
    putAside();
    clear();
    seen.log = log;
    seen.server = f.server;
  },
  island(f) {
    const { server, log, changed } = seen;
    putAside();
    clear();
    const isl = f.mine ? islandOf(f.map) : null;
    Object.assign(seen, { server, log, changed, place: isl ? { ...isl, who: String(f.who) } : { other: true, guild: !!f.guild } });
    if (isl) note(`On your ${isl.city} island`);
  },
  changed: () => (seen.changed = true),
  leave() {
    putAside();
    seen.place = null;
  },
  focus: (f) => (seen.focus = { now: f.now, max: f.max }),
  /** What the character has on it, not what lies in its chests. */
  money: (f) => (seen.money = { silver: Math.max(0, +f.silver || 0), gold: Math.max(0, +f.gold || 0), at: Date.now() }),
  houses: (f) => (seen.houses = Array.from({ length: f.at.length >> 1 }, (_, i) => [f.at[2 * i], f.at[2 * i + 1]])),
  point: (f) => (seen.point = [f.x, f.z]),
  obj: (f) => seen.things.set(f.id, { type: String(f.type), x: f.x, z: f.z }),
  gone(f) {
    for (const map of [seen.things, seen.grown, seen.jobs]) map.delete(f.id);
  },
  /** at: when the game last counted, done: how long it had grown by then. */
  grow: (f) => seen.grown.set(f.id, f.at - f.done),
  lab: (f) => seen.jobs.set(f.id, f),
  tabs: (f) => f.tabs.forEach(([id, name]) => seen.tabs.set(id, name)),
  chest(f) {
    const key = `${f.id}|${f.tab}`;
    const tab = seen.tabs.get(f.tab);
    if (!seen.chests.has(key)) note(`${tab && !TAB_NAME.test(tab) ? tab : tab ? "Bank" : "Chest"} opened, ${f.items.length ? `${f.items.length} item${f.items.length > 1 ? "s" : ""}` : "empty"}`);
    seen.chests.set(key, { ...f, at: Date.now() });
  },
  harvest(f) {
    const t = seen.things.get(f.id);
    const i = t ? plotAt(t.x, t.z)?.i : null;
    if (i != null) seen.harvested.add(i);
    const got = f.items.filter(([id]) => !/_SEED$|_BABY$|WORM/.test(id)).map(([id, n]) => `${n} ${SEEDS.find((s) => s.id === id)?.name ?? id}`);
    if (got.length) note(`Harvested ${got.join(", ")}`);
  }
};
/** Takes one line of the reader. */
export function take(fact) {
  if (!fact || !Object.hasOwn(TAKE, fact.e)) return;
  TAKE[fact.e](fact);
  if (fact.e !== "leave") seen.fresh = !!seen.place?.city;
}

// ---- where things stand

/** From the game's coordinates to the plan's, measured on what stands at the same place on every map. */
function middle() {
  const { poi } = MAPS[seen.place.city];
  const from = ([x, z], name) => {
    const p = poi.find((q) => q.n === name);
    return [x - p.x, z - p.z];
  };
  if (seen.point) return from(seen.point, "FASTTRAVEL_POINT_ISLAND");
  const bank = [...seen.things.values()].find((t) => t.type.endsWith("BANK_ISLAND"));
  return bank ? from([bank.x, bank.z], "BANK_ISLAND") : MIDDLE;
}

/** The spot at a place of the game: { kind, i }, or null beside the spots. */
export function plotAt(x, z) {
  const [ox, oz] = middle();
  for (const kind of ["farm", "small"]) {
    const reach = PSIZE[kind] / 2 + 1;
    const i = MAPS[seen.place.city].plots[kind].findIndex(([px, pz]) => Math.abs(x - ox - px) <= reach && Math.abs(z - oz - pz) <= reach);
    if (i >= 0) return { kind, i };
  }
  return null;
}

/** What was seen, spot by spot: "farm3" -> { kind, i, building, inside: [[id, thing]] }. */
function spotsSeen() {
  const out = new Map();
  for (const [id, thing] of seen.things) {
    const at = plotAt(thing.x, thing.z);
    if (!at) continue;
    const key = at.kind + at.i;
    if (!out.has(key)) out.set(key, { ...at, building: null, inside: [] });
    if (/_PLAYERHOUSE|^T1_(FARMHOUSE|HERBGARDEN|PASTURE|KENNEL)$/.test(thing.type) || stationKey(thing.type)) out.get(key).building = thing.type;
    else out.get(key).inside.push([id, thing]);
  }
  return [...out.values()].filter((s) => s.building);
}
function stationKey(type) {
  const name = type.replace(/^T\d_/, "");
  const k = STATION[name] ?? name;
  return STATIONS.some((s) => s.k === k) ? k : null;
}

const most = (list) => {
  const n = new Map();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** The spot of the plan for what stands there; what the player chose about it (focus, use) stays. */
function planSpot({ building, inside }, old) {
  const same = (type) => (old?.type === type ? old : null);
  const t = +building[1];
  if (building.includes("_PLAYERHOUSE")) {
    const lab = most(inside.flatMap(([, x]) => /^T\d_LABOURER_(\w+)$/.exec(x.type)?.[1] ?? []).filter((k) => LAB.some((l) => l.k === k)));
    const was = same("house");
    return { ...was, type: "house", t, lab: lab ?? was?.lab ?? null };
  }
  const type = FARMS[building.slice(3)];
  if (!type) {
    const k = stationKey(building);
    return { type: "station", k, t: STATIONS.find((s) => s.k === k).fixed ? 3 : t };
  }
  const young = most(inside.map(([, x]) => x.type.replace(/_GROWN$/, "_BABY")).filter((x) => /_(SEED|BABY)$/.test(x)));
  if (type === "farm" || type === "herb") {
    const k = SEEDS.find((s) => s.seed === young && s.kind === (type === "farm" ? "crop" : "herb"))?.k;
    const was = same(type);
    return { ...was, type, k: k ?? was?.k ?? bestOf(OPT[type]()).k };
  }
  const live = LIVE.find((a) => a.id === young);
  if (live) return { ...same("pasture"), type: "pasture", k: live.k };
  // horses, oxen and stags grow on a pasture too; the plan keeps every mount as a kennel
  if (PETS.some((a) => a.id === young)) return { ...same("kennel"), type: "kennel", id: young };
  if (old && (old.type === type || (type === "pasture" && PETS.some((a) => a.id === old.id && a.b === "pasture")))) return old;
  const { k } = bestOf(OPT[type]());
  return type === "pasture" ? { type, k, mode: "best" } : { type, id: k };
}

/** When the round on a spot began, by most of its plants (half a field may be replanted). null: nothing grows, undefined: not known. */
function startOf({ i, kind, building, inside }) {
  if (building.includes("_PLAYERHOUSE")) return jobStart(inside);
  const starts = inside.flatMap(([id]) => seen.grown.get(id) ?? []);
  if (starts.length) return starts.sort((a, b) => a - b)[starts.length >> 1];
  return kind === "farm" && seen.harvested.has(i) && !inside.length ? null : undefined;
}
/** A laborer tells several times when one opens them; the one that fits a running 22 hour job is it. */
function jobStart(inside) {
  const now = Date.now();
  const starts = inside.flatMap(([id]) => {
    const job = seen.jobs.get(id);
    if (!job) return [];
    const times = Object.values(job.t);
    const done = times.find((x) => x > now && x <= now + JOB_H * HOUR);
    if (done) return done - JOB_H * HOUR;
    return job.j && job.t[7] ? job.t[7] : [];
  });
  return starts.length ? Math.max(...starts) : undefined;
}

// ---- chests

/** The game's item numbers: [id, name]. */
let items = null;
/** `list` is what /api/islands/items sends. */
export function setItems(list) {
  items = list.split("\n").map((line) => line.split("\t"));
  const names = new Map(items.filter((x) => x[1]));
  items = items.map(([id]) => {
    const plain = id.replace(/@\d$/, "").replace(/_LEVEL\d$/, "");
    return { id: plain, e: +(/@(\d)$/.exec(id)?.[1] ?? 0), name: names.get(plain) || plain };
  });
}
export const needsItems = () => !items && [seen, ...kept].some((s) => s.chests.size > 0);

function contents(list) {
  const out = {};
  const news = {};
  for (const [index, n] of list) {
    const x = items[index - 1];
    if (!x?.id || !(n > 0)) continue;
    const key = `${x.name.replaceAll("|", " ")}|${x.e}`;
    out[key] = (out[key] ?? 0) + n;
    news[x.name] ??= x.id;
  }
  return [out, news];
}

/** A bank tab's name as the player gave it. */
const tabName = (tab) => (TAB_NAME.test(tab) ? "Bank" : tab.trim().slice(0, 24));
/** Every tab of the bank gets its chest, also the ones not opened yet, in the order of the game. */
function putTabs(city) {
  if (!seen.tabs.size) return;
  const { chests } = ((ST[city] ??= {}).bank ??= { chests: [], silver: 0, gold: 0 });
  for (const [g, tab] of seen.tabs) {
    if (chests.some((c) => c.g === g)) continue;
    const n = tabName(tab);
    const own = chests.find((c) => !c.g && c.n === n);
    if (own) own.g = g;
    else chests.push({ n, items: {}, seen: [], g });
  }
}
/** Every chest that stands in a house gets its place, also the ones not opened yet: known by where it stands. */
function putBoxes(city) {
  for (const { type, x, z } of seen.things.values()) {
    if (!type.includes("_CHEST")) continue;
    const at = plotAt(x, z);
    if (at?.kind !== "farm" || P[city].farm[at.i]?.type !== "house") continue;
    const { chests } = ((ST[city] ??= {})[`farm${at.i}`] ??= { chests: [], silver: 0, gold: 0 });
    const g = `${x},${z}`;
    if (chests.some((c) => c.g === g)) continue;
    const empty = chests.find((c) => !c.g && !Object.keys(c.items).length);
    if (empty) empty.g = g;
    else chests.push({ n: freeName(chests), items: {}, seen: [], g });
  }
}
function freeName(chests) {
  let n = chests.length + 1;
  while (chests.some((c) => c.n === `Chest ${n}`)) n++;
  return `Chest ${n}`;
}
/** Puts the chests that were opened into their house (or the bank): the same chest again, a new one otherwise. */
function putChests(city, knownNames) {
  putTabs(city);
  putBoxes(city);
  for (const f of seen.chests.values()) {
    const thing = seen.things.get(f.id);
    if (!thing || !items) continue;
    const bank = thing.type.endsWith("BANK_ISLAND");
    const at = bank ? null : plotAt(thing.x, thing.z);
    const key = at?.kind === "farm" && P[city].farm[at.i]?.type === "house" ? `farm${at.i}` : "bank";
    const store = ((ST[city] ??= {})[key] ??= { chests: [], silver: 0, gold: 0 });
    // a chest in a house is known by its place, a bank tab by its number
    const g = bank ? f.tab : `${thing.x},${thing.z}`;
    const tab = bank ? seen.tabs.get(f.tab) : null;
    const name = tab ? tabName(tab) : null;
    let chest = store.chests.find((c) => c.g === g) ?? store.chests.find((c) => !c.g && (name ? c.n === name : !Object.keys(c.items).length));
    if (!chest) {
      store.chests.push((chest = { n: freeName(store.chests), items: {}, seen: [] }));
    }
    const [list, news] = contents(f.items);
    knownNames(news);
    chest.g = g;
    if (name) chest.n = name;
    // the first look at a chest is no movement: it was full before
    if (chest.at) for (const [k, n] of Object.entries(difference(chest.items, list))) noteMove(k, n, { ch: seen.owner, c: city, h: key, b: chest.n }, f.at);
    chest.items = list;
    chest.at = f.at; // when it was last read
  }
}

// ---- into the plan

/** The character this island belongs to: known by its code, or the first one without a code. Returns its id. */
export function characterFor(who) {
  const list = chars();
  const known = list.find((c) => c.w === who);
  if (known) return known.id;
  let c = list.find((x) => x.id === S.ch && !x.w) ?? list.find((x) => !x.w);
  if (!c) {
    c = { id: Math.max(...list.map((x) => x.id)) + 1, n: `Character ${list.length + 1}`, d: blankCh() };
    list.push(c);
  }
  c.w = who;
  return c.id;
}

const here = (s) => !!s.place?.city && (!s.server || s.server === ui.region);
/** Whether something read on the server shown is not in the plan yet. */
export const waiting = () => kept.some(here) || (seen.fresh && here(seen));
/** The island the player stands on, or the last one that waits for the plan. */
export const lastPlace = () => (here(seen) ? seen.place : (kept.filter(here).at(-1)?.place ?? null));

/** Writes everything read into the plans of its characters, the oldest first. Returns whether anything changed. */
export function apply() {
  const now = { ...seen };
  const todo = kept.filter(here);
  kept = kept.filter((s) => !here(s));
  let changed = false;
  for (const s of todo) {
    Object.assign(seen, s);
    changed = write() || changed;
  }
  Object.assign(seen, now, { fresh: false });
  return write() || changed;
}
function write() {
  if (!seen.place?.city) return false;
  const { city, level, who } = seen.place;
  const owner = chOf(characterFor(who));
  const paid = !!seen.money && seen.money.at !== owner.money?.at;
  if (paid) {
    if (owner.money) noteMove("silver", seen.money.silver - owner.money.silver, { ch: owner.id }, seen.money.at);
    owner.money = seen.money;
  }
  seen.owner = owner.id;
  return withCh(owner.id, () => {
    const state = () => JSON.stringify([P[city], LV[city], TIMERS[city], ST[city]]);
    const before = state();
    LV[city] = level;
    // the test island makes room for the real one
    for (const [kind, list] of Object.entries(P[city]))
      list.forEach((p, i) => {
        if (!p?.demo) return;
        list[i] = null;
        delete TIMERS[city]?.[kind + i];
      });
    for (const s of spotsSeen()) {
      const key = s.kind + s.i;
      const old = P[city][s.kind][s.i];
      const spot = planSpot(s, old);
      if (s.kind === "small" && spot.type !== "station") continue;
      P[city][s.kind][s.i] = spot;
      const start = startOf(s);
      const timers = (TIMERS[city] ??= {});
      if (start) timers[key] = Math.round(start / 60000) * 60000;
      else if (start === null || (old && old.type !== spot.type)) delete timers[key];
    }
    putChests(city, addNames);
    return paid || state() !== before;
  });
}

/** How much of the island was read, and planned spots nothing was seen on: { houses, farms, plants, ... , unseen: [i] }. */
export function progress() {
  const { city, who } = seen.place;
  const spots = spotsSeen();
  const houses = spots.filter((s) => s.building.includes("_PLAYERHOUSE")).length;
  const boxes = [...seen.things].filter(([, t]) => t.type.includes("_CHEST"));
  const read = new Set([...seen.chests.values()].map((f) => f.id));
  const at = new Set(spots.filter((s) => s.kind === "farm").map((s) => s.i));
  const coming = new Set(seen.houses.map(([x, z]) => plotAt(x, z)?.i));
  return withCh(characterFor(who), () => ({
    houses,
    housesAll: Math.max(houses, seen.houses.length),
    farms: spots.filter((s) => FARMS[s.building.slice(3)]).length,
    growing: [...seen.things.values()].filter((t) => /_FARM_/.test(t.type)).length,
    laborers: [...seen.things.values()].filter((t) => /_LABOURER_/.test(t.type)).length,
    opened: seen.chests.size,
    /** The chests standing in the houses, and how many of them were opened. */
    boxes: boxes.length,
    boxesRead: boxes.filter(([id]) => read.has(id)).length,
    unseen: P[city].farm.flatMap((p, i) => (p && !at.has(i) && !coming.has(i) ? [i] : []))
  }));
}

/** Takes planned spots away that do not stand on the real island. */
export function dropUnseen() {
  const { city, who } = seen.place;
  const { unseen } = progress();
  withCh(characterFor(who), () => {
    for (const i of unseen) {
      P[city].farm[i] = null;
      delete TIMERS[city]?.[`farm${i}`];
    }
  });
  return unseen.length;
}
