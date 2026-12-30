// What only a guild's island has, at its places of the game: the hall in its walled court, the marketplace, the
// training ground in the west, the harbour's goods, the emblems on the ground. Each leads to a part of the guild's work.
import * as T from "three";
import { E, FLAGS, POIPICK, ball, bake, box, gCyl, hitBox, mat, mesh, prism } from "./base.js";
import { dummy, hallModel, personFig } from "./models.js";
import { hAt, wx, wz } from "./world.js";

const STONE = "#a39a8c";
const STONE2 = "#8f8679";
const WOOD = "#7a5534";
const RED = "#8e2a26";
const GOLD = "#c9a227";

/** Something of the guild at a place of the map, with its clicks: `w` wide, `h` high, `d` deep. */
function put(m, name, g, [w, h, d], y = null) {
  const p = m.poi.find((x) => x.n === name);
  g.position.set(wx(p.x), y ?? Math.max(hAt(p.x, p.z), 0.6), wz(p.z));
  const hit = hitBox(w, h, d, h / 2, { poi: name });
  g.add(hit);
  POIPICK.push(hit);
  g.userData.poi = name;
  E.world.add(g);
  bake(g, FLAGS.filter((f) => within(f, g)));
}
function within(o, g) {
  for (let up = o; up; up = up.parent) if (up === g) return true;
  return false;
}
function banner(x, y, z, turn = 0) {
  const g = new T.Group();
  const cloth = new T.Group();
  cloth.add(box(0.12, 3.6, 2.2, RED, 0, 0, 1.1), box(0.16, 0.9, 0.9, GOLD, 0, 0.3, 1.1));
  cloth.position.set(0, 5.6, 0);
  g.add(box(0.3, 7.8, 0.3, "#4a3a2a", 0, 3.9, 0), cloth, ball(0.35, GOLD, 0, 8, 0));
  g.position.set(x, y, z);
  g.rotation.y = turn;
  FLAGS.push(cloth);
  return g;
}

/** A low wall with a coping from one point of the map to the other. */
function wall(ax, az, bx, bz, y) {
  const len = Math.hypot(bx - ax, bz - az);
  const g = new T.Group();
  g.add(box(len, 3, 1.5, STONE, 0, 0.7, 0), box(len + 0.3, 0.45, 2, "#c2b9a9", 0, 2.4, 0));
  g.position.set(wx((ax + bx) / 2), y, wz((az + bz) / 2));
  g.rotation.y = Math.atan2(bz - az, bx - ax);
  E.world.add(g);
}
function pillar(x, z, y, high = 5) {
  const g = new T.Group();
  g.add(box(2.6, high, 2.6, STONE2, 0, high / 2 - 0.8, 0), box(3.2, 0.6, 3.2, "#c2b9a9", 0, high - 0.6, 0), mesh(gCyl(0, 1.7, 1.8, 4), mat(RED), 0, high + 0.6, 0));
  g.position.set(wx(x), y, wz(z));
  E.world.add(g);
}
/** The court: walls around the hall, open where the ways lead up. */
function court({ hall: { x, z } }) {
  const y = hAt(x, z + 28) > 0 ? hAt(x, z) : 9;
  const [w, s, n] = [24, 28, 28];
  const gate = 10;
  for (const [az, bz] of [[z - s, z - 12], [z + 12, z + n]]) for (const side of [-1, 1]) wall(x + side * w, az, x + side * w, bz, y);
  for (const side of [-1, 1]) for (const at of [z - s, z + n]) wall(x + side * gate, at, x + side * w, at, y);
  for (const side of [-1, 1]) {
    for (const at of [z - s, z + n]) pillar(x + side * w, at, y, 7), pillar(x + side * gate, at, y);
    for (const at of [z - 12, z + 12]) pillar(x + side * w, at, y);
  }
}

/** The guild's own sign in the paving: a round stone with a ring and a shield. */
function emblem([x, z]) {
  const y = hAt(x, z) + 0.1;
  const g = new T.Group();
  g.add(mesh(gCyl(7, 7, 0.24, 28), mat("#8a8176"), 0, 0, 0, false), mesh(gCyl(6.3, 6.3, 0.28, 28), mat(GOLD), 0, 0.02, 0, false), mesh(gCyl(5.7, 5.7, 0.32, 28), mat(RED), 0, 0.04, 0, false));
  const field = box(4.2, 0.3, 4.2, "#efe6d2", 0, 0.12, 0);
  field.rotation.y = Math.PI / 4;
  const heart = box(2.4, 0.3, 2.4, GOLD, 0, 0.2, 0);
  heart.rotation.y = Math.PI / 4;
  g.add(field, heart);
  g.position.set(wx(x), y, wz(z));
  E.world.add(g);
}

