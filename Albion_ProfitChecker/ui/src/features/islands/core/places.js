// Every chest of an island as one list: the bank and the houses, what lies in each chest and what it
// is worth, the regears waiting in it. The search, the walking order for crafting and the chest log
// work on this list; it is the same for a player's own island and for the guild's.
import { inChest } from "../../../../api/_lib/regears.js";
import { marketId } from "./data.js";
import { esc } from "./format.js";
import { cityRows, idByName, itemOf, itemWorth } from "./market.js";
import { labOf } from "./calc.js";
import { P, ST, inGuild, mapOf, openSpots } from "./state.js";

/** A chest nobody opened for this long may hold something else by now. */
export const OLD_MS = 5 * 86_400_000;
/** What our program knows of a chest: "new" (it stands there, nobody opened it), "old" (opened long ago), "" (fine, or filled by hand). */
export const chestState = ({ g, at }, now = Date.now()) => (!g ? "" : !at ? "new" : now - at > OLD_MS ? "old" : "");

/** Colours of the chests in the guild's houses, one per house. */
const HOUSE_COLORS = ["#c0392b", "#3f7fbf", "#d0a13a", "#4a9a5b", "#8a63b8", "#c9743a", "#4aa3a0", "#b8547e"];

/** How many of an item in this chest are kept for regears nobody has taken out of the books yet. */
const heldIn = (regears, house, j, key) => regears.reduce((n, r) => (r.logged ? n : n + r.p.filter((p) => !p.x && p.k === key && p.h === house && p.j === j).length), 0);

function chestsOf(store, house, regears) {
  return (store?.chests ?? []).map((c, j) => {
    const items = [];
    for (const [key, count] of Object.entries(c.items)) {
      const n = count - (regears.length ? heldIn(regears, house, j, key) : 0);
      if (n <= 0) continue;
      const o = itemOf(key);
      const raw = o.n + (o.e ? ` .${o.e}` : "");
      items.push({ key, id: o.id || key, img: o.img, n, raw, name: esc(raw), ...itemWorth(key) });
    }
    items.sort((a, b) => b.n * b.p - a.n * a.p);
    const b = regears.filter((r) => inChest(r) && r.h === house && r.j === j);
    return { j, n: esc(c.n), raw: c.n, state: chestState(c), at: c.at, items, v: items.reduce((a, x) => a + x.n * x.p, 0), fill: items.length || b.length ? 1 : 0, b };
  });
}

/** The places of one city's island, the bank first. */
export function placesOf(city, regears = []) {
  const stores = ST[city] || {};
  const guild = inGuild();
  const same = {};
  const houses = P[city].farm.slice(0, openSpots(city)).flatMap((p, i) => {
    if (p?.type !== "house") return [];
    const name = p.n ? p.n : p.lab ? labOf(p.lab).name : guild ? "House" : "Empty house";
    same[name] = (same[name] || 0) + 1;
    return [{ key: `farm${i}`, i, t: p.t, name, no: same[name], vault: guild, col: guild ? HOUSE_COLORS[i % HOUSE_COLORS.length] : undefined }];
  });
  const rows = [{ key: "bank", t: 6, name: "Bank", no: 1 }, ...houses];
  return rows.map(({ name, no, ...h }) => {
    const chests = chestsOf(stores[h.key], h.key, regears);
    const raw = same[name] > 1 ? `${name} ${no}` : name;
    return { ...h, raw, n: esc(raw), chests, v: chests.reduce((a, c) => a + c.v, 0) };
  });
}

export function chestAt(list, key, j) {
  const h = list.find((x) => x.key === key);
  return h?.chests[j] ? [h, h.chests[j]] : null;
}

// ---- what is stored, by kind and by city

const KINDS = [
  ["journals", "Journals", /_JOURNAL_/],
  ["farming", "Seeds, animals", /_SEED$|_FARM_|_(EGG|MILK|BUTTER|MEAT|BREAD|FLOUR)$/],
  ["gear", "Gear", /_(MAIN|2H|OFF|HEAD|ARMOR|SHOES|CAPE|CAPEITEM|BAG|MOUNT|BACKPACK|TOOL)(_|$|@)/],
  ["food", "Food, potions", /_(MEAL|POTION)_/],
  ["mats", "Materials", /_(WOOD|ORE|HIDE|FIBER|ROCK|PLANKS|METALBAR|LEATHER|CLOTH|STONEBLOCK|RUNE|SOUL|RELIC|SHARD|ESSENCE|ARTEFACT|ALCHEMY|SKILLBOOK|FISH)(_|$|@)|^QUESTITEM_TOKEN/]
];
/** The kinds among these items, the most valuable first: { k, name, v, ids }. */
export function kindsOf(items) {
  const out = new Map();
  for (const x of items) {
    const [k, name] = KINDS.find(([, , is]) => is.test(x.id)) ?? ["other", "Other"];
    if (!out.has(k)) out.set(k, { k, name, v: 0, ids: new Set() });
    out.get(k).v += x.n * x.p;
    out.get(k).ids.add(x.id);
  }
  return [...out.values()].sort((a, b) => b.v - a.v);
}
/** What the cheapest sell order of an item asks per city, the highest first: [city, price]. One far above all others is no price. */
export function itemCity(id) {
  const rows = cityRows(id).flatMap(([city, sell]) => (sell ? [[city, sell]] : []));
  const low = Math.min(...rows.map(([, p]) => p));
  return rows.filter(([, p]) => p <= 3 * low).sort((a, b) => b[1] - a[1]);
}

// ---- search

