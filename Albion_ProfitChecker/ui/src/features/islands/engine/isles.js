// The isles around the player's own: the guild's island and those of other players, small and far out.
import * as T from "three";
import { MAPS } from "../core/data.js";
import { S, ui } from "../core/state.js";
import { isles } from "../ui/isles.js";
import { E, POIPICK, ball, bake, box, freeTree, gCyl, hitBox, mat, mesh, prism } from "./base.js";
import { AZIMUTH, homeView, islandFocus } from "./camera.js";
import { groundColors } from "./terrain.js";
import { hW, showsIsland } from "./world.js";

const ROOFS = ["#b4533c", "#3f6f9f", "#7a5aa0", "#4f7d4a"];
const FLAG_COLORS = ["#c0392b", "#3f7fbf", "#8a63b8", "#d0a13a"];
const GUILD_COLOR = "#d6a93f";

function house(x, z, y, ry, roof, s = 1) {
  const h = new T.Group();
  const top = prism(8, 3.4, 6.8, roof);
  top.position.y = 4;
  h.add(box(7, 4, 6, "#e9dccb", 0, 2, 0), box(7.2, 0.7, 6.2, "#8b8176", 0, 0.3, 0), box(1.6, 2.4, 0.2, "#5a3d22", 0, 1.4, 3.05), top);
  h.position.set(x, y, z);
  h.rotation.y = ry;
  h.scale.setScalar(s);
  return h;
}
function banner(x, z, y, color, tall = 10) {
  const g = new T.Group();
  g.add(box(0.4, tall, 0.4, "#5a3a22", 0, tall / 2, 0), box(0.15, 3.2, 4.6, color, 0, tall - 1.8, 2.4));
  g.position.set(x, y, z);
  return g;
}
function trees(g, colors, n, r, y) {
  for (let q = 0; q < n; q++) {
    const a = q * 2.399 + n,
      d = r * (0.62 + 0.3 * ((q * 7) % 5) * 0.25),
      s = 1.9 + (q % 3) * 0.45;
    g.add(mesh(gCyl(0.4, 0.5, 2.6, 5), mat("#7a5232"), Math.cos(a) * d, y + 1.2, Math.sin(a) * d), ball(s, colors[6], Math.cos(a) * d, y + 3.6, Math.sin(a) * d));
  }
}
const FIELD = ["#5e4129", "#6d4c30"];

/** Another player's island: a house, three fields, their flag. */
function smallIsle(k, colors) {
  const g = new T.Group();
  g.add(mesh(gCyl(24, 31, 6, 11), mat(colors.sand), 0, -2.6, 0), mesh(gCyl(19, 23.5, 3, 10), mat(colors.grass), 0, 1.2, 0));
  trees(g, colors, 8, 17, 2.6);
  g.add(house(1, -4, 2.7, k * 1.3, ROOFS[k % ROOFS.length]));
  for (let q = 0; q < 3; q++) g.add(box(5, 0.4, 5, FIELD[q % 2], -7 + q * 6.4, 2.9, 7.5));
  g.add(banner(8, -7, 2.7, FLAG_COLORS[k % FLAG_COLORS.length]));
  return g;
}
/** The guild's island: bigger, a hall with four houses around it, banners and a pier. */
function guildIsle(colors) {
  const g = new T.Group();
  g.add(mesh(gCyl(35, 44, 6, 13), mat(colors.sand), 0, -2.6, 0), mesh(gCyl(29, 34.5, 3.4, 12), mat(colors.grass), 0, 1.3, 0));
  trees(g, colors, 14, 28, 2.9);
  g.add(mesh(gCyl(11, 11.6, 0.5, 14), mat("#a3968a"), 0, 3.1, 0), house(0, 0, 3.2, 0.5, "#8f2f2a", 1.6));
  for (let q = 0; q < 4; q++) {
    const a = q * 1.5708 + 0.9;
    g.add(house(Math.cos(a) * 18, Math.sin(a) * 18, 3, -a, "#8f2f2a", 0.85));
  }
  for (const [x, z] of [[-9, 9], [9, 9], [-9, -9], [9, -9]]) g.add(banner(x, z, 3, GUILD_COLOR, 14));
  g.add(box(5, 0.8, 22, "#7d5f3e", 0, 1.6, 42));
  for (const z of [36, 44, 52]) g.add(box(0.8, 5, 0.8, "#5e4129", -2.6, 0, z), box(0.8, 5, 0.8, "#5e4129", 2.6, 0, z));
  return g;
}

