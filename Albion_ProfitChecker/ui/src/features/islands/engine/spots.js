// The 16 farm spots and the stations, built from the plan.
import * as T from "three";
import { spotIcon } from "../core/calc.js";
import { LIVE, PSIZE, SEEDS } from "../core/data.js";
import { icon } from "../core/format.js";
import { canEdit } from "../core/guild.js";
import { P, S, inGuild, mapKey, mapOf, pos, ui, unlocked } from "../core/state.js";
import { islandReady, selectSpot } from "../ui/app.js";
import { houseName } from "../ui/guild.js";
import { heatOf } from "../ui/view.js";
import { CHIM, E, FLAGS, GC, INN, LANT, PICK, SP, bake, box, freeTree, gBox, hitBox, keep, mat, mesh, prism, rnd } from "./base.js";
import { DS, flyHouse, flyTo } from "./camera.js";
import { bankPile, popIn, rankStand } from "./effects.js";
import { hallBuild } from "./hall.js";
import { house } from "./houses.js";
import { wake } from "./index.js";
import { islesSync } from "./isles.js";
import { mkLabel } from "./labels.js";
import { ANI, aniKey, animal, fence, laborerFig, plant, station } from "./models.js";
import { dropRoom, treesBack } from "./rooms.js";
import { buildWorld, hAt, wx, wz } from "./world.js";

/** Whether an empty spot asks to be built on: one's own, on the guild's island for its officers. */
const buildable = (kind) => !ui.visit || (kind === "farm" && inGuild() && canEdit());

/** What makes a spot look the way it does; another text builds it again. */
const sig = (kind, i) => JSON.stringify([buildable(kind), P[S.city][kind][i], unlocked(kind, i), E.heat ? heatOf(kind, i, E.heat) : 0, houseName(kind, i)]);

/** The sign over a spot: a plus, a name, its number while coloured, or its picture when it is ready. */
function spotLabel(kind, i, p) {
  const name = p && houseName(kind, i);
  if (name) return mkLabel("ghl", name);
  if (!unlocked(kind, i)) return mkLabel("", "");
  if (!p && !buildable(kind)) return mkLabel("", "");
  if (!p) {
    const e = mkLabel("fr8", '<span class="ms">add</span>');
    e.onclick = () => selectSpot(kind, i);
    return e;
  }
  if (p.type === "station") return mkLabel("", "");
  const h = E.heat && heatOf(kind, i, E.heat);
  if (E.heat === "stored" && !h) return mkLabel("", "");
  if (h?.txt) return mkLabel("hv0", `<span class="hv8 ${E.heat !== "day" || h.t === null ? "" : /^[−-]/.test(h.txt) ? "neg" : "pos"}">${h.txt}</span>`);
  return mkLabel("", `<span class="rd"><img src="${icon(spotIcon(p), 64)}" alt=""></span>`);
}

/** Forgets a spot's model and everything that points at it. */
function dropSpot(o) {
  const hd = o.g.userData.house?.userData;
  if (hd?.trees) treesBack(hd);
  if (hd) dropRoom(o);
  E.spots.remove(o.g);
  o.lab.remove();
  PICK.splice(PICK.indexOf(o.hit), 1);
  o.g.traverse((x) => {
    for (const list of [CHIM, FLAGS, LANT]) {
      const i = list.indexOf(x);
      if (i >= 0) list.splice(i, 1);
    }
  });
  freeTree(o.g);
}

/** The frame around a spot of this size, one shape for all of them. */
function outline(s) {
  const key = `outline${s}`;
  if (GC[key]) return GC[key];
  const g = new T.Group(),
    e = s / 2 + 0.7;
  for (const [a, b, w, d] of [
    [0, -e, s + 1.65, 0.25],
    [0, e, s + 1.65, 0.25],
    [-e, 0, 0.25, s + 1.65],
    [e, 0, 0.25, s + 1.65]
  ])
    g.add(box(w, 0.12, d, "#ffffff", a, 0.35, b));
  return (GC[key] = keep(bake(g).children[0].geometry));
}