const REGEAR = /^(re?-?gears?|reagers?|reagears?|sets?)$/;
/** "regear anna" -> { regear: true, words: ["anna"] } */
export function searchWords(text) {
  const all = text.toLowerCase().split(/\s+/).filter(Boolean);
  return { regear: all.some((w) => REGEAR.test(w)), words: all.filter((w) => !REGEAR.test(w)) };
}
const has = (text, words) => {
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w));
};
const itemText = (name, id) => `${name} ${/^T\d/.test(id) ? id.slice(0, 2) : ""}`;

/** Regears, items and chests that match, the most valuable items first. */
export function findIn(list, text) {
  const { regear, words } = searchWords(text);
  const out = { regears: [], items: [], chests: [] };
  if (!regear && !words.length) return out;
  for (const h of list)
    for (const c of h.chests) {
      for (const r of c.b) {
        const inside = !regear && r.p.some((p) => p.h && has(itemText(p.k, itemOf(p.k).id || ""), words));
        if (inside || has(`${r.w} ${r.r}`, words)) out.regears.push({ h, c, r });
      }
      if (regear) continue;
      if (has(`${c.raw} ${h.raw}`, words)) out.chests.push({ h, c });
      for (const x of c.items) if (has(itemText(x.raw, x.id), words)) out.items.push({ h, c, x });
    }
  out.items.sort((a, b) => b.x.n * b.x.p - a.x.n * a.x.p);
  return out;
}

// ---- collecting materials

const at = (city, name) => {
  const p = mapOf(city).poi.find((x) => x.n === name);
  return p ? [p.x, p.z] : [0, 0];
};
const spotAt = (city, h) => (h.key === "bank" ? at(city, "BANK_ISLAND") : mapOf(city).plots.farm[h.i]);

/**
 * Which chests to open for these materials ({ id: amount }): full chests first, then the nearest
 * chest next, starting where one arrives. `buy` is what no chest has.
 */
export function collectRoute(list, need, city) {
  const stops = new Map();
  const buy = [];
  for (const [id, total] of Object.entries(need)) {
    let left = total;
    const sources = list.flatMap((h) => h.chests.map((c) => ({ h, c, n: c.items.find((x) => x.id === id)?.n || 0 }))).filter((s) => s.n);
    for (const { h, c, n } of sources.sort((a, b) => b.n - a.n)) {
      if (!left) break;
      const k = `${h.key}:${c.j}`;
      if (!stops.has(k)) stops.set(k, { k, h, c, take: [] });
      stops.get(k).take.push([id, Math.min(left, n)]);
      left -= Math.min(left, n);
    }
    if (left) buy.push([id, left]);
  }
  return { way: walk([...stops.values()], city), buy };
}

/** Stops ({ h }) in walking order: always the nearest next, from where one arrives. */
function walk(rest, city) {
  const way = [];
  let here = at(city, "FASTTRAVEL_POINT_ISLAND");
  const away = (s) => Math.hypot(...spotAt(city, s.h).map((v, k) => v - here[k]));
  while (rest.length) {
    const next = rest.reduce((a, b) => (away(b) < away(a) ? b : a));
    rest.splice(rest.indexOf(next), 1);
    way.push(next);
    here = spotAt(city, next.h);
  }
  return way;
}
/** The houses (and the bank) with chests to open in the game, in walking order: [{ h, chests }]. */
export function openRoute(list, city) {
  return walk(list.flatMap((h) => {
    const chests = h.chests.filter((c) => c.state);
    return chests.length ? [{ h, chests }] : [];
  }), city);
}

// ---- the game's chest log

/** A log line as a short key, so pasting it twice counts once (the log itself is not kept). */
function lineKey(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** When a line was written: the game writes "12/29/2026 10:00:00", month first, in UTC. 0 when it says something else. */
function logTime(text) {
  const [, mo, d, y, h, mi, s] = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(text)?.map(Number) ?? [];
  return mo >= 1 && mo <= 12 && d <= 31 ? Date.UTC(y, mo - 1, d, h, mi, s) : 0;
}
/** The log copied from a chest in game (date, player, item, enchantment, quality, amount). */
export function parseChestLog(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const cells = (line.includes("\t") ? line.split("\t") : line.split(/","|";"/)).map((x) => x.trim().replace(/^"|"$/g, "").trim());
    if (cells.length < 6) continue;
    const [date, who, name, enchant, , amount] = cells;
    const n = Number(amount);
    if (!who || !name || !Number.isInteger(n) || !n) continue;
    out.push({ who, k: `${name}|${Math.min(4, Math.max(0, +enchant || 0))}`, n, at: logTime(date), line: lineKey(cells.slice(0, 6).join("|")) });
  }
  return out;
}

/** The newest lines kept per chest: the game's log is no longer than this. */
const SEEN_MAX = 1500;
/** Books the lines that were not in this chest yet and returns them. */
export function bookLog(chest, rows) {
  const seen = new Map();
  for (const line of chest.seen) seen.set(line, (seen.get(line) || 0) + 1);
  const fresh = rows.filter((r) => {
    const n = seen.get(r.line) || 0;
    if (n) seen.set(r.line, n - 1);
    return !n;
  });
  for (const r of fresh) {
    const n = (chest.items[r.k] || 0) + r.n;
    if (n) chest.items[r.k] = n;
    else delete chest.items[r.k];
  }
  chest.seen = [...chest.seen, ...fresh.map((r) => r.line)].slice(-SEEN_MAX);
  return fresh;
}

/** Market ids of everything in these stores, for prices the tool has not loaded yet. */
export function storedIds(stores) {
  const ids = new Set();
  for (const s of Object.values(stores || {}))
    for (const c of s.chests || [])
      for (const [key, n] of Object.entries(c.items)) {
        const [name, e] = key.split("|");
        const id = n > 0 && idByName(name);
        if (id) ids.add(marketId(id, +e || 0));
      }
  return [...ids];
}