/** Two stalls with goods, for what the guild buys and crafts. */
function market() {
  const g = new T.Group();
  g.add(box(11, 0.4, 8, "#9a9184", 0, 0.1, 0));
  for (const [z, one] of [[-1.7, "#3f6fb0"], [1.9, RED]]) {
    for (const x of [-4.6, 4.6]) for (const q of [-1.2, 1.2]) g.add(box(0.3, 4.4 - q * 0.4, 0.3, WOOD, x, 2.2, z + q));
    for (let k = 0; k < 6; k++) {
      const strip = box(1.65, 0.2, 3.3, k % 2 ? "#f4efe6" : one, -4.1 + k * 1.64, 4.4, z);
      strip.rotation.x = 0.2;
      g.add(strip);
    }
    g.add(box(8.6, 1.3, 1.3, "#8a6440", 0, 0.95, z + 0.4));
  }
  for (const [x, z, c] of [[-3, 2.4, "#c9b38a"], [-1, 2.4, "#6f8fb0"], [1.2, 2.4, "#a8322d"], [3.2, 2.4, "#4a9a5b"], [-2.4, -1.2, "#d9a63a"], [0.4, -1.2, "#8a63b8"], [2.8, -1.2, "#cfc4ae"]]) g.add(box(1.4, 0.6, 0.9, "#9c7448", x, 1.9, z), ball(0.45, c, x, 2.35, z));
  g.add(crate(5.8, 3.4), crate(6.6, 1.6, 0.8), personFig("#5f7f3a", -1.6, 0.3, 0.6), personFig("#6b4a7a", 2, 0.3, -3.2));
  return g;
}
function crate(x, z, s = 1, y = 0) {
  const g = new T.Group();
  g.add(box(1.8, 1.6, 1.8, "#a07a4c", 0, 0.9, 0), box(1.95, 0.25, 1.95, "#6d4f33", 0, 0.25, 0), box(1.95, 0.25, 1.95, "#6d4f33", 0, 1.6, 0));
  g.scale.setScalar(s);
  g.position.set(x, y, z);
  g.rotation.y = x;
  return g;
}

/** The training ground: a sand floor below its rim, dummies, two who practise, the guild's banners. */
function arena({ arena: { w, d } }) {
  const g = new T.Group();
  const ring = mesh(gCyl(13, 13, 0.16, 36), mat("#cdb98c"), 0, 0.05, 0, false);
  const line = mesh(gCyl(13.7, 13.7, 0.12, 36), mat("#f0e6cc"), 0, 0.03, 0, false);
  g.add(line, ring);
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const one = dummy();
    one.position.set(-w / 2 + 7, 0, k * 10);
    one.rotation.y = Math.PI / 2;
    g.add(one);
  }
  for (const [px, pz, c, turn] of [[-3, 1, "#3f6fb0", Math.PI / 2], [3, -1, "#a83a32", -Math.PI / 2]]) {
    const who = personFig(c, px, 0.1, pz, 1.35);
    who.rotation.y = turn;
    const blade = box(0.2, 3, 0.3, "#d6dde4", 0.9, 2.4, 1);
    blade.rotation.x = 0.7;
    who.add(blade);
    g.add(who);
  }
  // the rack with what one trains with
  const rack = new T.Group();
  rack.add(box(8, 0.35, 0.35, WOOD, 0, 2.8, 0), box(0.35, 3, 0.35, WOOD, -3.8, 1.5, 0), box(0.35, 3, 0.35, WOOD, 3.8, 1.5, 0));
  for (let k = 0; k < 6; k++) rack.add(box(0.22, 3.4, 0.22, k % 2 ? "#d6dde4" : "#8a6440", -3 + k * 1.2, 1.9, 0.3), box(0.7, 0.8, 0.2, k % 2 ? GOLD : "#aab2ba", -3 + k * 1.2, 3.4, 0.3));
  rack.position.set(4, 0, -d / 2 + 5);
  g.add(rack);
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) g.add(banner((a * w) / 2, 0, b * (d / 2 - 1), a > 0 ? Math.PI : 0));
  return g;
}

/** Goods from the last fight on the quay, and the crane that lifts them. */
function harbourGoods() {
  const g = new T.Group();
  g.add(crate(-3, 0), crate(-1, 0.6, 0.9), crate(-2.2, 0.2, 0.8, 1.6), crate(0.2, -1.6, 0.8), crate(1.6, 1, 1.1));
  for (const [x, z] of [[3.6, 0.2], [4.9, 0.9], [4.2, 2]]) g.add(mesh(gCyl(0.8, 0.8, 1.7, 10), mat("#8a5530"), x, 0.95, z), mesh(gCyl(0.86, 0.86, 0.18, 10), mat("#4a4a55"), x, 1.3, z));
  g.add(box(0.7, 9, 0.7, WOOD, -6, 4.5, 0), box(8, 0.5, 0.5, WOOD, -3, 8.7, 0), box(0.1, 4, 0.1, "#3a2a1a", 0.6, 6.6, 0), box(1.6, 1.2, 1.6, "#a07a4c", 0.6, 4.2, 0));
  const brace = box(0.4, 4.4, 0.4, WOOD, -4.7, 7.2, 0);
  brace.rotation.z = -0.8;
  g.add(brace);
  return g;
}

/** The gate in the north. */
function arch(x, z) {
  const y = hAt(x, z);
  if (y < 4) return;
  const g = new T.Group();
  for (const s of [-1, 1]) g.add(box(3.4, 11, 3.4, STONE2, s * 7.4, 5, 0), box(4, 0.8, 4, "#c2b9a9", s * 7.4, 10.6, 0));
  g.add(box(18.6, 2, 2.8, STONE, 0, 11.8, 0));
  const top = prism(4, 2.4, 19.4, RED);
  top.position.y = 12.8;
  g.add(top, banner(-7.4, 12, 2.2), banner(7.4, 12, 2.2));
  g.position.set(wx(x), y, wz(z));
  E.world.add(g);
}

export function guildIsle(m) {
  court(m);
  m.emblems.forEach(emblem);
  arch(225, -76);
  const hall = new T.Group();
  const house = hallModel();
  house.scale.setScalar(1.28);
  hall.add(house);
  put(m, "GUILD_HALL", hall, [38, 22, 34]);
  put(m, "GUILD_MARKET", market(), [12, 8, 9]);
  put(m, "GUILD_ARENA", arena(m), [m.arena.w, 8, m.arena.d]);
  put(m, "GUILD_HARBOUR", harbourGoods(), [16, 9, 9], m.quayY);
}
