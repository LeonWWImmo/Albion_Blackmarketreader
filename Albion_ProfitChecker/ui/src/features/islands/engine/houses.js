// The player's house, tier by tier as it stands in the game: a tent (T2), a shack of boards (T3), planks under
// shingles (T4), plaster and timber under orange tiles (T5), stone under blue slate (T6), the same with a chimney
// and a pennant (T7), dark slate over blue timber with two chimneys (T8). Every tile is a shape of its own; the
// roof of a tier is made once and shared. The walls drop and the roof lifts when the camera comes close (rooms.js).
import * as T from "three";
import { CHIM, FLAGS, LANT, PAINT, bake, ball, box, gBox, gCone, gCyl, glowMat, keep, mat, mesh, softTex, winMat } from "./base.js";

/** How a tier is built. `roof`: the colours of its tiles; `tile`: width and length of one; `rough`: how crooked they lie;
    `scale`: rounded like scales; `gable`: 1 a gable over the door, 2 crossed gables, else the four sides meet on top. */
const LOOK = {
  2: { wall: "#7d5553", tim: "#6b4a33", roof: ["#8d6260"] },
  3: { wall: "#7d5a42", tim: "#5d4231", boards: ["#8a6549", "#765339", "#94704f", "#6a4a35"], roof: ["#7f6350", "#8d705a", "#6d5344", "#9a7d63"], tile: [0.62, 2.2], rough: 0.16, h: 3.5, ridge: 0.62 },
  4: { wall: "#6c4634", tim: "#543527", boards: ["#74503b", "#684532", "#7e5842", "#5e3e2e"], roof: ["#8f5847", "#7e4c40", "#9d6652", "#74505a", "#86584a"], tile: [0.72, 0.8], rough: 0.1, h: 4.7, gable: 1, door: 1 },
  5: { wall: "#cdbbae", tim: "#573628", roof: ["#b7653f", "#a65739", "#c4764a", "#93503c", "#b06a4c", "#5f5670"], tile: [0.74, 0.78], rough: 0.06, h: 5.3, gable: 2, door: 1, brace: 1, bay: 1 },
  6: { wall: "#c4b4a9", tim: "#4c3029", stone: ["#8f8790", "#a0979c", "#7f7883"], roof: ["#5b7a8c", "#6a8b96", "#4e6a80", "#7a9a9c", "#587284", "#8a7a78"], tile: [0.7, 0.66], scale: 1, rough: 0.035, h: 5.4, ridge: 0.26, door: 1, brace: 1, dormers: 2, round: 1, caps: "#8b979b" },
  7: { wall: "#b3a5a0", tim: "#4a2c26", stone: ["#a3969a", "#b3a6a6", "#918690"], roof: ["#5f807d", "#6f918a", "#527069", "#86a49a", "#668783", "#b58d74"], tile: [0.68, 0.64], scale: 1, rough: 0.03, h: 5.9, ridge: 0.1, door: 1, dormers: 3, round: 1, caps: "#9fa8a4", chimneys: 1, pennant: "#e8c27a" },
  8: { wall: "#c6b7b0", tim: "#24425f", stone: ["#c0b0ab", "#d0c1ba", "#ab9c9c"], roof: ["#514a58", "#5f5766", "#463f4d", "#6d6473", "#574f60"], tile: [0.66, 0.62], scale: 1, rough: 0.025, h: 6.3, ridge: 0.1, door: 1, dormers: 4, round: 1, caps: "#24425f", chimneys: 2, pennant: "#a8322c", gold: "#dcb45a" }
};

/** The colour of each tier's roof, for the small island on the sea map. */
export const ROOF = Object.fromEntries(Object.entries(LOOK).map(([t, { roof }]) => [t, roof[0]]));

/** And its walls and chimneys. */
export const WALL = Object.fromEntries(Object.entries(LOOK).map(([t, { wall }]) => [t, wall]));
export const CHIMNEYS = Object.fromEntries(Object.entries(LOOK).map(([t, { chimneys = 0 }]) => [t, chimneys]));

/** The same crooked tiles every time a house is drawn. */
function dice(seed) {
  let a = seed * 7919 + 1;
  return () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646;
}
const V = (x, y, z) => new T.Vector3(x, y, z);

// ---- shapes out of coloured triangles

