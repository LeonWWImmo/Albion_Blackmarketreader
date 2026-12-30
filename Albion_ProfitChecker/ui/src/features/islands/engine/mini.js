// An island in small, from its own terrain and with what stands on it: for the sea map and for the isles of
// others around the player's own.
import * as T from "three";
import { PLOTS, PSIZE, SEEDS, loadMap } from "../core/data.js";
import { ANI, aniKey } from "./models.js";
import { CHIMNEYS, ROOF, WALL } from "./houses.js";
import { box, clamp, gBox, gCone, gIco, mat, mesh, parse, prism, winMat } from "./base.js";
import { groundColors, groundTypes, paintTerrain } from "./terrain.js";
import { rasterField } from "./world.js";

const lands = new Map();
/** The terrain of a city's island: { m, h (heights), at(x, z), paint, cx, cz (middle of the land), half (its half width) }. Read once. */
export function landOf(city) {
  if (!lands.has(city)) {
    const land = readLand(city);
    land.catch(() => lands.delete(city));
    lands.set(city, land);
  }
  return lands.get(city);
}
async function readLand(city) {
  const m = await loadMap(city);
  const [h, types] = await Promise.all([rasterField(m), groundTypes(m)]);
  const at = (x, z) => h.h[clamp(Math.round(((h.z1 - z) / (h.z1 - h.z0)) * (h.Hh - 1)), 0, h.Hh - 1) * h.W + clamp(Math.round(((x - h.x0) / (h.x1 - h.x0)) * (h.W - 1)), 0, h.W - 1)];
  // the middle of the land, so that the island sits on its spot
  let [ax, bx, az, bz] = [1e9, -1e9, 1e9, -1e9];
  for (let z = h.z0; z < h.z1; z += 5)
    for (let x = h.x0; x < h.x1; x += 5)
      if (at(x, z) > 0.4) {
        ax = Math.min(ax, x);
        bx = Math.max(bx, x);
        az = Math.min(az, z);
        bz = Math.max(bz, z);
      }
  return { m, h, at, paint: paintTerrain(m, types, 1), cx: (ax + bx) / 2, cz: (az + bz) / 2, half: Math.max(bx - ax, bz - az) / 2 };
}

/**
 * The island's ground and trees, `k` times its size and its heights `ky` times; one corner every `step` units.
 * Answers { g, ground, crowns } with the two materials.
 */
export function landModel({ m, h, at, paint, cx, cz }, k, ky, step = 3) {
  const g = new T.Group();
  const nx = Math.ceil((h.x1 - h.x0) / step) + 1;
  const nz = Math.ceil((h.z1 - h.z0) / step) + 1;
  const place = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const high = new Float32Array(nx * nz);
  const index = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = Math.min(h.x1, h.x0 + i * step);
      const z = Math.max(h.z0, h.z1 - j * step);
      const q = j * nx + i;
      high[q] = at(x, z);
      place.set([(x - cx) * k, high[q] * ky, -(z - cz) * k], q * 3);
      uv.set([(x - h.x0) / (h.x1 - h.x0), (z - h.z0) / (h.z1 - h.z0)], q * 2);
    }
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const [b, d, e] = [a + 1, a + nx, a + nx + 1];
      if (Math.max(high[a], high[b], high[d], high[e]) > -2) index.push(a, d, b, b, d, e);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(place, 3));
  geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const map = new T.CanvasTexture(paint);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const ground = new T.MeshLambertMaterial({ map });
  const crowns = new T.MeshLambertMaterial({ flatShading: true, color: groundColors(m.biome)[6] });
  const trees = parse(m.tree).filter(([x, z], i) => i % 2 === 0 && at(x, z) > 1.2);
  const wood = new T.InstancedMesh(gIco(1, 0), crowns, trees.length);
  const M = new T.Matrix4();
  trees.forEach(([x, z, r], i) => {
    const s = clamp(r, 2.6, 4.4) * k * 1.5;
    wood.setMatrixAt(i, M.makeScale(s, s * 1.15, s).setPosition((x - cx) * k, at(x, z) * ky + s * 0.8, -(z - cz) * k));
  });
  wood.castShadow = true;
  g.add(mesh(geo, ground, 0, 0, 0, true), wood);
  return { g, ground, crowns };
}

// ---- what stands on a spot, one unit wide

