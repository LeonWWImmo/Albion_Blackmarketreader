// A made-up guild island to look at before starting one. It lives only while one is on it.
import { freshDoc } from "./guild.js";

const chest = (n, items) => ({ n, items, seen: [] });
const HOUR = 3600e3;

export function exampleGuild(city) {
  const doc = freshDoc();
  const [tank, healer, dps] = doc.sets.map((s) => s.items);
  const stock = (list, n) => Object.fromEntries(list.map((k, i) => [k, n + ((i * 2) % 3)]));
  doc.st = {
    bank: { chests: [chest("Loot", { "Elder's Bag|1": 3, "Elder's Cape|0": 6, "Rune|0": 420 })] },
    farm0: { chests: [chest("Tank", stock(tank, 4)), chest("Healer", stock(healer, 3)), chest("DPS", stock(dps, 9))] },
    farm1: { chests: [chest("Melee", { "Elder's Broadsword|0": 5, "Elder's Great Axe|0": 4, "Elder's Mace|1": 2 }), chest("Ranged", { "Elder's Great Fire Staff|1": 3, "Elder's Bow|0": 6 })] },
    farm2: { chests: [chest("Plate", { "Elder's Guardian Armor|1": 4, "Elder's Soldier Helmet|1": 5 }), chest("Cloth", { "Elder's Cleric Robe|1": 5, "Elder's Scholar Sandals|0": 8 })] },
    farm3: { chests: [chest("Bars and planks", { "Runite Steel Bar|0": 900, "Pine Planks|0": 1200 }), chest("Leather and cloth", { "Hardened Leather|0": 640, "Ornate Cloth|0": 780 })] }
  };
  const regear = (id, w, r, items, j, hours) => ({ id, w, r, p: items.map((k) => ({ k, h: "farm0", j })), h: "farm0", j, at: Date.now() - hours * HOUR, st: "open" });
  doc.rg = [regear(1, "Mira", "Healer", healer, 1, 2), regear(2, "Brann", "Tank", tank, 0, 5), regear(3, "Osric", "DPS", dps, 2, 20)];
  doc.id = 4;
  const member = (name, role) => ({ id: name, name, role });
  return { info: { id: "example", example: true, name: "Example guild", city, role: "member", members: [member("Hilda", "leader"), member("Brann", "officer"), member("Mira", "member"), member("Osric", "member")] }, doc, v: 0 };
}