/** Collects triangles with a colour each. */
function sheet() {
  const at = [];
  const paint = [];
  const c = new T.Color();
  const side = V();
  const normal = V();
  const tri = (p, q, r, color, dim) => {
    c.set(color).multiplyScalar(dim);
    for (const v of [p, q, r]) {
      at.push(v.x, v.y, v.z);
      paint.push(c.r, c.g, c.b);
    }
  };
  return {
    /** Four corners in order, seen from where `out` points to. */
    quad(p, q, r, s, color, out, dim = 1) {
      normal.subVectors(q, p).cross(side.subVectors(r, p));
      if (normal.dot(out) < 0) [q, s] = [s, q];
      tri(p, q, r, color, dim);
      tri(p, r, s, color, dim);
    },
    mesh() {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(at, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(paint, 3));
      return mesh(keep(g), PAINT);
    }
  };
}

/** Lays tiles on a face: a and b its lower corners, c and d the upper ones (above b and a). */
function lay(out, [a, b, c, d], look, roll) {
  const n = b.clone().sub(a).cross(d.clone().add(c).multiplyScalar(0.5).sub(a)).normalize();
  if (n.y < 0) n.negate();
  const [tw, tl] = look.tile;
  const left = (v) => a.clone().lerp(d, v);
  const right = (v) => b.clone().lerp(c, v);
  const rows = Math.max(1, Math.round(left(1).distanceTo(a) / tl));
  out.quad(...[a, b, c, d].map((p) => p.clone().addScaledVector(n, -0.05)), look.roof[0], n, 0.55);
  for (let r = 0; r < rows; r++) {
    const [low, high] = [r / rows, Math.min(1, (r + 1.3) / rows)];
    const [l0, r0, l1, r1] = [left(low), right(low), left(high), right(high)];
    const count = Math.max(1, Math.round(l0.distanceTo(r0) / tw));
    const shift = r % 2 ? 0.5 : 0;
    for (let k = -shift; k < count; k++) {
      const [u0, u1] = [Math.max(0, k / count), Math.min(1, (k + 1) / count)];
      if (u1 - u0 < 0.2 / count) continue;
      const up = 0.13 + roll() * look.rough;
      const down = (roll() - 0.5) * look.rough;
      const color = look.roof[roll() < 0.035 ? look.roof.length - 1 : Math.floor(roll() * (look.roof.length - 1))];
      const dim = 0.88 + roll() * 0.24;
      const on = (from, to, u, lift) => from.clone().lerp(to, u).addScaledVector(n, lift);
      const slope = l1.clone().sub(l0).normalize().multiplyScalar(down);
      const [p, q] = [on(l0, r0, u0, up).add(slope), on(l0, r0, u1, up + down * 0.5).add(slope)];
      const [s, e] = [on(l1, r1, u1, 0.02), on(l1, r1, u0, 0.02)];
      if (!look.scale) {
        out.quad(p, q, s, e, color, n, dim);
        out.quad(on(l0, r0, u0, 0), on(l0, r0, u1, 0), q, p, color, a.clone().add(b).setY(0), dim * 0.7); // its thickness
        continue;
      }
      // cut at the lower corners, so a row looks like scales
      const [pu, qu] = [p.clone().lerp(e, 0.32), q.clone().lerp(s, 0.32)];
      out.quad(pu, qu, s, e, color, n, dim);
      out.quad(p.clone().lerp(q, 0.28), p.clone().lerp(q, 0.72), qu, pu, color, n, dim * 1.06);
    }
  }
}

/** A beam from one point to another. */
function beam(a, b, thick, color) {
  const m = mesh(gBox(1, 1, 1), mat(color), ...a.clone().lerp(b, 0.5).toArray());
  m.scale.set(thick, thick, a.distanceTo(b));
  m.lookAt(b.clone());
  return m;
}