function houseModel(g, t) {
  g.add(box(0.94, 0.1, 0.94, "#9a8c80", 0, 0.02, 0));
  if (t === 2) return void g.add(prism(0.7, 0.6, 0.8, ROOF[2]));
  const roof = prism(0.92, 0.36 + t * 0.03, 0.9, ROOF[t]);
  roof.position.y = 0.56;
  g.add(box(0.72, 0.5, 0.7, WALL[t], 0, 0.3, 0), box(0.75, 0.05, 0.73, "#4c3029", 0, 0.54, 0), box(0.16, 0.26, 0.03, "#3a2415", 0, 0.2, 0.36), roof);
  for (const x of [-0.22, 0.22]) g.add(box(0.13, 0.15, 0.04, winMat, x, 0.36, 0.36));
  if (t > 4) {
    const gable = prism(0.4, 0.26, 0.92, ROOF[t]);
    gable.rotation.y = Math.PI / 2;
    gable.position.y = 0.6;
    g.add(gable);
  }
  for (let i = 0; i < CHIMNEYS[t]; i++) g.add(box(0.1, 0.42, 0.1, "#8f8790", i ? -0.24 : 0.24, 0.86, -0.16));
}
/** Three rows of what grows there, tall like corn or low like cabbage. */
function fieldModel(g, { k, type }) {
  const { color } = SEEDS.find((s) => s.k === k);
  const tall = k === "WHEAT" || k === "CORN";
  g.add(box(1, 0.16, 1, "#7d5f3e", 0, 0.04, 0));
  for (const x of [-0.3, 0, 0.3]) {
    g.add(box(0.22, 0.08, 0.86, "#5e4129", x, 0.14, 0));
    for (const z of [-0.32, 0, 0.32]) {
      if (tall) g.add(box(0.17, 0.34, 0.2, color, x, 0.34, z));
      else {
        const leaf = mesh(gCone(1, 1, 5), mat(type === "herb" ? "#3f7a3c" : "#4e9a3c"), x, 0.24, z);
        leaf.scale.set(0.12, 0.2, 0.12);
        const fruit = mesh(gIco(1, 0), mat(color), x + 0.03, 0.27, z + 0.06);
        fruit.scale.setScalar(0.085);
        g.add(leaf, fruit);
      }
    }
  }
}
const HERD = [[-0.24, -0.2, 0.4], [0.2, -0.24, 2], [0.04, 0.12, 3.4], [-0.26, 0.26, 5], [0.28, 0.22, 1.2]];
function herdModel(g, { type, k, id }) {
  const pet = type === "kennel";
  const a = (pet ? aniKey(id) : ANI[k]) || ANI.CHICKEN;
  g.add(box(1, 0.16, 1, pet ? "#a5a297" : "#7fb352", 0, 0.04, 0));
  for (const e of [-0.48, 0.48]) for (const [w, d, x, z] of [[1, 0.03, 0, e], [0.03, 1, e, 0]]) for (const y of [0.2, 0.3]) g.add(box(w, 0.035, d, "#a07a4c", x, y, z));
  for (const x of [-0.48, 0.48]) for (const z of [-0.48, 0, 0.48]) g.add(box(0.05, 0.26, 0.05, "#8a6440", x, 0.22, z));
  const s = clamp((a.bird ? a.s : a.l) / 3, 0.34, 1.35);
  for (const [x, z, turn] of HERD.slice(0, a.bird ? 5 : s > 1 ? 2 : 4)) {
    const one = new T.Group();
    one.add(mesh(gBox(1, 0.6, 0.55), mat(a.c), 0, 0.55, 0), mesh(gBox(0.32, 0.36, 0.36), mat(a.h ?? a.c), 0.62, 0.85, 0));
    for (const lx of [-0.34, 0.34]) one.add(mesh(gBox(0.14, 0.3, 0.4), mat(a.h ?? a.c), lx, 0.14, 0));
    one.scale.setScalar(0.27 * s);
    one.rotation.y = turn;
    one.position.set(x, 0.12, z);
    g.add(one);
  }
}
/** A planned spot in small, or null where nothing stands. */
export function spotInSmall(p) {
  if (!p) return null;
  const g = new T.Group();
  if (p.type === "house") houseModel(g, clamp(p.t, 2, 8));
  else if (p.type === "station") houseModel(g, 7);
  else if (p.type === "farm" || p.type === "herb") fieldModel(g, p);
  else herdModel(g, p);
  return g;
}

