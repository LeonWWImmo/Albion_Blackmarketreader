// Houses open when the camera comes close: the roof lifts off, walls towards the camera drop.
// Furniture stands where it stood in real player houses: [x, z, rotation], room 12 x 12 m around the house centre.
import * as T from "three";
import { houseCalc } from "../core/calc.js";
import { LAB } from "../core/data.js";
import { P, S, pos } from "../core/state.js";
import { deselect, selectSpot } from "../ui/app.js";
import { roomChest, roomOf } from "../ui/chests.js";
import { E, INN, PV, SP, bake, box, clamp, ease, gBox, hitBox, lerp, mesh, sm } from "./base.js";
import { DS } from "./camera.js";
import { wake } from "./index.js";
import { showCard } from "./input.js";
import { mkLabel, onScreen, place } from "./labels.js";
import { JOBCOL, bed, chestBox, dress, personFig, table } from "./models.js";

export const ROOMS = {
  a: {
    lab: [
      [-5, -3],
      [-5, -1],
      [-5, 1]
    ],
    bed: [
      [3, -2, 180],
      [2, 1, 90],
      [4, 1, 90]
    ],
    table: [[3, 4.5]],
    chest: [
      [-2.5, 4.6],
      [-0.4, 4.6],
      [-4.6, 4.6]
    ]
  },
  b: {
    lab: [
      [-4, -2],
      [-4, 0],
      [-5, -4]
    ],
    bed: [
      [1, 1, 90],
      [3, 1, 90],
      [5, 1, 90]
    ],
    table: [[3, 4.5]],
    chest: [
      [-3.5, 3.5],
      [-3.5, 1.7],
      [-1.2, 4.6]
    ]
  },
  c: {
    lab: [
      [-5, -3],
      [-5, -1],
      [-5, 1]
    ],
    bed: [
      [1, 4, 90],
      [3, 4, 90],
      [5, 4, 90]
    ],
    table: [[3, -0.5]],
    chest: [
      [-1.5, 3],
      [-3.7, 3],
      [-0.8, -1.4]
    ]
  },
  /* storage houses: chests along the walls */
  v: {
    lab: [
      [-0.9, -2],
      [0.8, -2],
      [2.5, -2]
    ],
    bed: [
      [-1.2, 0.6, 90],
      [0.7, 0.6, 90],
      [2.6, 0.6, 90]
    ],
    table: [],
    rug: [0.5, 0],
    chest: [
      [-1.5, 4.5],
      [0.5, 4.5],
      [2.5, 4.5],
      [-3.5, 4.5],
      [4.5, 4.5],
      [-4.2, 2.5],
      [-4.2, 0.5],
      [-4.2, -1.5],
      [4.5, 2.5],
      [4.5, 0.5],
      [4.5, -1.5],
      [-4.2, -3.5],
      [4.5, -3.5],
      [0.5, -4.3]
    ]
  }
};

export const ROOM_AT = [
  [-48, -23, "b"],
  [-8, -3, "c"],
  [2, 47, "a"],
  [22, 47, "a"],
  [-88, -3, "a"]
];

/** The trees around a house, back at full size. */
export function treesBack(hd) {
  for (const e of hd.trees) {
    e.im.setMatrixAt(e.i, e.M);
    e.im.instanceMatrix.needsUpdate = true;
  }
  hd.trees = null;
}

/** The house the camera looks at from close by is open. */
function roomTarget() {
  if (S.drag || E.heat || E.camera.position.distanceTo(E.controls.target) / DS() > (INN.cur ? 72 : 60)) return null;
  let best = null,
    bd = 9;
  for (const o of Object.values(SP)) {
    if (!o.g.userData.house) continue;
    const q = Math.hypot(o.g.position.x - E.controls.target.x, o.g.position.z - E.controls.target.z);
    if (q < bd) {
      bd = q;
      best = o;
    }
  }
  return best;
}

function enterRoom(cur) {
  const old = INN.cur,
    isSel = (o) => S.sel?.[0] === o.kind && S.sel[1] === o.i;
  INN.cur = cur;
  INN.hover = -1;
  INN.hadd = false;
  E.labels.classList.toggle("room", !!cur);
  showCard(null);
  if (cur) {
    if (!isSel(cur)) {
      E.lastSel = `${cur.kind}:${cur.i}`;
      selectSpot(cur.kind, cur.i);
    }
  } else if (old && !E.fly && isSel(old)) {
    E.lastSel = null;
    deselect();
  }
}