const GUILD_R = 46;
const SMALL_R = 31;
/** Free water around the island for the guild's isle and n small ones, in view of the camera's first look. */
function berths(n) {
  const c = islandFocus(),
    [x0, z0, x1, z1] = MAPS[S.city].box,
    ext = Math.max(x1 - x0, z1 - z0),
    W = E.canvas.clientWidth,
    right = W > 700 ? 1 - 1000 / W : 0.8, // the panel lies there
    top = 1 - (2 * (E.head + 44)) / E.canvas.clientHeight, // and the header there
    home = homeView(),
    cam = E.camera.clone(),
    at = new T.Vector3(),
    out = [];
  cam.position.copy(home.p);
  cam.lookAt(home.t);
  cam.updateMatrixWorld();
  // left, right and middle of the horizon first, then beside the island
  for (const far of [0.72, 0.86, 1, 0.64, 1.14, 0.56])
    for (const turn of [0.5, -0.5, 0.05, 0.8, -0.8, 0.28, -0.24, -0.1, 0.16, -0.36, 1.1, -1.1, 1.5, -1.5, 2, -2]) {
      if (out.length > n) return out;
      const r = out.length ? SMALL_R : GUILD_R;
      const a = AZIMUTH + Math.PI + turn,
        X = c.x + Math.sin(a) * ext * far,
        Z = c.z + Math.cos(a) * ext * far;
      let free = hW(X, Z) < -3.2;
      for (let q = 0; q < 12 && free; q++) free = hW(X + Math.cos(q * 0.524) * (r + 12), Z + Math.sin(q * 0.524) * (r + 12)) < -3;
      if (!free || out.some((o) => Math.hypot(o.X - X, o.Z - Z) < r + o.r + 22)) continue;
      at.set(X, 24, Z).project(cam);
      if (at.x < -0.92 || at.x > right || at.y > top) continue;
      out.push({ X, Z, r });
    }
  return out;
}

let shown = "";
let water = { city: null, at: [] };
/** Puts the isles around the island on screen; does nothing while they are the same. */
export function islesSync() {
  if (!E.world) return;
  const list = ui.visit || !showsIsland() ? [] : isles();
  const key = JSON.stringify([E.built, list]);
  if (E.isles?.parent === E.world && key === shown) return;
  shown = key;
  for (const o of E.isles ? [E.isles, ...E.isles.userData.signs] : []) {
    E.world.remove(o);
    freeTree(o);
  }
  const all = POIPICK.filter((h) => !h.userData.isle);
  POIPICK.length = 0;
  POIPICK.push(...all);
  const g = (E.isles = new T.Group());
  g.userData.signs = [];
  const ground = groundColors(MAPS[S.city].biome);
  const colors = { ...ground, sand: ground[2], grass: ground[0] };
  if (water.city !== E.built) water = { city: E.built, at: berths(4) };
  water.at.slice(0, list.length).forEach(({ X, Z, r }, k) => {
    const d = list[k],
      m = d.poi === "GUILD" ? guildIsle(colors) : smallIsle(k, colors),
      sign = new T.Group();
    m.position.set(X, 0, Z);
    m.rotation.y = d.poi === "GUILD" ? AZIMUTH : k;
    g.add(m);
    const hit = hitBox(r * 1.7, 20, r * 1.7, 6, { ...d, isle: true });
    sign.position.set(X, 0, Z);
    sign.userData = d;
    sign.add(hit);
    POIPICK.push(hit);
    g.userData.signs.push(sign);
    E.world.add(sign);
  });
  bake(g);
  for (const o of g.children) o.castShadow = o.receiveShadow = false;
  E.world.add(g);
}
