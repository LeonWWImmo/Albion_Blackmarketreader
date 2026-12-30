// What the server makes of the plans players send to /api/islands: the part others may see and
// the guild's shared plan cut down to what the tool writes. Pure functions.
import { ANIMALS, CITY_NAMES, LAB, PLOTS, SEEDS, STATIONS } from "./islandData.js";

const FARM_SPOTS = PLOTS.farm.at(-1);
const SMALL_SPOTS = PLOTS.small.at(-1);
const CHARACTERS_MAX = 20;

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

/** What a visitor gets to see: the islands, no chests, silver or names of characters. */
export const publicPlan = (data) => islandsByCharacter(data).flat();

// ---- the guild's shared plan

const CHESTS_MAX = 40;
const ITEMS_MAX = 400;
const SEEN_MAX = 1500;
const REGEARS_MAX = 300;
const SETS_MAX = 30;
const PLACE = /^(bank|farm\d{1,2})$/;
const ITEM_KEY = /^[^|<>\n]{1,80}\|[0-4]$/;
const GUILD_MOVES_MAX = 600;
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

/** One line of who put in or took out what, from a chest log. */
const cleanMove = (m) => (text(m?.w, 24) && ITEM_KEY.test(m.k) && PLACE.test(m.h) && whole(m.n, -1e7, 1e7) ? { at: whole(m.at, 0, 1e13), w: text(m.w, 24), k: m.k, n: whole(m.n, -1e7, 1e7), h: m.h, b: text(m.b, 24) || "Chest" } : null);

/** The shared plan with only the fields the tool knows, every list cut at a size nobody reaches. */
export function cleanGuildDoc(doc) {
  if (!isObject(doc)) return null;
  const st = {};
  for (const [key, s] of Object.entries(isObject(doc.st) ? doc.st : {})) if (PLACE.test(key)) st[key] = { chests: list(s?.chests).slice(0, CHESTS_MAX).map(cleanChest) };
  const craft = {};
  for (const [id, n] of Object.entries(isObject(doc.craft) ? doc.craft : {}).slice(0, 100)) if (/^[A-Z0-9_@]{2,80}$/.test(id) && safeKey(id) && whole(n, 0, 9999)) craft[id] = whole(n, 0, 9999);
  const rg = list(doc.rg).map(cleanRegear).filter(Boolean).slice(-REGEARS_MAX);
  const mv = list(doc.mv).slice(0, GUILD_MOVES_MAX).map(cleanMove).filter(Boolean);
  return {
    farm: list(doc.farm).slice(0, FARM_SPOTS).map((p) => (p?.type === "house" ? { type: "house", t: whole(p.t, 2, 8), lab: null, n: text(p.n, 24) || "House" } : null)),
    st,
    rg,
    sets: list(doc.sets).slice(0, SETS_MAX).filter((s) => text(s?.n, 20)).map((s) => ({ n: text(s.n, 20), items: list(s.items).filter((k) => ITEM_KEY.test(k)).slice(0, 12), ...(whole(s.want, 0, 999) && { want: whole(s.want, 0, 999) }) })),
    ...(mv.length && { mv }),
    craft,
    id: Math.max(whole(doc.id, 1, 1e9), ...rg.map((r) => r.id + 1))
  };
}