const kept = {};
/** The big roof over w × d: four sides that swing out at the eaves. Its lower edge lies at 0. */
function roofOf(t, w, d) {
  const look = LOOK[t];
  if (kept[t]) return kept[t].clone();
  if (look.gable) return (kept[t] = gabled(t, w, d)).clone();
  const out = sheet();
  const roll = dice(t);
  const over = 0.75;
  const [x0, z0] = [w / 2 + over, d / 2 + over];
  const [x1, z1] = [x0 * 0.66 + (w * look.ridge) / 6, z0 * 0.62];
  const [y0, y1, top, r] = [-0.35, look.h * 0.29, look.h, (w * look.ridge) / 2];
  const ring = (x, y, z) => [V(-x, y, z), V(x, y, z), V(x, y, -z), V(-x, y, -z)];
  const [low, mid] = [ring(x0, y0, z0), ring(x1, y1, z1)];
  const tops = [V(-r, top, 0), V(r, top, 0), V(r, top, 0), V(-r, top, 0)];
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    lay(out, [low[k], low[j], mid[j], mid[k]], look, roll);
    lay(out, [mid[k], mid[j], tops[j], tops[k]], look, roll);
  }
  const g = new T.Group();
  g.add(out.mesh());
  const cap = look.caps ?? look.tim;
  for (let k = 0; k < 4; k++) g.add(beam(low[k].clone().setY(y0 + 0.12), mid[k].clone().setY(y1 + 0.12), 0.26, cap), beam(mid[k].clone().setY(y1 + 0.12), tops[k].clone().setY(top + 0.1), 0.24, cap));
  if (r > 0.6) g.add(beam(V(-r - 0.25, top + 0.12, 0), V(r + 0.25, top + 0.12, 0), 0.32, cap));
  kept[t] = g;
  return g.clone();
}
/** A roof with gables: over the door, or two that cross. The timber sticks out at its ends. */
function gabled(t, w, d) {
  const look = LOOK[t];
  const out = sheet();
  const roll = dice(t);
  const g = new T.Group();
  const top = look.h;
  // along z first (the gable over the door), then the same turned by a quarter
  [[w, d, 0], [d, w, Math.PI / 2]].slice(0, look.gable).forEach(([wide, deep, turn], k) => {
    const at = (x, y, z) => V(x, y, z).applyAxisAngle(V(0, 1, 0), turn);
    const [hx, hz, hy, end] = [wide / 2 + 0.85, wide * 0.3, top * 0.4, deep / 2 + 0.75];
    const peak = top - k * 0.25;
    for (const s of [-1, 1]) {
      lay(out, [at(s * hx, -0.45, s * end), at(s * hx, -0.45, -s * end), at(s * hz, hy, -s * end), at(s * hz, hy, s * end)], look, roll);
      lay(out, [at(s * hz, hy, s * end), at(s * hz, hy, -s * end), at(0, peak, -s * end), at(0, peak, s * end)], look, roll);
      // the face of the gable, its beams and its window
      const face = at(0, 0, s);
      const z = s * (deep / 2 + 0.1);
      out.quad(at(-wide / 2, -0.2, z), at(wide / 2, -0.2, z), at(hz - 0.1, hy, z), at(-hz + 0.1, hy, z), look.wall, face);
      out.quad(at(-hz + 0.1, hy, z), at(hz - 0.1, hy, z), at(0, peak - 0.1, z), at(0, peak - 0.1, z), look.wall, face);
      const f = s * (deep / 2 + 0.72);
      for (const x of [-1, 1]) g.add(beam(at(x * (hx + 0.1), -0.5, f), at(x * hz, hy + 0.12, f), 0.34, look.tim), beam(at(x * hz, hy + 0.12, f), at(-x * 0.35, peak + 0.42, f), 0.32, look.tim));
      g.add(beam(at(-hz, hy - 0.1, z + s * 0.12), at(hz, hy - 0.1, z + s * 0.12), 0.3, look.tim), beam(at(0, -0.1, z + s * 0.1), at(0, peak - 0.2, z + s * 0.1), 0.26, look.tim));
      for (const x of [-1, 1]) {
        g.add(beam(at(x * wide * 0.3, 0, z + s * 0.1), at(x * 0.1, hy, z + s * 0.1), 0.2, look.tim));
        const pane = mesh(gCyl(0.36, 0.36, 0.12, 10), winMat, ...at(x * 0.75, hy + 0.55, z + s * 0.06).toArray(), false);
        pane.rotation.set(Math.PI / 2, 0, turn ? Math.PI / 2 : 0);
        if (t > 4) g.add(pane);
      }
    }
    g.add(beam(at(0, peak + 0.1, -end - 0.25), at(0, peak + 0.1, end + 0.25), 0.3, look.tim));
  });
  g.add(out.mesh());
  return g;
}
/** A little roof with a window under it, looking out of the big one; it points to +z. */
function dormer(t, wide) {
  const look = LOOK[t];
  const key = `d${t},${wide}`;
  if (!kept[key]) {
    const g = new T.Group();
    const out = sheet();
    const roll = dice(t + 40);
    const [hw, h, back, front] = [wide / 2 + 0.35, wide * 0.62, -2.6, 0.45];
    lay(out, [V(-hw, 0, back), V(-hw, 0, front), V(0, h, front), V(0, h, back)], look, roll);
    lay(out, [V(hw, 0, front), V(hw, 0, back), V(0, h, back), V(0, h, front)], look, roll);
    const face = V(0, 0, 1);
    out.quad(V(-wide / 2, -0.95, 0), V(wide / 2, -0.95, 0), V(wide / 2, 0.1, 0), V(-wide / 2, 0.1, 0), look.wall, face);
    out.quad(V(-wide / 2, 0.1, 0), V(wide / 2, 0.1, 0), V(0, h - 0.1, 0), V(0, h - 0.1, 0), look.wall, face);
    for (const s of [-1, 1]) out.quad(V((s * wide) / 2, -0.95, 0), V((s * wide) / 2, -0.95, back), V((s * wide) / 2, 0.1, back), V((s * wide) / 2, 0.1, 0), look.wall, V(s, 0, 0), 0.85);
    g.add(out.mesh());
    for (const s of [-1, 1]) g.add(beam(V(s * (hw + 0.12), -0.02, front + 0.02), V(0, h + 0.16, front + 0.02), 0.2, look.tim), box(0.2, 1.1, 0.2, look.tim, (s * wide) / 2, -0.45, 0.04));
    g.add(box(wide + 0.3, 0.2, 0.2, look.tim, 0, -0.95, 0.06));
    if (look.round) {
      const rim = mesh(gCyl(0.56, 0.56, 0.14, 14), mat(look.gold ?? look.tim), 0, -0.05, 0.05);
      const pane = mesh(gCyl(0.42, 0.42, 0.18, 14), winMat, 0, -0.05, 0.06, false);
      rim.rotation.x = pane.rotation.x = Math.PI / 2;
      g.add(rim, pane, box(0.86, 0.07, 0.06, look.tim, 0, -0.05, 0.17), box(0.07, 0.86, 0.06, look.tim, 0, -0.05, 0.17));
    } else g.add(mesh(gBox(0.8, 0.72, 0.12), winMat, 0, -0.32, 0.04, false), box(0.08, 0.72, 0.06, look.tim, 0, -0.32, 0.12));
    kept[key] = g;
  }
  return kept[key].clone();
}

