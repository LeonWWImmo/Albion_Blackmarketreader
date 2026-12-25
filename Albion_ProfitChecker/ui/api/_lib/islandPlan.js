// What the server makes of the plans players send to /api/islands: the part others may see, what the
// islands cost to build, and the guild's shared plan cut down to what the tool writes. Pure functions.
import { createHmac } from "node:crypto";
import { ANIMALS, CITY_NAMES, ISLAND_FIRST, ISLAND_STD, LAB, PLOTS, SEEDS, STATIONS, islandCost, npcPrice } from "./islandData.js";

const FARM_SPOTS = PLOTS.farm.at(-1);
const SMALL_SPOTS = PLOTS.small.at(-1);
const CHARACTERS_MAX = 20;
const HALL_MAX = 24;

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const list = (x) => (Array.isArray(x) ? x : []);
const text = (x, max) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const whole = (x, min, max) => (Number.isFinite(+x) ? Math.min(max, Math.max(min, Math.round(+x))) : min);
/** A key no object has by itself ("__proto__", "constructor"). */
const safeKey = (k) => !(k in {});

const SEED_KEYS = new Set(SEEDS.map((s) => s.k));
const PASTURE = new Set(ANIMALS.map((a) => /_FARM_([A-Z]+)_BABY$/.exec(a.id)?.[1]).filter(Boolean));
const ANIMAL_IDS = new Set(ANIMALS.map((a) => a.id));
const LAB_KEYS = new Set(LAB.map((l) => l.k));
const MODES = new Set(["butcher", "prod", "sell"]);

/** One planned spot with only the fields the tool knows, or null. */
export function cleanSpot(kind, p) {
  if (!isObject(p)) return null;
  if (p.type === "station") return STATIONS.some((s) => s.k === p.k) ? { type: "station", k: p.k, t: whole(p.t, 2, 8) } : null;
  if (kind === "small") return null;
  if (p.type === "house") return { type: "house", t: whole(p.t, 2, 8), lab: LAB_KEYS.has(p.lab) ? p.lab : null };
  if (p.type === "kennel") return ANIMAL_IDS.has(p.id) ? { type: "kennel", id: p.id } : null;
  if (p.type === "pasture") return PASTURE.has(p.k) ? { type: "pasture", k: p.k, ...(MODES.has(p.mode) && { mode: p.mode }) } : null;
  if ((p.type !== "farm" && p.type !== "herb") || !SEED_KEYS.has(p.k)) return null;
  return { type: p.type, k: p.k };
}

/** Every island with something on the farm spots, of every character: [{ c, lv, farm, small }]. */
function islandsByCharacter(data) {
  const s = isObject(data?.s) ? data.s : {};
  const packed = list(s.chars).slice(0, CHARACTERS_MAX).map((c) => c?.d).filter(isObject);
  return [data, ...packed].map((d) =>
    CITY_NAMES.flatMap((c) => {
      const p = d?.P?.[c];
      const spots = (kind, n) => Array.from({ length: n }, (_, i) => cleanSpot(kind, list(p?.[kind])[i]));
      const farm = spots("farm", FARM_SPOTS);
      return farm.some(Boolean) ? [{ c, lv: whole(d?.LV?.[c] ?? 6, 1, 6), farm, small: spots("small", SMALL_SPOTS) }] : [];
    })
  );
}

/** Silver it takes to build all islands of a plan; `prices`: item id -> [sells per city, ...]. */
export function planValue(data, prices) {
  const buy = (id) => {
    const market = (prices[id]?.[0] ?? []).filter((x) => x > 0);
    const offers = [npcPrice(id), market.length ? Math.min(...market) : null].filter((x) => x != null);
    return offers.length ? Math.min(...offers) : null;
  };
  let sum = 0;
  for (const islands of islandsByCharacter(data)) islands.forEach((isl, i) => (sum += islandCost(isl, isl.lv, buy, i ? ISLAND_STD : ISLAND_FIRST)));
  return Math.round(sum);
}

// ---- battle trophies: a kill counts when the server itself read it from the killboard

/** Signs a kill as read from the killboard. */
export const killSignature = (kill, secret) =>
  createHmac("sha256", secret)
    .update(JSON.stringify([kill.eid, kill.at, kill.fame, kill.killer, kill.victim, kill.gear, kill.worth].map((x) => (isObject(x) ? [x.n, x.g, x.ip] : x))))
    .digest("base64url")
    .slice(0, 24);

