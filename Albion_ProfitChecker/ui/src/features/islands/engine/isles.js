// The isles around the player's own: the guild's island and those of other players, far out and in small, each
// with the ground of its city and what really stands on it.
import * as T from "three";
import { MAPS } from "../core/data.js";
import { S, ui } from "../core/state.js";
import { isles } from "../ui/isles.js";
import { E, POIPICK, bake, freeTree, hitBox } from "./base.js";
import { AZIMUTH, homeView, islandFocus } from "./camera.js";
import { wake } from "./index.js";
import { guildModel, isleModel, landOf } from "./mini.js";
import { hW, showsIsland } from "./world.js";

const GUILD_R = 72;
const SMALL_R = 64;
/** Farther away than this an isle is lost in the haze. */
const SEEN = 830;
/** Free water around the island for the guild's isle and n others, in view of the camera's first look; smaller isles where there is little of it. */
function berths(n) {
  let best = [];
  for (const size of [1, 0.88, 0.76, 0.64]) {
    const found = berthsOf(n, size);
    if (found.length > n) return found;
    if (found.length > best.length) best = found;
  }
  return best;
}
function berthsOf(n, size) {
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
      const r = (out.length ? SMALL_R : GUILD_R) * size;
      const a = AZIMUTH + Math.PI + turn,
        X = c.x + Math.sin(a) * ext * far,
        Z = c.z + Math.cos(a) * ext * far;
      let free = hW(X, Z) < -3.2;
      for (let q = 0; q < 12 && free; q++) free = hW(X + Math.cos(q * 0.524) * (r + 12), Z + Math.sin(q * 0.524) * (r + 12)) < -3;
      if (!free || out.some((o) => Math.hypot(o.X - X, o.Z - Z) < r + o.r + 8)) continue;
      if (cam.position.distanceTo(at.set(X, 0, Z)) > SEEN) continue;
      at.set(X, 24, Z).project(cam);
      if (at.x < -0.92 || at.x > right || at.y > top) continue;
      out.push({ X, Z, r });
    }
  return out;
}

let shown = "";
let water = { city: null, at: [] };
/** The model of an isle, `r` wide. */
const modelOf = async (d, r) => (d.isl ? (d.poi === "GUILD" ? guildModel : isleModel)(await landOf(d.isl.c), d.isl, r) : null);
/** Puts the isles around the island on screen; does nothing while they are the same. */
export function islesSync() {
  if (!E.world) return;
  const list = ui.visit || !showsIsland() ? [] : isles();
  const key = JSON.stringify([E.built, list]);
  if (E.isles?.parent === E.world && key === shown) return;
  shown = key;
  if (water.city !== E.built) water = { city: E.built, at: berths(4) };
  void place(E.world, key, list, water.at).catch((error) => console.warn("Islands:", error));
}
/** Builds them aside, then they take the place of the old ones: the sign of an isle is there at once, the isle a moment later. */
async function place(world, key, list, at) {
  for (const o of E.isles ? [E.isles, ...E.isles.userData.signs] : []) {
    o.removeFromParent();
    freeTree(o);
  }
  const others = POIPICK.filter((h) => !h.userData.isle);
  POIPICK.length = 0;
  POIPICK.push(...others);
  const g = (E.isles = new T.Group());
  const berthed = at.slice(0, list.length).map((b, i) => ({ ...b, d: list[i] }));
  g.userData.signs = berthed.map(({ X, Z, r, d }) => {
    const sign = new T.Group();
    const hit = hitBox(r * 1.7, 20, r * 1.7, 6, { ...d, isle: true });
    sign.position.set(X, 0, Z);
    sign.userData = d;
    sign.add(hit);
    POIPICK.push(hit);
    world.add(sign);
    return sign;
  });
  world.add(g);
  for (const { X, Z, r, d } of berthed) {
    const m = await modelOf(d, r).catch(() => null);
    if (key !== shown || E.world !== world) return m && freeTree(m);
    if (!m) continue;
    m.position.set(X, 0, Z);
    bake(m);
    m.traverse((o) => (o.castShadow = o.receiveShadow = false));
    g.add(m);
    wake();
  }
}