// ---- the walls

/** One wall of the ground floor that can drop; +z of the group points outside. Its inside is the room's. */
function wallOf(len, h, look, inn, ry, x, z) {
  const g = new T.Group();
  g.position.set(x, 0.8, z);
  g.rotation.y = ry;
  const b = new T.Group();
  b.add(box(len, h, 0.16, look.wall, 0, h / 2, 0.08), box(len, h, 0.12, inn, 0, h / 2, -0.06));
  b.add(box(len - 0.1, 0.22, 0.1, "#6b4526", 0, 0.11, -0.16), box(len - 0.1, 0.24, 0.12, "#5a3a26", 0, h - 0.12, -0.16));
  for (const s of [-0.26, 0.26]) b.add(box(0.2, h, 0.1, "#5a3a26", len * s, h / 2, -0.16));
  b.add(box(1.5, 1.35, 0.08, "#5a3a26", 0, h * 0.56, -0.15), box(1.24, 1.1, 0.1, mat("#fbe3ad", { emissive: "#8a6a2c" }), 0, h * 0.56, -0.16), box(0.09, 1.1, 0.12, "#5a3a26", 0, h * 0.56, -0.17));
  const dec = new T.Group();
  g.add(b, dec);
  bake(b);
  g.userData = { b, dec, n: V(Math.sin(ry), 0, Math.cos(ry)), c: 0, h };
  return g;
}
/** What covers the outside of a wall: boards, stones, timber. */
function clad(dec, len, h, look, roll) {
  const pick = (list) => list[Math.floor(roll() * list.length)];
  if (look.boards) {
    const n = Math.round(len / 0.62);
    for (let k = 0; k < n; k++) dec.add(box(len / n - 0.05, h * (0.95 + roll() * 0.07), 0.1 + roll() * 0.06, pick(look.boards), -len / 2 + ((k + 0.5) * len) / n, h * 0.49, 0.2));
    for (const y of [0.18, 0.82]) dec.add(box(len, 0.2, 0.14, look.tim, 0, h * y, 0.3));
  }
  if (look.stone) {
    const high = look.brace ? h * 0.42 : h * 0.96;
    const rows = Math.round(high / 0.46);
    for (let r = 0; r < rows; r++) {
      let x = -len / 2;
      while (x < len / 2 - 0.05) {
        const wide = Math.min(len / 2 - x, 0.6 + roll() * 0.7);
        dec.add(box(wide - 0.06, high / rows - 0.06, 0.12 + roll() * 0.08, pick(look.stone), x + wide / 2, ((r + 0.5) * high) / rows, 0.2));
        x += wide;
      }
    }
  }
  if (look.brace) {
    const from = look.stone ? h * 0.42 : 0;
    dec.add(box(len, 0.24, 0.2, look.tim, 0, from + 0.12, 0.22), box(len, 0.24, 0.2, look.tim, 0, h - 0.12, 0.22));
    for (const s of [-0.24, 0.24]) dec.add(box(0.24, h - from, 0.2, look.tim, len * s, (h + from) / 2, 0.22));
    for (const s of [-1, 1]) dec.add(beam(V(s * len * 0.46, from + 0.25, 0.22), V(s * len * 0.27, h - 0.25, 0.22), 0.18, look.tim));
  }
}
function windowAt(dec, x, y, look) {
  dec.add(mesh(gBox(0.92, 0.98, 0.14), winMat, x, y, 0.3, false), box(1.16, 0.16, 0.22, look.tim, x, y + 0.56, 0.3), box(1.2, 0.18, 0.3, look.tim, x, y - 0.58, 0.32));
  for (const s of [-0.54, 0, 0.54]) dec.add(box(s ? 0.14 : 0.07, 1.1, 0.2, look.tim, x + s, y, 0.32));
}
/** The arched door with its iron, and the round step of stones in front of it. */
function doorAt(g, dec, x, depth, look, roll) {
  dec.add(box(1.7, 2.1, 0.18, "#3f281e", x, 1.05, 0.3));
  const arch = mesh(gCyl(0.85, 0.85, 0.18, 14), mat("#3f281e"), x, 2.1, 0.3);
  const frame = mesh(gCyl(1.08, 1.08, 0.14, 14), mat(look.tim), x, 2.1, 0.24);
  arch.rotation.x = frame.rotation.x = Math.PI / 2;
  dec.add(frame, arch);
  for (const s of [-0.97, 0.97]) dec.add(box(0.24, 2.15, 0.3, look.tim, x + s, 1.05, 0.3));
  for (const y of [0.55, 1.75]) dec.add(box(1.5, 0.13, 0.08, look.gold ?? "#aab0bb", x, y, 0.42));
  dec.add(ball(0.1, look.gold ?? "#c9ced8", x + 0.55, 1.15, 0.45, 1));
  g.add(mesh(gCyl(1.35, 1.45, 0.5, 14), mat("#a4958f"), x, 0.45, depth + 0.75));
  for (let k = 0; k < 9; k++) {
    const a = (k / 8) * Math.PI;
    const stone = box(0.62, 0.42, 0.5, roll() < 0.5 ? "#b5a69e" : "#978a87", x + Math.cos(a) * 1.65, 0.3, depth + 0.75 + Math.sin(a) * 1.5);
    stone.rotation.y = -a + Math.PI / 2;
    g.add(stone);
  }
}