function makeSpot(kind, i, sg) {
  const g = spotModel(kind, i),
    s = PSIZE[kind],
    hit = hitBox(s + 1, 10, s + 1, 4, { kind, i }),
    line = new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0 }),
    ring = mesh(outline(s), line, 0, 0, 0, false);
  g.add(hit, ring);
  PICK.push(hit);
  E.spots.add(g);
  const p = P[S.city][kind][i],
    [x, z] = pos(S.city, kind, i);
  let y = -9;
  for (const [a, b] of [
    [0, 0],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ])
    y = Math.max(y, hAt(x + a * s * 0.45, z + b * s * 0.45));
  const base = Math.max(y, 0.8) + 0.1;
  g.position.set(wx(x), base, wz(z));
  return { g, sig: sg, kind, i, had: !!p, hit, ring, line, hv: E.heat && p ? heatOf(kind, i, E.heat) : null, lab: spotLabel(kind, i, p), lift: 0, base };
}

/** Brings the 3D island in line with the plan; only what changed is built again. */
export function sync() {
  if (!E.renderer) return;
  // first noted, then awake: wake() comes back here while something is still to be built
  E.dirty = S.tab !== "island";
  wake();
  if (E.dirty) return;
  if (E.built !== mapKey())
    return void buildWorld(S.city).catch((error) => {
      E.built = null;
      islandReady();
      console.warn("Islands:", error);
    });
  if (!E.spots) return;
  bankPile();
  rankStand();
  hallBuild();
  for (const kind of ["small", "farm"])
    mapOf().plots[kind].forEach((_, i) => {
      const key = kind + i,
        sg = sig(kind, i),
        old = SP[key];
      if (old?.sig === sg) return;
      const open = old?.g.userData.house?.userData.k ?? 0,
        inside = INN.cur === old && !!old;
      if (old) dropSpot(old);
      const o = (SP[key] = makeSpot(kind, i, sg)),
        house = o.g.userData.house;
      if (house) house.userData.k = open;
      if (inside) INN.cur = house ? o : null;
      if (old && !old.had && o.had) popIn(o.g);
    });
  islesSync();
  const sel = S.sel ? S.sel.join(":") : null;
  if (sel === E.lastSel) return;
  E.lastSel = sel;
  const o = S.sel && SP[S.sel[0] + S.sel[1]];
  if (!o) return;
  if (o.g.userData.house && !E.heat) flyHouse(o);
  else flyTo(o.g.position, 92 * DS());
}

const M4 = new T.Matrix4(),
  AT = new T.Vector3(),
  TURN = new T.Quaternion(),
  ANGLES = new T.Euler(),
  SIZE = new T.Vector3();
/** Size and sway of the nine plants of a field. */
export function growPlants(all, size, t, ready = false) {
  all.userData.at.forEach(([x, y, z, turn], k) => {
    TURN.setFromEuler(ANGLES.set(0, turn, Math.sin(t * 1.4 + k) * 0.05));
    SIZE.setScalar(size * (ready ? 1 + 0.06 * Math.sin(t * 4 + k) : 1));
    all.setMatrixAt(k, M4.compose(AT.set(x, y, z), TURN, SIZE));
  });
  all.instanceMatrix.needsUpdate = true;
}