export function innFrame(t, dt, W, Hh) {
  const cur = roomTarget();
  if (cur !== INN.cur && !(E.fly && !cur)) enterRoom(cur);
  INN.pick.length = 0;
  let lit = 0;
  for (const o of Object.values(SP)) {
    const h = o.g.userData.house;
    if (!h) continue;
    const hd = h.userData,
      want = INN.cur === o;
    if (!want && hd.k === 0) continue;
    if (!want || hd.k < 1) wake();
    const k = (hd.k = want ? Math.min(1, hd.k + dt * 1.35) : Math.max(0, hd.k - dt * 1.9));
    if (want) {
      const sg = JSON.stringify(roomOf(o.kind, o.i));
      if (hd.room?.sig !== sg) {
        dropRoom(o);
        hd.room = buildRoom(o, sg);
      }
    }
    shellFade(hd, k);
    if (!hd.trees && want) hd.trees = treesNear(o.g.position);
    if (hd.trees) treesScale(hd.trees, sm(0.1, 0.8, k));
    const cx = E.camera.position.x - o.g.position.x,
      cz = E.camera.position.z - o.g.position.z,
      cl = Math.hypot(cx, cz) || 1;
    for (const q of hd.walls) {
      const e = q.userData,
        face = (e.n.x * cx + e.n.z * cz) / cl > 0.12 ? 1 : 0;
      e.c = k === 0 ? 0 : lerp(e.c, face * sm(0.25, 0.8, k), Math.min(1, dt * 9));
      e.b.scale.y = 1 - e.c * 0.9;
      e.dec.visible = e.c < 0.3;
    }
    for (const q of hd.posts) q.scale.y = 1 - Math.max(hd.walls[q.userData[0]].userData.c, hd.walls[q.userData[1]].userData.c) * 0.9;
    if (hd.room) roomFrame(o, hd.room, want, want && k > 0.85, t, dt, W, Hh);
    if (k > lit) {
      lit = k;
      INN.light.position.copy(o.g.position).setY(o.g.position.y + 6.5);
    }
    if (k === 0) {
      dropRoom(o);
      if (hd.trees) treesBack(hd);
    }
  }
  INN.light.intensity = lit * lerp(10, 95, E.night);
}

function roomFrame(o, u, want, show, t, dt, W, Hh) {
  for (const m of u.labs) {
    m.position.y = Math.max(0, Math.sin(t * 2 + m.userData.ph)) * 0.06;
    m.rotation.y = 0.7 + Math.sin(t * 0.6 + m.userData.ph) * 0.45;
  }
  const label = (e, m) => {
    e.classList.toggle("on", show);
    const p = show && onScreen(m.localToWorld(PV.set(0, 2.1, 0)), W, Hh);
    if (p) place(e, p);
  };
  u.chests.forEach((b, j) => {
    const hov = want && INN.hover === j;
    b.open = lerp(b.open, b.to || (hov ? 0.25 : 0), Math.min(1, dt * 8));
    b.piv.rotation.x = -b.open * 1.8;
    b.lab.classList.toggle("hl", hov || b.to === 1);
    label(b.lab, b.g);
    if (show) INN.pick.push(b.hit);
  });
  if (u.add) {
    u.add.m.opacity = (INN.hadd ? 0.5 : 0.2) + 0.05 * Math.sin(t * 3);
    label(u.add.lab, u.add.g);
    if (show) INN.pick.push(u.add.hit);
  }
}

export function chestLid(j) {
  INN.cur?.g.userData.house.userData.room?.chests.forEach((b, k) => (b.to = k === j ? 1 : 0));
  wake();
}

