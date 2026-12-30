// What the server makes of the plans players send to /api/islands: the part others may see and
// the guild's shared plan cut down to what the tool writes. Pure functions.
import { ANIMALS, CITY_NAMES, LAB, PLOTS, SEEDS, STATIONS } from "./islandData.js";
import { PARTS_MAX, SHARE_MAX, SILVER_MAX, SPLITS_MAX, SPLIT_NAME_MAX } from "./lootSplits.js";
import { COUNT_MAX, DONE_MAX, EVENTS_MAX, LABEL_MAX, ORDERS_MAX, REGEARS_MAX, SLOT_NAMES, fillRegears, isLive } from "./regears.js";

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
const SETS_MAX = 30;
const PLACE = /^(bank|farm\d{1,2})$/;
export const ITEM_KEY = /^[^|<>\n]{1,80}\|[0-4]$/;
const GUILD_MOVES_MAX = 600;
const SIDES_MAX = 300;
const REGEAR_STATES = new Set(["asked", "ok", "no", "open", "taken", "wrong"]);
const isSlot = (s) => Object.hasOwn(SLOT_NAMES, s ?? "");
const ACCOUNT = /^[\w-]{1,40}$/;
const GUILD_ID = /^[A-Za-z0-9_-]{10,40}$/;
const account = (key, x) => (typeof x === "string" && ACCOUNT.test(x) ? { [key]: x } : {});
const words = (key, x, max) => (text(x, max) ? { [key]: text(x, max) } : {});
const time = (key, x) => (whole(x, 0, 1e13) ? { [key]: whole(x, 0, 1e13) } : {});

function cleanChest(c) {
  const items = {};
  // below zero: taken out in a log line whose line of putting it in was not pasted yet
  for (const [k, n] of Object.entries(isObject(c?.items) ? c.items : {}).slice(0, ITEMS_MAX)) if (ITEM_KEY.test(k) && Number.isFinite(n) && whole(n, -1e7, 1e7)) items[k] = whole(n, -1e7, 1e7);
  return { ...(text(c?.id, 16) && { id: text(c.id, 16) }), n: text(c?.n, 24) || "Chest", items, seen: list(c?.seen).filter((x) => typeof x === "string").map((x) => x.slice(0, 200)).slice(-SEEN_MAX) };
}
const at = (o) => (PLACE.test(o?.h) ? { h: o.h, j: whole(o.j, 0, CHESTS_MAX) } : {});
/** Who crafts it. */
const crafter = (o) => (text(o.c, 24) ? { ...words("c", o.c, 24), ...account("cu", o.cu), ...(o.cb && { cb: true }) } : {});
/** How many of it, when it is more than one. */
const more = (n) => (whole(n, 0, COUNT_MAX) > 1 ? { n: whole(n, 0, COUNT_MAX) } : {});
/** A number that is only kept when it says something. */
const some = (key, x, max) => (whole(x, 0, max) ? { [key]: whole(x, 0, max) } : {});
const cleanDeath = (d) =>
  isObject(d) && whole(d.e, 0, 1e13)
    ? { e: whole(d.e, 1, 1e13), t: whole(d.t, 0, 1e13), n: text(d.n, 24), by: text(d.by, 24), bg: text(d.bg, 40), ip: whole(d.ip, 0, 9999), v: whole(d.v, 0, 1e12), f: whole(d.f, 0, 1e12), c: whole(d.c, 0, 9999), ...some("b", d.b, 1e13), ...some("kip", d.kip, 9999), ...(ITEM_KEY.test(d.kw) && { kw: d.kw, ...some("kq", d.kq, 5) }) }
    : null;
function cleanRegear(r) {
  if (!isObject(r) || !text(r.w, 24)) return null;
  const pieces = list(r.p).slice(0, 14).filter((p) => ITEM_KEY.test(p?.k)).map((p) => ({ k: p.k, ...(isSlot(p.s) && { s: p.s }), ...some("q", p.q, 5), ...some("v", p.v, 1e12), ...more(p.n), ...(p.x && { x: true }), ...at(p), ...words("y", p.y, 24), ...crafter(p) }));
  const d = cleanDeath(r.d);
  return {
    id: whole(r.id, 1, 1e9),
    w: text(r.w, 24),
    ...account("u", r.u),
    r: text(r.r, LABEL_MAX),
    p: pieces,
    ...at(r),
    at: whole(r.at, 0, 1e13),
    st: REGEAR_STATES.has(r.st) ? r.st : "open",
    ...(r.tk && { tk: whole(r.tk, 0, 1e13) }),
    ...(r.by && { by: text(r.by, 24) }),
    ...(r.logged && { logged: true }),
    ...(d && { d }),
    ...words("pl", r.pl, 40),
    ...words("no", r.no, 200),
    ...words("ab", r.ab, 24),
    ...account("au", r.au),
    ...words("why", r.why, 200),
    ...words("say", r.say, 200),
    ...words("tb", r.tb, 24),
    ...(r.gs && { gs: true }),
    ...time("ot", r.ot),
    ...time("rt", r.rt),
    ...time("rm", r.rm),
    ...(/^\d{15,25}$/.test(r.m ?? "") && { m: r.m })
  };
}