export function spotModel(kind, i) {
  const s = PSIZE[kind],
    p = P[S.city][kind][i],
    g = new T.Group(),
    u = {};
  g.userData = u;
  if (!p && !buildable(kind)) return g;
  if (kind === "small") {
    g.add(box(s, 2.4, s, "#9a8c80", 0, -1.1, 0));
    if (!p) {
      g.add(box(s - 1.2, 0.25, s - 1.2, "#86594a", 0, 0.15, 0));
      return g;
    }
    const st = station(p.k);
    st.scale.setScalar(s / 9);
    g.add(st);
    if (st.userData.mill) u.mill = st.userData.mill;
    return bake(g, [u.mill]);
  }
  if (!unlocked(kind, i)) {
    const sl = mesh(gBox(s, 2.4, s), mat("#2f5a26", { transparent: true, opacity: 0.55 }), 0, -1.1, 0, false);
    g.add(sl);
    const lk = new T.Group();
    lk.add(box(2.4, 2, 1, "#5d6470", 0, 1.6, 0));
    const sh = mesh(new T.TorusGeometry(0.8, 0.22, 6, 12, Math.PI), mat("#8a919c"), 0, 2.6, 0);
    lk.add(sh);
    g.add(bake(lk));
    u.spin = lk;
    return g;
  }
  if (!p) {
    g.add(mesh(gBox(s, 2.4, s), mat("#e6e4cf", { transparent: true, opacity: 0.55 }), 0, -1.1, 0, false));
    const pl = new T.Group();
    pl.add(box(3, 0.5, 0.5, "#ffffff", 0, 0, 0));
    pl.add(box(0.5, 0.5, 3, "#ffffff", 0, 0, 0));
    pl.position.y = 2;
    g.add(bake(pl));
    u.spin = pl;
    for (const [a, b, w, d] of [
      [0, -s / 2, s, 0.35],
      [0, s / 2, s, 0.35],
      [-s / 2, 0, 0.35, s],
      [s / 2, 0, 0.35, s]
    ])
      g.add(mesh(gBox(w, 0.25, d), mat("#ffffff", { transparent: true, opacity: 0.9 }), a, 0.2, b, false));
    return bake(g, [u.spin]);
  }
  if (p.type === "farm" || p.type === "herb") {
    const sd = SEEDS.find((x) => x.k === p.k);
    g.add(box(s, 2.4, s, "#7d5f3e", 0, -1.1, 0));
    for (let r = -1; r <= 1; r++) g.add(box(s - 3, 0.5, s / 3 - 2.4, "#5e4129", 0, 0.3, (r * s) / 3));
    fence(g, s, "#a07a4c", 0, true);
    bake(g);
    const [one] = bake(plant(sd, p.type === "herb")).children;
    const all = (u.plants = new T.InstancedMesh(one.geometry, one.material, 9));
    all.userData.at = Array.from({ length: 9 }, (_, k) => [(((k % 3) - 1) * s) / 3.4, 0.55, ((Math.floor(k / 3) - 1) * s) / 3, rnd(0, 6)]);
    all.castShadow = all.receiveShadow = true;
    growPlants(all, 1, 0);
    all.computeBoundingSphere();
    g.add(all);
    return g;
  }
  if (p.type === "pasture" || p.type === "kennel") {
    const pet = p.type === "kennel",
      d = pet ? aniKey(p.id) : ANI[p.k] || ANI.CHICKEN;
    g.add(box(s, 2.4, s, pet ? "#a5a297" : "#7fb352", 0, -1.1, 0));
    fence(g, s, "#9c7448", 0, true);
    if (pet) {
      g.add(box(5, 3, 4, "#8a6440", -s / 2 + 3.6, 1.5, -s / 2 + 3));
      const r = prism(5.6, 1.8, 4.6, "#6b4628");
      r.position.set(-s / 2 + 3.6, 3, -s / 2 + 3);
      r.rotation.y = Math.PI / 2;
      g.add(r);
      g.add(box(1.6, 2, 0.2, "#2a1d12", -s / 2 + 3.6, 1, -s / 2 + 5.05));
    } else {
      g.add(box(4, 0.9, 1.4, "#7a5534", s / 2 - 3.2, 0.45, -s / 2 + 2));
      g.add(box(3.6, 0.2, 1, "#5fb8d6", s / 2 - 3.2, 0.85, -s / 2 + 2));
    }
    const sz = d.bird ? d.s : d.l || 3,
      n = pet ? (sz > 3.5 ? 2 : 3) : d.bird ? 8 : sz > 3 ? 4 : 6;
    bake(g);
    u.animals = [];
    for (let k = 0; k < n; k++) {
      const a = animal(d),
        b = s / 2 - 1.8 - sz * 0.35;
      a.userData.st = { x: rnd(-b, b), z: rnd(-b, b), tx: 0, tz: 0, idle: rnd(0, 2), b, sp: rnd(0.9, 1.6) * (d.bird ? 1.2 : 1), ph: rnd(0, 6) };
      a.position.set(a.userData.st.x, 0.1, a.userData.st.z);
      g.add(a);
      u.animals.push(a);
    }
    return g;
  }
  if (p.type === "station") {
    g.add(box(s, 2.4, s, "#9a8c80", 0, -1.1, 0));
    g.add(box(s - 1.4, 0.3, s - 1.4, "#86594a", 0, 0.2, 0));
    const st = station(p.k);
    st.scale.setScalar(s / 13);
    g.add(st);
    if (st.userData.mill) u.mill = st.userData.mill;
    return bake(g, [u.mill]);
  }
  if (p.type === "house") {
    g.add(box(s, 2.4, s, "#9a8c80", 0, -1.1, 0));
    g.add(box(s - 1.4, 0.3, s - 1.4, "#86594a", 0, 0.2, 0));
    const h = house(p);
    h.scale.setScalar(s / 13);
    g.add(h);
    u.house = h;
    const lf = laborerFig(p);
    lf.position.set(-s * 0.14, 0.2, s / 2 - 1.1);
    lf.visible = false;
    g.add(lf);
    u.labr = lf;
    return bake(g, [h, bake(lf)]);
  }
  return g;
}