function buildRoom(o, sg) {
  const p = P[S.city][o.kind][o.i],
    h = o.g.userData.house,
    hd = h.userData,
    R0 = roomOf(o.kind, o.i),
    at = pos(S.city, o.kind, o.i),
    g = new T.Group(),
    iw = hd.w - 0.5,
    id = hd.d - 0.5,
    q = Math.min(iw, id) / 12.4;
  const near = ROOM_AT.find(([x, z]) => Math.hypot(x - at[0], z - at[1]) < 3),
    L = ROOMS[R0.chests.length > 3 || R0.vault ? "v" : near ? near[2] : "abc"[o.i % 3]];
  g.position.y = 0.82;
  const n = 8;
  for (let k = 0; k < n; k++) g.add(box(iw / n - 0.03, 0.06, id, k % 2 ? "#a9743f" : "#9d6a38", -iw / 2 + ((k + 0.5) * iw) / n, 0, 0));
  const r = new T.Group();
  r.scale.setScalar(q);
  r.position.y = 0.03;
  g.add(r);
  const put = (m, [x, z, a]) => {
    m.position.x = x;
    m.position.z = -z;
    if (a != null) m.rotation.y = a === 180 ? Math.PI / 2 : 0;
    r.add(m);
    return m;
  };
  const rug = L.rug || [-1, 0];
  r.add(box(5.4, 0.05, 3.6, "#e2cf9f", rug[0], 0.02, -rug[1]));
  r.add(box(5, 0.06, 3.2, L.rug ? "#7d3a34" : "#3f5f7f", rug[0], 0.025, -rug[1]));
  const u = { g, q, labs: [], chests: [], add: null };
  if (!R0.vault) {
    const hc = houseCalc(p),
      l = LAB.find((x) => x.k === p.lab) || {},
      nT = Math.ceil(hc.n / (p.t <= 4 ? 4 : 6));
    for (let k = 0; k < hc.n; k++) {
      put(bed(p.t), L.bed[k]);
      const m = personFig(JOBCOL[l.kind] || "#5f7f3a", 0, 0, 0, 0.95);
      dress(m, l.kind);
      put(m, L.lab[k]);
      m.rotation.y = 0.7;
      m.userData.ph = k * 2.1;
      u.labs.push(m);
    }
    for (let k = 0; k < Math.min(nT, L.table.length); k++) put(table(p.t), L.table[k]);
  }
  R0.chests.slice(0, L.chest.length).forEach((c, j) => {
    const b = chestBox(c.col);
    put(b.g, L.chest[j]);
    b.gold.visible = c.fill > 0;
    const hit = hitBox(2, 1.9, 1.5, 0.9, { chest: j });
    b.g.add(hit);
    b.hit = hit;
    b.lab = mkLabel("rl", `<b>${c.n}</b><span>${c.sub || ""}</span>`);
    b.lab.onclick = () => roomChest(o.kind, o.i, j);
    u.chests.push(b);
  });
  if (R0.canAdd && R0.chests.length < L.chest.length) {
    const b = new T.Group(),
      gm = new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.22, depthWrite: false });
    b.add(mesh(gBox(1.7, 1.2, 1.05), gm, 0, 0.6, 0, false));
    put(b, L.chest[R0.chests.length]);
    const hit = hitBox(2, 1.9, 1.5, 0.9, { chest: -1 });
    b.add(hit);
    u.add = { g: b, hit, m: gm, lab: mkLabel("rl add", `<span class="ms">add</span>`) };
    u.add.lab.onclick = () => roomChest(o.kind, o.i, -1);
  }
  bake(g, [...u.labs, ...u.chests.map((b) => b.g), u.add?.g]);
  for (const m of u.labs) bake(m);
  h.add(g);
  u.sig = sg;
  return u;
}

export function dropRoom(o) {
  const hd = o.g.userData.house.userData,
    u = hd.room;
  if (!u) return;
  u.chests.forEach((b) => b.lab.remove());
  if (u.add) u.add.lab.remove();
  o.g.userData.house.remove(u.g);
  hd.room = null;
}

function shellFade(hd, k) {
  const sh = hd.shell;
  if (k > 0 && !hd.mats) {
    hd.mats = [];
    const M = new Map();
    sh.traverse((m) => {
      if (!m.isMesh) return;
      let c = M.get(m.material);
      if (!c) {
        c = m.material.clone();
        c.transparent = true;
        M.set(m.material, c);
      }
      hd.mats.push([m, m.material]);
      m.material = c;
    });
    hd.clones = [...M.values()];
  }
  if (hd.mats) for (const c of hd.clones) c.opacity = clamp(1 - k * 1.7, 0, 1);
  sh.position.y = ease(clamp(k, 0, 1)) * 7;
  sh.visible = k < 0.6;
  if (k <= 0 && hd.mats) {
    hd.mats.forEach(([m, a]) => (m.material = a));
    hd.clones.forEach((c) => c.dispose());
    hd.mats = hd.clones = null;
  }
}

function treesNear(p) {
  const L = [],
    V = new T.Vector3();
  for (const im of [E.crowns, E.trunks]) {
    if (!im) continue;
    for (let i = 0; i < im.count; i++) {
      const M = new T.Matrix4();
      im.getMatrixAt(i, M);
      V.setFromMatrixPosition(M);
      if (M.elements[0] || M.elements[5]) {
        const dx = V.x - p.x,
          dz = V.z - p.z;
        if (Math.hypot(dx, dz) < 17) L.push({ im, i, M, dx, dz });
      }
    }
  }
  return L;
}

function treesScale(L, k) {
  const M = new T.Matrix4(),
    S3 = new T.Matrix4(),
    cx = E.camera.position.x - E.controls.target.x,
    cz = E.camera.position.z - E.controls.target.z,
    cl = Math.hypot(cx, cz) || 1;
  for (const e of L) {
    const front = (e.dx * cx + e.dz * cz) / cl > -1;
    e.k = lerp(e.k ?? 0, front ? k : 0, 0.16);
    const s = Math.max(0.001, 1 - e.k);
    M.copy(e.M).multiply(S3.makeScale(s, s, s));
    e.im.setMatrixAt(e.i, M);
    e.im.instanceMatrix.needsUpdate = true;
  }
}