const player = (p) => ({ n: text(p?.n, 32) || "?", g: text(p?.g, 40) });
function cleanTrophy(ex, secret) {
  if (!isObject(ex) || !Number.isFinite(ex.at)) return null;
  if (ex.kind === "kill") {
    const { eid, at, fame, killer, victim, gear, worth, sig } = ex;
    const kill = { eid, at, fame, killer, victim, gear, worth };
    if (!isObject(killer) || !isObject(victim) || !Array.isArray(gear) || !sig || sig !== killSignature(kill, secret)) return null;
    const side = (p) => ({ n: p.n, g: p.g, ip: p.ip });
    return { ...kill, killer: side(killer), victim: side(victim), id: `k${eid}`, kind: "kill" };
  }
  if (ex.kind === "loot" && /^[A-Z0-9_@]*KILLTROPHY[A-Z0-9_@]*$/.test(ex.trophy) && ex.trophy.length < 80) {
    return { id: text(ex.id, 80), kind: "loot", at: ex.at, trophy: ex.trophy, by: text(ex.by, 24), victim: player(ex.victim) };
  }
  return null; // screenshots stay in the player's browser
}

/** What a visitor gets to see: the islands and the trophies, no chests, silver or names of characters. */
export function publicPlan(data, secret) {
  return {
    islands: islandsByCharacter(data).flat(),
    hall: list(data?.s?.hall).slice(0, HALL_MAX).map((ex) => cleanTrophy(ex, secret)).filter(Boolean)
  };
}

// ---- the guild's shared plan

const CHESTS_MAX = 40;
const ITEMS_MAX = 400;
const SEEN_MAX = 1500;
const REGEARS_MAX = 300;
const SETS_MAX = 30;
const PLACE = /^(bank|farm\d{1,2})$/;
const ITEM_KEY = /^[^|<>\n]{1,80}\|[0-4]$/;
const REGEAR_STATES = new Set(["open", "taken", "wrong"]);

function cleanChest(c) {
  const items = {};
  // below zero: taken out in a log line whose line of putting it in was not pasted yet
  for (const [k, n] of Object.entries(isObject(c?.items) ? c.items : {}).slice(0, ITEMS_MAX)) if (ITEM_KEY.test(k) && Number.isFinite(n) && whole(n, -1e7, 1e7)) items[k] = whole(n, -1e7, 1e7);
  return { ...(text(c?.id, 16) && { id: text(c.id, 16) }), n: text(c?.n, 24) || "Chest", items, seen: list(c?.seen).filter((x) => typeof x === "string").map((x) => x.slice(0, 200)).slice(-SEEN_MAX) };
}
const at = (o) => (PLACE.test(o?.h) ? { h: o.h, j: whole(o.j, 0, CHESTS_MAX) } : {});
function cleanRegear(r) {
  if (!isObject(r) || !text(r.w, 24)) return null;
  const pieces = list(r.p).slice(0, 14).filter((p) => ITEM_KEY.test(p?.k)).map((p) => ({ k: p.k, ...at(p) }));
  return {
    id: whole(r.id, 1, 1e9),
    w: text(r.w, 24),
    r: text(r.r, 20),
    p: pieces,
    ...at(r),
    at: whole(r.at, 0, 1e13),
    st: REGEAR_STATES.has(r.st) ? r.st : "open",
    ...(r.tk && { tk: whole(r.tk, 0, 1e13) }),
    ...(r.by && { by: text(r.by, 24) }),
    ...(r.logged && { logged: true })
  };
}

/** The shared plan with only the fields the tool knows, every list cut at a size nobody reaches. */
export function cleanGuildDoc(doc) {
  if (!isObject(doc)) return null;
  const st = {};
  for (const [key, s] of Object.entries(isObject(doc.st) ? doc.st : {})) if (PLACE.test(key)) st[key] = { chests: list(s?.chests).slice(0, CHESTS_MAX).map(cleanChest) };
  const craft = {};
  for (const [id, n] of Object.entries(isObject(doc.craft) ? doc.craft : {}).slice(0, 100)) if (/^[A-Z0-9_@]{2,80}$/.test(id) && safeKey(id) && whole(n, 0, 9999)) craft[id] = whole(n, 0, 9999);
  const rg = list(doc.rg).map(cleanRegear).filter(Boolean).slice(-REGEARS_MAX);
  return {
    farm: list(doc.farm).slice(0, FARM_SPOTS).map((p) => (p?.type === "house" ? { type: "house", t: whole(p.t, 2, 8), lab: null, n: text(p.n, 24) || "House" } : null)),
    st,
    rg,
    sets: list(doc.sets).slice(0, SETS_MAX).filter((s) => text(s?.n, 20)).map((s) => ({ n: text(s.n, 20), items: list(s.items).filter((k) => ITEM_KEY.test(k)).slice(0, 12) })),
    craft,
    id: Math.max(whole(doc.id, 1, 1e9), ...rg.map((r) => r.id + 1))
  };
}