// ---- around the house

function lantern(g, x, y, z, frame, reach = 0.5) {
  g.add(box(0.12, 0.12, reach, frame, x, y + 0.42, z - reach / 2), box(0.34, 0.1, 0.34, "#5b6d8c", x, y + 0.28, z), box(0.34, 0.08, 0.34, "#5b6d8c", x, y - 0.26, z));
  const flame = ball(0.17, mat("#ffe2a0", { emissive: "#ffb347" }), x, y, z);
  const glow = new T.Sprite(glowMat());
  glow.scale.set(4.4, 4.4, 1);
  glow.position.copy(flame.position);
  g.add(flame, glow);
  LANT.push(glow);
}
function barrel(g, x, z, s = 1) {
  g.add(mesh(gCyl(0.42 * s, 0.38 * s, 0.95 * s, 10), mat("#6f4a35"), x, 0.48 * s, z));
  for (const y of [0.2, 0.74]) g.add(mesh(gCyl(0.44 * s, 0.44 * s, 0.1 * s, 10), mat("#8791a0"), x, y * s, z));
}
/** Leaves that climb up a wall. */
function ivy(g, x, z, color, roll, high = 2.4) {
  for (let k = 0; k < 11; k++) {
    const y = roll() * high;
    const leaf = ball(0.16 + roll() * 0.14, color, x + (roll() - 0.5) * 0.9, y, z + (roll() - 0.5) * 0.4);
    leaf.scale.y = 0.6;
    g.add(leaf);
  }
}
function smoke(at, parent) {
  const sp = new T.Group();
  sp.position.copy(at);
  sp.userData.puffs = [];
  for (let k = 0; k < 6; k++) {
    const puff = new T.Sprite(new T.SpriteMaterial({ map: softTex, color: "#d9d4cc", transparent: true, depthWrite: false, opacity: 0 }));
    puff.userData.ph = k / 6;
    sp.add(puff);
    sp.userData.puffs.push(puff);
  }
  parent.add(sp);
  CHIM.push(sp);
}
function chimney(shell, x, base, z, high, look, star) {
  shell.add(box(1.15, high, 1.15, look.stone[0], x, base + high / 2, z), box(1.35, 0.3, 1.35, look.stone[1], x, base + high * 0.66, z));
  if (star) shell.add(mesh(gCyl(0.98, 0.86, 0.34, 8), mat("#efe6dc"), x, base + high + 0.1, z), mesh(gCyl(0.5, 0.5, 0.1, 5), mat("#8a7f86"), x, base + high + 0.3, z));
  else {
    shell.add(box(0.2, 0.5, 1.1, look.stone[2], x - 0.45, base + high + 0.25, z), box(0.2, 0.5, 1.1, look.stone[2], x + 0.45, base + high + 0.25, z));
    const cap = box(1.6, 0.16, 1.4, "#3f4750", x, base + high + 0.6, z);
    cap.rotation.z = 0.12;
    shell.add(cap);
  }
  smoke(V(x, base + high + 0.7, z), shell);
}
/** The pennant on top of the roof; it moves with the island's other flags. */
function pennant(shell, y, look) {
  shell.add(mesh(gCyl(0.09, 0.12, 2.4, 6), mat(look.tim), 0, y + 1, 0), mesh(gCone(0.2, 0.7, 6), mat(look.gold ?? "#d9dde2"), 0, y + 2.5, 0));
  const g = new T.Group();
  g.position.set(0, y + 1.75, 0);
  const out = sheet();
  for (const s of [1, -1]) {
    out.quad(V(0.08, 0.36, 0), V(0.08, -0.36, 0), V(2.5, -0.05, 0), V(2.5, 0.05, 0), look.pennant, V(0, 0, s));
    out.quad(V(0.08, 0.44, 0), V(0.08, 0.34, 0), V(2.5, 0.03, 0), V(2.55, 0.1, 0), look.gold ?? "#fff2d2", V(0, 0, s));
  }
  g.add(out.mesh());
  shell.add(g);
  FLAGS.push(g);
}

