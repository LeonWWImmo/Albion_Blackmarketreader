// A made-up guild island to look at before starting one, and to try everything on: it lives only while one is on it.
import { fillRegears, freshDoc } from "../../../../api/_lib/regears.js";

const chest = (n, items) => ({ n, items, seen: [] });
const HOUR = 3600e3;
const GEAR = {
  tank: [["MainHand", "Elder's Mace|1"], ["OffHand", "Elder's Shield|0"], ["Head", "Elder's Soldier Helmet|0"], ["Armor", "Elder's Guardian Armor|1"], ["Shoes", "Elder's Soldier Boots|0"], ["Cape", "Elder's Cape|0"], ["Bag", "Elder's Bag|0"], ["Mount", "Elder's Riding Horse|0"]],
  healer: [["MainHand", "Elder's Great Holy Staff|0"], ["Head", "Elder's Cleric Cowl|0"], ["Armor", "Elder's Cleric Robe|1"], ["Shoes", "Elder's Scholar Sandals|0"], ["Cape", "Elder's Cape|0"], ["Bag", "Elder's Bag|0"]],
  dps: [["MainHand", "Elder's Great Fire Staff|1"], ["Head", "Elder's Assassin Hood|0"], ["Armor", "Elder's Mercenary Jacket|0"], ["Shoes", "Elder's Mercenary Shoes|0"], ["Cape", "Elder's Cape|0"], ["Mount", "Elder's Riding Horse|0"]]
};
const pieces = (list) => list.map(([s, k]) => ({ k, s }));
/** Negative numbers: no kill on the killboard has one. */
const died = (e, hours, by, bg, ip, v, c, n) => ({ e, t: Date.now() - hours * HOUR, n, by, bg, ip, v, f: Math.round(v / 9), c });
/** What "Ask for a regear" shows here. */
export const EXAMPLE_DEATHS = [
  { d: died(-1, 0.6, "Grimbold", "Example Raiders", 1384, 6_900_000, 7, "You"), p: pieces(GEAR.dps) },
  { d: died(-2, 21, "Seraphine", "", 1361, 4_200_000, 1, "You"), p: pieces(GEAR.healer) }
];

export function exampleGuild(city) {
  const doc = freshDoc();
  const [tank, healer, dps] = doc.sets.map((s) => s.items);
  const stock = (list, n) => Object.fromEntries(list.map((k, i) => [k, n + ((i * 2) % 3)]));
  doc.st = {
    bank: { chests: [chest("Loot", { "Elder's Bag|1": 3, "Elder's Cape|0": 6, "Rune|0": 420 })] },
    farm0: { chests: [chest("Pick up here", stock(tank, 2)), chest("Healer", stock(healer, 3)), chest("DPS", stock(dps, 9))] },
    farm1: { chests: [chest("Melee", { "Elder's Broadsword|0": 5, "Elder's Great Axe|0": 4 }), chest("Ranged", { "Elder's Bow|0": 6 })] },
    farm2: { chests: [chest("Plate", { "Elder's Guardian Armor|1": 4, "Elder's Soldier Helmet|1": 5 }), chest("Cloth", { "Elder's Scholar Sandals|0": 8 })] },
    farm3: { chests: [chest("Bars and planks", { "Runite Steel Bar|0": 900, "Pine Planks|0": 1200 }), chest("Leather and cloth", { "Hardened Leather|0": 640, "Ornate Cloth|0": 780 })] }
  };
  const now = Date.now();
  const left = (list) => pieces(list).map((p) => (["Bag", "Mount"].includes(p.s) ? { ...p, x: true } : p));
  const regear = (id, w, r, list, hours, more) => ({ id, w, u: w, r, p: left(list), at: now - hours * HOUR, ...more });
  const ok = (hours) => ({ st: "ok", ab: "Hilda", au: "Hilda", ot: now - hours * HOUR });
  doc.rg = [
    regear(1, "Mira", "Elder's Great Holy Staff", GEAR.healer, 0.4, { st: "asked", d: died(-11, 0.7, "Grimbold", "Example Raiders", 1402, 5_300_000, 7, "Mira"), pl: "Deathwisp Sink", no: "Guild fight, we called the retreat late" }),
    regear(2, "Osric", "Elder's Great Fire Staff", GEAR.dps, 0.9, { st: "asked", d: died(-12, 1.1, "Tilda", "", 1377, 6_600_000, 1, "Osric"), pl: "Mists" }),
    regear(3, "Brann", "Elder's Mace", GEAR.tank, 5, { ...ok(4), d: died(-13, 5.2, "Oswin", "Example Raiders", 1420, 7_100_000, 12, "Brann"), pl: "Deathwisp Sink" }),
    regear(4, "Osric", "DPS", dps.map((k) => ["", k]), 26, { st: "open", ab: "Hilda", au: "Hilda", h: "farm0", j: 0, rt: now - 20 * HOUR })
  ];
  for (const r of doc.rg) for (const p of r.p) if (!p.s) delete p.s;
  doc.od = [{ id: 5, k: "Elder's Bag|1", n: 5, at: now }, { id: 6, k: "Elder's Cleric Robe|1", n: 3, c: "Osric", cu: "Osric", at: now }];
  doc.id = 7;
  doc.rc = { h: "farm0", j: 0 };
  fillRegears(doc);
  const move = (hours, w, k, n, h, b) => ({ at: now - hours * HOUR, w, k, n, h, b });
  doc.mv = [
    move(2, "Hilda", healer[0], 2, "farm0", "Healer"),
    move(3, "Brann", "Runite Steel Bar|0", 300, "farm3", "Bars and planks"),
    move(5, "Osric", dps[0], -1, "farm0", "DPS"),
    move(9, "Mira", "Elder's Scholar Sandals|0", -1, "farm2", "Cloth"),
    move(21, "Osric", "Ornate Cloth|0", 280, "farm3", "Leather and cloth"),
    move(26, "Hilda", "Elder's Bow|0", 1, "farm1", "Ranged"),
    move(47, "Brann", tank[0], -1, "farm0", "Pick up here"),
    move(70, "Mira", "Pine Planks|0", 400, "farm3", "Bars and planks")
  ];
  const member = (name, role, look) => ({ id: name, name, role, look });
  return {
    info: { id: "example", example: true, me: "You", name: "Example guild", city, role: "officer", members: [member("Hilda", "leader", { a: "AVATAR_WOLF_01", r: "RING1" }), member("Brann", "officer", { a: "AVATAR_BEAR_01" }), member("You", "officer"), member("Mira", "member", { a: "AVATAR_MORGANA_01" }), member("Osric", "member")] },
    doc,
    v: 0
  };
}