/** Puts something one unit wide on a farm spot of an isle, a little larger than life. */
function onSpot(g, land, k, [x, z], one, size = 1) {
  one.position.set((x - land.cx) * k, Math.max(0.5, land.at(x, z)) * k * 1.5, -(z - land.cz) * k);
  one.scale.set(1.16, 1.75, 1.16).multiplyScalar(PSIZE.farm * k * size);
  g.add(one);
}
/** A whole island `r` wide around its middle: the ground, the trees and its spots. */
export function isleModel(land, { lv = 6, farm = [] }, r) {
  const k = r / land.half;
  const { g } = landModel(land, k, k * 1.5, 4);
  land.m.plots.farm.slice(0, PLOTS.farm[lv - 1]).forEach((at, i) => {
    const one = spotInSmall(farm[i]);
    if (one) onSpot(g, land, k, at, one);
  });
  return g;
}

// ---- the guild's

const GOLD = "#d6a93f";
/** The guild's hall: a long house with two gables and a tower, banners along its front. */
function hallModel() {
  const g = new T.Group();
  const roof = "#8f2f2a";
  const wall = "#e9dccb";
  const long = prism(0.98, 0.4, 0.58, roof);
  long.position.set(0, 0.6, -0.1);
  g.add(box(1.16, 0.1, 1.06, "#a3968a", 0, 0.03, 0), box(0.86, 0.56, 0.48, wall, 0, 0.32, -0.1), box(0.9, 0.06, 0.52, "#4c3029", 0, 0.58, -0.1), long);
  for (const x of [-0.27, 0.27]) {
    const gable = prism(0.36, 0.32, 0.4, roof);
    gable.position.set(x, 0.6, 0.17);
    g.add(box(0.28, 0.56, 0.32, wall, x, 0.32, 0.17), gable, box(0.1, 0.17, 0.03, winMat, x, 0.42, 0.34));
  }
  const cap = mesh(gCone(1, 1, 4), mat(roof), 0.4, 1.32, -0.32);
  cap.scale.set(0.23, 0.4, 0.23);
  cap.rotation.y = Math.PI / 4;
  g.add(box(0.24, 1.1, 0.24, "#cfc4b4", 0.4, 0.58, -0.32), cap, box(0.18, 0.3, 0.04, "#3a2415", 0, 0.22, 0.16));
  for (const x of [-0.5, 0.5]) g.add(flag(x, 0.44, 1.25));
  return g;
}
function flag(x, z, tall) {
  const g = new T.Group();
  g.add(box(0.035, tall, 0.035, "#5a3a22", 0, tall / 2, 0), box(0.2, 0.34, 0.02, GOLD, 0.11, tall - 0.2, 0));
  g.position.set(x, 0, z);
  return g;
}
/** Up to four chests in front of a house. */
function chestsModel(g, n) {
  for (let i = 0; i < Math.min(4, n); i++) {
    const x = (i - (Math.min(4, n) - 1) / 2) * 0.21;
    g.add(box(0.16, 0.1, 0.11, "#7a4a22", x, 0.12, 0.5), box(0.17, 0.05, 0.12, "#a8702f", x, 0.19, 0.5), box(0.03, 0.05, 0.01, GOLD, x, 0.15, 0.56));
  }
}
/** The guild's island: its hall on the free spot nearest to the middle, its houses with their chests, a flag at each. */
export function guildModel(land, isl, r) {
  const k = r / land.half;
  const { g } = landModel(land, k, k * 1.5, 4);
  const spots = land.m.plots.farm.slice(0, PLOTS.farm[5]);
  const far = ([x, z]) => Math.hypot(x - land.cx, z - land.cz);
  const free = spots.filter((_, i) => !isl.farm[i]).sort((a, b) => far(a) - far(b));
  if (free[0]) onSpot(g, land, k, free[0], hallModel(), 1.3);
  spots.forEach((at, i) => {
    const one = spotInSmall(isl.farm[i]);
    if (!one) return;
    chestsModel(one, isl.farm[i].chests ?? 0);
    one.add(flag(-0.42, 0.42, 0.85));
    onSpot(g, land, k, at, one);
  });
  return g;
}