/** The tent: cloth over two poles, its edge tied to pegs, an open flap in front. */
function tent(g, shell, walls, w, d) {
  const look = LOOK[2];
  if (!kept[2]) {
    const roll = dice(2);
    const out = sheet();
    const cover = new T.Group();
    const [nu, nv] = [10, 5];
    const cloth = ["#8d6260", "#875c5b", "#946865"];
    // the ridge hangs through between the poles, the edge between the ties
    const at = (u, v) => {
      const side = Math.abs(v);
      return V(u * (w / 2 + 0.35 + side * side * 0.75), 2.35 + (1 - side) ** 1.35 * (3 + 0.75 * u * u) - side * (1 - u * u) * 0.12 + side * u * u * 0.3, v * (d / 2 + 0.95 + side * u * u * 0.35));
    };
    for (let i = 0; i < nu; i++)
      for (let j = -nv; j < nv; j++) {
        const [u0, u1, v0, v1] = [(2 * i) / nu - 1, (2 * (i + 1)) / nu - 1, j / nv, (j + 1) / nv];
        const patch = (j === 1 && (i === 6 || i === 7)) || (i === 2 && j === -3);
        const p = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
        out.quad(...p, patch ? "#ad8472" : cloth[(i + (j < 0 ? 1 : 0)) % 3], V(0, 1, (v0 + v1) * 0.4), 0.95 + roll() * 0.08);
        out.quad(...p, "#5a3d3c", V(0, -1, 0));
      }
    // the two ends under the ridge
    for (const s of [-1, 1])
      for (let j = -nv; j < nv; j++) {
        const [p, q] = [at(s, j / nv), at(s, (j + 1) / nv)];
        const foot = (v) => V(s * (w / 2 + 0.1), 1.9, Math.max(-d / 2, Math.min(d / 2, v.z)));
        out.quad(p, q, foot(q), foot(p), cloth[(j + 10) % 3], V(s, 0, 0), 0.8);
      }
    cover.add(out.mesh());
    for (const u of [-1, 0, 1])
      for (const v of [-1, 1]) {
        const tie = at(u, v);
        const peg = V(tie.x + u * 0.9, -0.75, tie.z + v * 0.9);
        cover.add(beam(tie, peg, 0.05, "#d8c7a4"), ball(0.17, "#b9a3a0", ...tie.toArray()), ball(0.3, "#8d8583", ...peg.toArray()));
      }
    for (const u of [-1, 1]) {
      const tip = at(u, 0);
      cover.add(beam(V(tip.x, 0, 0), V(tip.x, tip.y + 0.7, 0), 0.2, look.tim), ball(0.2, "#c9b7a0", tip.x, tip.y + 0.75, 0));
    }
    kept[2] = cover;
  }
  const cover = kept[2].clone();
  cover.position.y = 0.8;
  shell.add(cover);
  walls.forEach(({ userData: { dec, h } }, k) => {
    const len = k % 2 ? d : w;
    for (let i = 0; i < 6; i++) dec.add(box(0.07, h - 0.1, 0.12, "#6d4847", -len / 2 + ((i + 0.5) * len) / 6, h / 2, 0.18)); // folds
    if (!k) {
      dec.add(box(1.7, h - 0.1, 0.12, "#2f211f", -w * 0.24, h / 2, 0.2));
      for (const s of [-1, 1]) dec.add(beam(V(-w * 0.24 + s * 1.1, 0, 0.35), V(-w * 0.24 + s * 0.75, h, 0.3), 0.36, "#946865"));
    }
  });
  g.add(box(1, 0.7, 0.8, "#7a5a40", w * 0.32, 0.55, d / 2 + 1), box(0.7, 0.5, 0.6, "#8d6b4c", w * 0.3, 1.15, d / 2 + 1));
}
/** The canvas over the front of the shack. */
function awning(shell, w, d, y) {
  const out = sheet();
  const at = (u, v) => V(w * 0.02 + u * w * 0.46, y - 0.1 - v * 1.15 + Math.sin(v * Math.PI) * -0.3 + Math.sin(u * Math.PI) * -0.12, d / 2 + 0.3 + v * 2.2);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) for (const s of [1, -1]) out.quad(at(i / 5, j / 4), at((i + 1) / 5, j / 4), at((i + 1) / 5, (j + 1) / 4), at(i / 5, (j + 1) / 4), (i * 3 + j) % 7 === 0 ? "#c3a58c" : "#d9c6ae", V(0, s, 0), s > 0 ? 1 - ((i + j) % 2) * 0.05 : 0.6);
  shell.add(out.mesh());
  for (const u of [0, 1]) {
    const tip = at(u, 1);
    shell.add(beam(V(tip.x, 0, tip.z + 0.1), V(tip.x, tip.y + 0.5, tip.z), 0.16, LOOK[3].tim));
  }
}