const cleanOrder = (o) => (ITEM_KEY.test(o?.k) && whole(o.n, 0, 999) ? { id: whole(o.id, 1, 1e9), k: o.k, n: whole(o.n, 1, COUNT_MAX), at: whole(o.at, 0, 1e13), ...(o.f === "bm" && { f: "bm" }), ...words("no", o.no, 60), ...(o.up && { up: true }), ...words("by", o.by, 24), ...crafter(o) } : null);
/** One line of who crafted or bought what. */
const cleanDone = (d) => (ITEM_KEY.test(d?.k) && text(d.w, 24) && whole(d.n, 0, COUNT_MAX) ? { k: d.k, n: whole(d.n, 1, COUNT_MAX), w: text(d.w, 24), ...account("u", d.u), ...(d.b && { b: true }), ...(d.f === "bm" && { f: "bm" }), at: whole(d.at, 0, 1e13) } : null);
function cleanSet(s) {
  const items = list(s.items).filter((k) => ITEM_KEY.test(k)).slice(0, 12);
  const c = Object.fromEntries(items.map((k) => [k, whole(isObject(s.c) ? s.c[k] : 0, 0, COUNT_MAX)]).filter(([k, n]) => n > 1 && safeKey(k)));
  return { n: text(s.n, 20), items, ...(Object.keys(c).length && { c }) };
}

/** A loot split, see lootSplits.js. */
function cleanSplit(s) {
  if (!isObject(s) || !text(s.n, SPLIT_NAME_MAX)) return null;
  const p = list(s.p).slice(0, PARTS_MAX).filter((x) => text(x?.w, 24)).map((x) => ({ w: text(x.w, 24), ...account("u", x.u), s: whole(x.s, 0, SHARE_MAX), ...some("r", x.r, SILVER_MAX), v: whole(x.v, 0, SILVER_MAX), ...time("pd", x.pd), ...words("pb", x.pb, 24) }));
  if (!p.length) return null;
  return { id: whole(s.id, 1, 1e9), n: text(s.n, SPLIT_NAME_MAX), at: whole(s.at, 0, 1e13), by: text(s.by, 24), ...account("bu", s.bu), t: whole(s.t, 0, SILVER_MAX), g: whole(s.g, 0, 100), gv: whole(s.gv, 0, SILVER_MAX), ...words("no", s.no, 200), ...(/^\d{15,25}$/.test(s.m ?? "") && { m: s.m }), p };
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
  const all = list(doc.rg).map(cleanRegear).filter(Boolean);
  // too many: the oldest finished ones go first
  const spare = new Set(all.length > REGEARS_MAX ? all.filter((r) => !isLive(r)).slice(0, all.length - REGEARS_MAX) : []);
  const rg = all.filter((r) => !spare.has(r)).slice(-REGEARS_MAX);
  const mv = list(doc.mv).slice(0, GUILD_MOVES_MAX).map(cleanMove).filter(Boolean);
  const od = list(doc.od).slice(0, ORDERS_MAX).map(cleanOrder).filter(Boolean);
  const ls = list(doc.ls).slice(0, SPLITS_MAX).map(cleanSplit).filter(Boolean);
  const ev = list(doc.ev).filter((e) => Number.isSafeInteger(e) && e > 0).slice(-EVENTS_MAX);
  const rc = at(doc.rc);
  const ru = { ...some("ip", doc.ru?.ip, 3000), ...some("wk", doc.ru?.wk, 99), ...some("po", doc.ru?.po, 99), ...some("fo", doc.ru?.fo, 99), ...(ITEM_KEY.test(doc.ru?.pk) && { pk: doc.ru.pk }), ...(ITEM_KEY.test(doc.ru?.fk) && { fk: doc.ru.fk }), ...(doc.ru?.cr && { cr: 1 }), ...(doc.ru?.oa && { oa: 1 }) };
  const wy = Object.fromEntries(Object.entries(isObject(doc.wy) ? doc.wy : {}).filter(([k]) => ITEM_KEY.test(k) && safeKey(k)).slice(-SIDES_MAX).map(([k, on]) => [k, on ? 1 : 0]));
  const dn = list(doc.dn).slice(0, DONE_MAX).map(cleanDone).filter(Boolean);
  const g = isObject(doc.g) && GUILD_ID.test(doc.g.id) && /^[a-z0-9-]{1,90}$/.test(doc.g.s) && text(doc.g.n, 40) ? { id: doc.g.id, n: text(doc.g.n, 40), s: doc.g.s } : null;
  const clean = {
    farm: list(doc.farm).slice(0, FARM_SPOTS).map((p) => (p?.type === "house" ? { type: "house", t: whole(p.t, 2, 8), lab: null, n: text(p.n, 24) || "House" } : null)),
    st,
    rg,
    sets: list(doc.sets).slice(0, SETS_MAX).filter((s) => text(s?.n, 20)).map(cleanSet),
    ...(mv.length && { mv }),
    ...(od.length && { od }),
    ...(ls.length && { ls }),
    ...(whole(doc.lv, 0, 6) && { lv: whole(doc.lv, 1, 6) }),
    ...(Object.keys(wy).length && { wy }),
    ...(dn.length && { dn }),
    ...(ev.length && { ev }),
    ...(rc.h && { rc }),
    ...(Object.keys(ru).length && { ru }),
    ...(g && { g }),
    ...(Array.isArray(doc.sl) && { sl: [...new Set(doc.sl.filter(isSlot))] }),
    craft,
    id: Math.max(whole(doc.id, 1, 1e9), ...[...rg, ...od, ...ls].map((r) => r.id + 1))
  };
  fillRegears(clean); // the chests may have changed
  return clean;
}
