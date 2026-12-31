// A made-up guild island to look at before starting one, and to try everything on: a big guild the evening after a
// lost fight. It lives only while one is on it. Everything is worked out from numbers, so it always looks the same.
import { shareOut } from "../../../../api/_lib/lootSplits.js";
import { fillRegears, freshDoc, setPieces } from "../../../../api/_lib/regears.js";

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const chest = (n, items) => ({ n, items, seen: [] });
/** The same number for the same seed, 0 to 1. */
const dice = (seed) => {
  let x = Math.imul((seed + 1) ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
};

/** Builds of the example's fighters: slot -> [item, silver of a plain one]. */
const T8 = (name) => `Elder's ${name}`;
const BUILDS = [
  { MainHand: [T8("Mace"), 420e3], OffHand: [T8("Shield"), 190e3], Head: [T8("Soldier Helmet"), 210e3], Armor: [T8("Guardian Armor"), 460e3], Shoes: [T8("Soldier Boots"), 200e3] },
  { MainHand: [T8("Great Holy Staff"), 510e3], Head: [T8("Cleric Cowl"), 260e3], Armor: [T8("Cleric Robe"), 480e3], Shoes: [T8("Scholar Sandals"), 210e3] },
  { MainHand: ["Vendetta's Wrath", 640e3], Head: [T8("Assassin Hood"), 280e3], Armor: [T8("Mercenary Jacket"), 440e3], Shoes: [T8("Mercenary Shoes"), 220e3] },
  { MainHand: [T8("Warbow"), 560e3], Head: [T8("Hunter Hood"), 230e3], Armor: [T8("Hunter Jacket"), 420e3], Shoes: [T8("Hunter Shoes"), 210e3] },
  { MainHand: [T8("Heavy Mace"), 530e3], Head: [T8("Knight Helmet"), 240e3], Armor: [T8("Judicator Armor"), 980e3], Shoes: [T8("Knight Boots"), 220e3] },
  { MainHand: [T8("Permafrost Prism"), 1450e3], Head: [T8("Mage Cowl"), 260e3], Armor: [T8("Mage Robe"), 470e3], Shoes: [T8("Mage Sandals"), 230e3] },
  { MainHand: [T8("Hallowfall"), 1900e3], OffHand: [T8("Torch"), 170e3], Head: [T8("Cleric Cowl"), 260e3], Armor: [T8("Cleric Robe"), 480e3], Shoes: [T8("Scholar Sandals"), 210e3] }
];
const MORE = { Cape: [T8("Cape"), 160e3], Bag: [T8("Bag"), 240e3], Mount: [T8("Riding Horse"), 130e3] };
/** Silver of one, how many the example's guild gives. */
const DRINKS = [["Major Healing Potion", 5200], ["Major Resistance Potion", 4100], ["Major Energy Potion", 3900]];
const FOOD = [["Beef Stew", 21e3], ["Pork Omelette", 17e3], ["Beef Sandwich", 19e3]];
const ENCHANTED = [1, 1.7, 3.1, 6.4];
const BETTER = [1, 1, 1.06, 1.15, 1.45, 3.2];
/** What somebody wears: { ip, p }. */
function wear(seed, build = Math.floor(dice(seed) * BUILDS.length)) {
  const p = Object.entries({ ...BUILDS[build], ...MORE }).map(([s, [name, silver]], i) => {
    const e = ["Mount", "Bag"].includes(s) ? 0 : Math.floor(dice(seed * 31 + i) ** 1.3 * 4);
    const q = s === "Mount" ? 1 : 1 + Math.floor(dice(seed * 17 + i * 3) ** 1.6 * 5);
    return { k: `${name}|${e}`, s, q, v: Math.round(silver * ENCHANTED[e] * BETTER[q]) };
  });
  const worn = p.filter((x) => !["Mount", "Bag"].includes(x.s));
  // some drank and ate all of it before they died
  const pack = (s, list, n) => {
    const roll = dice(seed * 23 + n);
    if (roll > 0.8) return;
    const [name, silver] = list[Math.floor(roll * 10) % list.length];
    const e = Math.floor(roll * 40) % 2;
    p.push({ k: `${name}|${e}`, s, q: 1, n, v: Math.round(silver * (e ? 1.8 : 1) * n) });
  };
  pack("Potion", DRINKS, 10);
  pack("Food", FOOD, 5);
  const mean = (of) => worn.reduce((n, x) => n + of(x), 0) / worn.length;
  return { p, ip: Math.round(1185 + mean((x) => +x.k.split("|")[1]) * 98 + mean((x) => x.q) * 17 + dice(seed * 7) * 40) };
}
const sum = (list) => list.reduce((n, x) => n + x.v, 0);

const NAMES = "Mira Osric Brann Hilda Aldric Berengar Cedany Dunstan Edda Faramund Gisela Hadrian Isolde Jorund Katla Leofric Maelis Njal Odila Perrin Quenby Ragnild Sigmar Thora Ulfric Vesna Wystan Ysolt Zenobia Arvid Brida Corwin Dagny Eskil Frida Gunnar Hedda Ivar Jocosa Kelda Lothar Merewen Nerys Orvar Petra Runa Svein Tilde Uther Viggo Wilona Yngvar".split(" ");
/** How many of them are on the island already. */
const HERE = 26;
const FOES = ["Grimbold", "Seraphine", "Tilda", "Oswin", "Malrik", "Ravenna", "Skarde", "Thessaly", "Varkas", "Ysgrim"];

/** The example's fights as the guild pages list them, the newest first. */
const fight = (id, hours, enemy, players, kills, there) => ({
  id,
  startTime: new Date(Date.now() - hours * HOUR).toISOString(),
  players,
  kills,
  fame: kills * 410e3,
  enemy,
  ours: NAMES.filter((_, i) => dice(id * 91 + i) < there).map((name, i) => ({ id: name, name, kills: Math.floor(dice(id + i) * 4), deaths: 0, killFame: 0 }))
});
const LOST = 9001;
export const EXAMPLE_FIGHTS = [fight(LOST, 1.2, "Example Raiders", 118, 61, 0.62), fight(9002, 25, "Night Example", 74, 33, 0.5), fight(9003, 49, "Example Raiders", 96, 40, 0.55), fight(9004, 98, "Old Example", 58, 21, 0.4), fight(9005, 122, "Example Raiders", 140, 77, 0.7)];
const ENEMY = new Map(EXAMPLE_FIGHTS.map((f) => [f.id, f.enemy]));

/** One made-up death; negative numbers, no kill on the killboard has one. */
function death(e, who, hours, battle = 0, build = undefined) {
  const seed = -e;
  const { ip, p } = wear(seed, build);
  const foe = wear(seed + 500);
  const [weapon] = foe.p;
  const d = { e, t: Date.now() - hours * HOUR, n: who, by: FOES[seed % FOES.length], bg: battle ? ENEMY.get(battle) : dice(seed * 3) < 0.4 ? "" : "Example Raiders", ip, v: sum(p), f: Math.round(sum(p) / 9), c: battle ? 4 + Math.floor(dice(seed * 5) * 14) : 1 + Math.floor(dice(seed * 5) * 4), ...(battle && { b: battle }), kip: foe.ip, kw: weapon.k, kq: weapon.q };
  return { d, p };
}
/** What "Ask for a regear" shows here. */
export const EXAMPLE_DEATHS = [death(-1, "You", 1, LOST, 2), death(-2, "You", 21, 0, 1)];
/** Who died in each fight and has nothing on the list yet. */
const FALLEN = new Map([[LOST, 7], [9002, 9], [9003, 5], [9004, 4], [9005, 11]]);
const fallen = new Map();
export function exampleFight(id) {
  if (!fallen.has(id)) {
    const f = EXAMPLE_FIGHTS.find((x) => x.id === id);
    const hours = (Date.now() - Date.parse(f.startTime)) / HOUR;
    fallen.set(id, f.ours.slice(-FALLEN.get(id)).map((p, i) => death(-(id * 10 + i), p.name, hours - i * 0.02, id)));
  }
  return { enemy: ENEMY.get(id), deaths: fallen.get(id), complete: true };
}
for (const f of EXAMPLE_FIGHTS) for (const p of f.ours.slice(-FALLEN.get(f.id))) p.deaths = 1;

/** Both sides of one of the example's kills, like /api/islands/kill. */
export function exampleKill(d) {
  const seed = -d.e;
  const foe = wear(seed + 500);
  const helpers = [d.by, ...FOES.filter((n) => n !== d.by)].slice(0, Math.min(d.c, 8));
  const damage = helpers.map((_, i) => Math.round((dice(seed * 11 + i) + (i ? 0.1 : 1)) * 1400));
  const bag = [["Runite Steel Bar|0", 1, 34, 3400], ["Rune|0", 1, 12, 900], ["Major Healing Potion|0", 1, 8, 5200]].slice(0, seed % 4);
  return {
    e: d.e,
    t: d.t,
    v: { n: d.n, g: "Example guild", a: "", ip: d.ip, p: null },
    k: { n: d.by, g: d.bg, a: "", ip: d.kip, p: foe.p },
    bag: bag.map(([k, q, n, v]) => ({ k, q, n, v: n * v })),
    by: helpers.map((n, i) => ({ n, g: d.bg, ip: 1240 + Math.round(dice(seed + i) * 320), d: damage[i], h: 0 })).sort((a, b) => b.d - a.d)
  };
}

/** The members as the guild page shows them. */
export function exampleRoster() {
  const day = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
  const members = [...NAMES, "You"].map((name, i) => {
    const away = name === "You" ? 0 : i % 13 === 7 ? 22 + i : i % 6 === 4 ? 5 : Math.floor(dice(i * 3) * 3);
    const total = away > 13 ? 0 : Math.round(dice(i * 5 + 2) ** 2 * 48e6);
    const pvp = Math.round(total * dice(i * 9) * 0.6);
    return { id: name, name, status: away > 13 ? "inactive" : away > 2 ? "quiet" : "active", lastActive: day(away), joinedOn: day(40 + i * 3), isNew: i % 17 === 3, gains: { 7: { total, pvp, pve: total - pvp }, 30: null } };
  });
  return { guild: { name: "Example guild", slug: "", memberCount: members.length }, tracking: { tracked: true }, activity: { members } };
}

export function exampleGuild(city) {
  const doc = freshDoc();
  const now = Date.now();
  const [tank, healer, dps] = doc.sets;
  const stock = ({ items, c }, n) => Object.fromEntries(items.map((k, i) => [k, (n + ((i * 2) % 3)) * (c[k] ?? 1)]));
  const slots = { Bag: true, Mount: true };
  let id = 1;
  const add = (w, x, hours, more) => {
    const p = x.p.map((one) => ({ ...one, ...(slots[one.s] && { x: true }) }));
    doc.rg.push({ id: id++, w, u: w, r: p[0].k.split("|")[0], p, d: x.d, at: now - hours * HOUR, ...more });
    (doc.ev ??= []).push(x.d.e);
  };
  const ok = (hours, by = "Hilda") => ({ st: "ok", ab: by, au: by, ot: now - hours * HOUR });
  const enemy = `Fight against ${ENEMY.get(LOST)}`;
  // waiting for an answer: most of them from the fight that was just lost
  add("Mira", death(-101, "Mira", 1.1, LOST, 1), 0.9, { st: "asked", pl: enemy, no: "We called the retreat late" });
  add("Osric", death(-102, "Osric", 1.4, 0, 2), 1.3, { st: "asked", pl: "Mists" });
  NAMES.slice(4, 15).forEach((w, i) => add(w, death(-110 - i, w, 1.15 - i * 0.01, LOST), 0.8 - i * 0.05, { st: "asked", pl: enemy }));
  add("Leofric", death(-131, "Leofric", 3.2, 0, 5), 3, { st: "asked", pl: "Deathwisp Sink", no: "Ganked on the way to the meeting point" });
  add("Maelis", death(-132, "Hollis", 6.1, 0, 3), 5.8, { st: "asked", pl: "Roads of Avalon" });
  add("Njal", death(-133, "Njal", 8.3, 0, 0), 8, { st: "asked", pl: "Mists" });
  // being put together
  add("Brann", death(-141, "Brann", 26, 9002, 0), 25, { ...ok(24), pl: "Fight against Night Example" });
  ["Katla", "Jorund", "Odila", "Thora", "Sigmar"].forEach((w, i) => add(w, death(-142 - i, w, 25.5, 9002), 24, { ...ok(22 - i), pl: "Fight against Night Example" }));
  // ready, and what is over
  ["Ragnild", "Perrin", "Ulfric"].forEach((w, i) => add(w, death(-151 - i, w, 49, 9003), 48, { ...ok(47), pl: "Fight against Example Raiders", st: "open", h: "farm0", j: 0, rt: now - (30 + i * 9) * HOUR }));
  NAMES.slice(0, 18).forEach((w, i) => add(w, death(-161 - i, w, 100 + i * 7, i % 2 ? 9005 : 0), 99 + i * 7, { ...ok(98 + i * 7), pl: i % 2 ? "Fight against Example Raiders" : "Mists", st: "taken", tk: now - (80 + i * 7) * HOUR }));
  add("Quenby", death(-191, "Quenby", 60, 0, 3), 59, { st: "no", ab: "Hilda", au: "Hilda", ot: now - 58 * HOUR, pl: "Yellow zone", why: "Not a guild fight" });
  // the player's own: one of each kind
  add("You", death(-201, "You", 30, 9002, 4), 29, { ...ok(28), pl: "Fight against Night Example", say: "Well played. Next time bring food." });
  add("You", death(-202, "You", 52, 9003, 0), 51, { ...ok(50), pl: "Fight against Example Raiders", st: "open", h: "farm0", j: 0, rt: now - 3 * HOUR });
  Object.assign(doc.rg.at(-1), { r: "Tank", gs: true, p: setPieces(tank), say: "Wrong helmet for our group. You get the full set instead." });
  add("You", death(-203, "You", 75, 0, 3), 74, { st: "no", ab: "Hilda", au: "Hilda", ot: now - 73 * HOUR, pl: "Mists", why: "Only guild fights are replaced. Come along on Friday!" });
  // half of what is missing for the approved ones lies in the chests
  const kept = Object.fromEntries(doc.rg.filter((r) => r.st === "ok").flatMap((r, n) => r.p.filter((p, i) => !p.x && (n === 0 || n === 2 || (n + i) % 3 > 0)).map((p) => [p.k, p.n ?? 1])));
  doc.st = {
    bank: { chests: [chest("Loot", { "Elder's Bag|1": 3, "Elder's Cape|0": 6, "Rune|0": 420 })] },
    farm0: { chests: [chest("Pick up here", stock(tank, 2)), chest("Healer", stock(healer, 3)), chest("DPS", stock(dps, 9))] },
    farm1: { chests: [chest("Melee", { "Elder's Broadsword|0": 5, "Elder's Great Axe|0": 4 }), chest("Ranged", { "Elder's Bow|0": 6 })] },
    farm2: { chests: [chest("Plate", { "Elder's Guardian Armor|1": 4, "Elder's Soldier Helmet|1": 5, ...kept }), chest("Cloth", { "Elder's Scholar Sandals|0": 8 })] },
    farm3: { chests: [chest("Bars and planks", { "Runite Steel Bar|0": 900, "Pine Planks|0": 1200 }), chest("Leather and cloth", { "Hardened Leather|0": 640, "Ornate Cloth|0": 780 })] }
  };
  doc.od = [
    { id: id++, k: "Elder's Bag|1", n: 5, no: "For the new members", by: "Hilda", at: now },
    { id: id++, k: "Elder's Cleric Robe|1", n: 3, c: "Osric", cu: "Osric", at: now },
    { id: id++, k: "Major Healing Potion|1", n: 50, up: true, no: "Before Friday's fight", by: "Hilda", at: now },
    { id: id++, k: "Master's Soldier Helmet|1", n: 12, f: "bm", by: "Brann", at: now },
    { id: id++, k: "Expert's Bag|0", n: 20, f: "bm", by: "Brann", at: now },
    { id: id++, k: "Expert's Bag|0", n: 10, f: "bm", by: "Brann", c: "Katla", cu: "Katla", at: now },
    { id: id++, k: "Elder's Hunter Jacket|0", n: 2, c: "You", cu: "You", at: now }
  ];
  doc.wy = { "Elder's Bag|1": 1, "Major Healing Potion|1": 1 };
  doc.dn = [["Katla", "Expert's Bag|0", 25, "bm"], ["Osric", "Elder's Cleric Robe|1", 4], ["Jorund", "Elder's Great Holy Staff|0", 2], ["Katla", "Major Energy Potion|0", 60], ["Thora", "Elder's Cape|0", 9, "", true]].map(([w, k, n, f, b], i) => ({ k, n, w, u: w, ...(b && { b }), ...(f && { f }), at: now - (i + 1) * 30 * HOUR }));
  // loot of the last fights: the newest is not paid yet, some of the one before is
  const crew = ["You", "Brann", ...NAMES.filter((n) => n !== "Brann")];
  const split = (n, days, t, g, count, paid, more = {}) => {
    const at = now - days * DAY;
    const { p, gv } = shareOut({ t, g, p: crew.slice(0, count).map((w, i) => ({ w, u: w, s: i % 7 === 5 ? 50 : 100, ...(i % 6 === 3 && { r: 180_000 + i * 21_000 }) })) });
    return { id: id++, n, at, by: "Hilda", bu: "Hilda", t, g, gv, p: p.map((x, i) => (i > 0 && i <= paid ? { ...x, pd: at + (i % 5) * 9 * HOUR, pb: i % 3 ? "Hilda" : x.w } : x)), ...more };
  };
  doc.ls = [split("Outpost on Tuesday", 0.4, 46_800_000, 10, 14, 0, { no: "Pick it up at the Lymhurst bank" }), split("Roads with the whole group", 2.2, 31_250_000, 10, 9, 6), split("Castle chest", 6, 88_400_000, 15, 20, 20)];
  doc.ls[2].p = doc.ls[2].p.map((x) => ({ ...x, pd: x.pd ?? doc.ls[2].at + DAY, pb: x.pb ?? "Hilda" }));
  doc.id = id;
  doc.rc = { h: "farm0", j: 0 };
  doc.ru = { ip: 1300, wk: 3, pk: "Major Healing Potion|0", fk: "Beef Stew|0" };
  doc.g = { id: "example-guild", n: "Example guild", s: "example" };
  fillRegears(doc);
  const looks = { Hilda: { a: "AVATAR_WOLF_01", r: "RING1" }, Brann: { a: "AVATAR_BEAR_01" }, Mira: { a: "AVATAR_MORGANA_01" } };
  const members = ["Hilda", "Brann", "You", ...NAMES.filter((n) => n !== "Hilda" && n !== "Brann").slice(0, HERE - 3)].map((name, i) => ({ id: name, name, role: i ? (i < 3 ? "officer" : "member") : "leader", ...(looks[name] && { look: looks[name] }) }));
  return { info: { id: "example", example: true, me: "You", name: "Example guild", city, role: "officer", members }, doc, v: 0 };
}