/** A house as tall as its tier, for a spot of 13 × 13; p.t is the tier (2 to 8). */
export function house(p) {
  const t = Math.min(8, Math.max(2, p.t));
  const look = LOOK[t];
  const roll = dice(t + 9);
  const g = new T.Group();
  const shell = new T.Group();
  const f = 0.86 + t * 0.02;
  const [w, d, h1] = [9.2 * f, 8.8 * f, t === 2 ? 2.1 : 2.75 * f + 0.2];
  const eave = 0.8 + h1;
  g.add(box(w + 0.7, 0.8, d + 0.7, t < 4 ? "#7a6250" : "#8f8477", 0, 0.4, 0));
  const walls = [
    wallOf(w, h1, look, "#d9cbb0", 0, 0, d / 2),
    wallOf(d, h1, look, "#cfc0a4", Math.PI / 2, w / 2, 0),
    wallOf(w, h1, look, "#d9cbb0", Math.PI, 0, -d / 2),
    wallOf(d, h1, look, "#cfc0a4", -Math.PI / 2, -w / 2, 0)
  ];
  walls.forEach((x, k) => {
    g.add(x);
    if (t === 2) return;
    const { dec } = x.userData;
    clad(dec, k % 2 ? d : w, h1, look, roll);
    if (k % 2) for (const s of [-0.13, 0.13]) windowAt(dec, d * s * 1.7, h1 * 0.6, look);
  });
  const posts = [
    [-1, -1, 2, 3],
    [1, -1, 2, 1],
    [-1, 1, 0, 3],
    [1, 1, 0, 1]
  ].map(([a, b, i, j]) => {
    const q = new T.Group();
    q.position.set(a * (w / 2 + 0.12), 0.8, b * (d / 2 + 0.12));
    if (t > 2) q.add(box(0.5, h1, 0.5, look.tim, 0, h1 / 2, 0));
    if (t > 4) q.add(box(0.72, 0.5, 0.72, look.stone?.[1] ?? "#8f8477", 0, 0.05, 0), box(0.66, 0.3, 0.66, look.tim, 0, h1 - 0.12, 0));
    q.userData = [i, j];
    g.add(q);
    return q;
  });
  if (t === 2) tent(g, shell, walls, w, d);
  else {
    const doorX = -w * 0.24;
    const front = walls[0].userData.dec;
    if (look.door) doorAt(g, front, doorX, d / 2, look, roll);
    else front.add(box(1.5, 2.2, 0.14, "#4a3224", doorX, 1.1, 0.32), box(1.5, 0.14, 0.1, "#9a8f86", doorX, 0.6, 0.42), box(1.5, 0.14, 0.1, "#9a8f86", doorX, 1.7, 0.42));
    if (!look.bay) windowAt(front, w * 0.24, h1 * 0.58, look);
    const roof = roofOf(t, w, d);
    roof.position.y = eave + 0.3;
    shell.add(roof);
    // the beams the roof lies on, crossed at the corners
    for (const s of [-1, 1]) shell.add(box(w + 1.9, 0.36, 0.36, look.tim, 0, eave + 0.05, s * (d / 2 + 0.2)), box(0.36, 0.36, d + 1.9, look.tim, s * (w / 2 + 0.2), eave - 0.1, 0));
    [[0, 1], [0, -1], [1, 0], [-1, 0]].slice(0, look.dormers ?? 0).forEach(([x, z]) => {
      const m = dormer(t, look.round ? 2.5 : 2.3);
      m.position.set(x * (w / 2 - 0.35), eave + 1.55, z * (d / 2 - 0.35));
      m.rotation.y = Math.atan2(x, z);
      shell.add(m);
    });
    if (look.chimneys) chimney(shell, w * 0.24, eave + 1.2, -d * 0.22, look.h * 0.78, look, look.chimneys > 1);
    if (look.chimneys > 1) chimney(shell, -w * 0.3, eave + 1, d * 0.12, look.h * 0.5, look, true);
    if (look.pennant) pennant(shell, eave + 0.3 + look.h, look);
    if (t === 3) awning(shell, w, d, eave);
    if (look.bay) {
      // the little annex at the front corner, its roof made of the same tiles
      const out = sheet();
      const [bx, bz, r, y] = [w * 0.27, d / 2 + 0.2, 1.75, eave - 0.55];
      const ring = [...Array(5)].map((_, k) => V(bx + Math.cos((k / 4) * Math.PI) * r * 1.25, y, bz + Math.sin((k / 4) * Math.PI) * r * 1.1));
      const tip = V(bx, y + 1.9, bz - 0.35);
      for (let k = 0; k < 4; k++) lay(out, [ring[k + 1], ring[k], tip, tip], look, roll);
      shell.add(out.mesh());
      const bay = mesh(gCyl(r * 0.92, r * 0.92, h1 - 0.5, 8), mat(look.wall), bx, 0.8 + (h1 - 0.5) / 2, bz - 0.1);
      g.add(bay);
      for (let k = 1; k < 4; k++) {
        const a = (k / 4) * Math.PI;
        g.add(box(0.2, h1 - 0.4, 0.2, look.tim, bx + Math.cos(a + 0.39) * r * 0.95, 0.8 + (h1 - 0.4) / 2, bz - 0.1 + Math.sin(a + 0.39) * r * 0.95));
        const pane = mesh(gBox(0.72, 0.86, 0.12), winMat, bx + Math.cos(a) * r * 0.87, 0.8 + h1 * 0.5, bz - 0.1 + Math.sin(a) * r * 0.87, false);
        pane.rotation.y = Math.PI / 2 - a;
        g.add(pane);
      }
      for (let k = 0; k < 6; k++) shell.add(ball(0.17, k % 3 ? "#6f9a4a" : "#d9554a", bx - 0.75 + k * 0.3, eave + 0.75, bz + 0.55));
    }
    barrel(g, doorX + 1.7, d / 2 + 0.75);
    if (t > 4) barrel(g, w / 2 + 0.85, -d * 0.15, 1.1);
    if (t < 5) g.add(box(0.95, 0.75, 0.8, "#7f5d42", w / 2 + 0.9, 0.38, d * 0.2), box(0.7, 0.55, 0.65, "#92704f", w / 2 + 0.9, 1.02, d * 0.2));
    // what hangs on a wall goes with it when it drops
    if (t > 4) ivy(walls[1].userData.dec, -d * 0.36, 0.35, t === 8 ? "#5f9fd6" : "#5f97a0", roll);
    if (t === 8) ivy(walls[3].userData.dec, -d * 0.2, 0.35, "#5f9fd6", roll, 1.8);
    lantern(front, doorX - 1.5, 1.8, 0.75, look.tim);
    if (t > 5) lantern(front, w / 2 + 0.75, 1.8, 0.6, look.tim, 0.7);
  }
  g.add(shell);
  bake(shell, FLAGS);
  for (const x of walls) bake(x.userData.dec);
  bake(g, [shell, ...walls, ...posts]);
  Object.assign(g.userData, { shell, walls, posts, w, d, k: 0, room: null });
  return g;
}
