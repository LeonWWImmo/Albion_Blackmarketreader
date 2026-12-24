// The chest view: the island as outlines, only the chests are solid.
import * as T from "three";
import { MAPS, PSIZE } from "../core/data.js";
import { P, S, pos, unlocked } from "../core/state.js";
import { cvGo, cvNear } from "../ui/chestView.js";
import { CV, E, HIT, PV, SP, box, clamp, ease, gBox, keep, lerp } from "./base.js";
import { AZIMUTH, DS, flyHouse, flyRaw, orbitAt, panelWidth, phone, resetCam } from "./camera.js";
import { wake } from "./index.js";
import { aim, ray, showCard } from "./input.js";
import { chestBox } from "./models.js";
import { ROOMS, ROOM_AT } from "./rooms.js";
import { seaPt } from "./sea.js";
import { hAt, hW, mx, mz, showsIsland, wx, wz } from "./world.js";

const CVGHOST = keep(new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.07, depthWrite: false }));

const CVBEAM = keep(new T.MeshBasicMaterial({ color: "#ffe9b8", transparent: true, opacity: 0.5, depthWrite: false }));

const cvMat = (o, c = "#ffffff") => new T.LineBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });

const cvSegs = (pts, m) => new T.LineSegments(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(pts, 3)), m);

const cvRect = (w, d, y) => {
  const a = w / 2,
    b = d / 2;
  return [-a, y, -b, a, y, -b, a, y, -b, a, y, b, a, y, b, -a, y, b, -a, y, b, -a, y, -b];
};

export function cvOn() {
  if (!CV.sc) cvInit();
  showCard(null);
  E.hover = E.hotPoi = null;
  CV.on = true;
  CV.near = null;
  E.labels.style.display = "none";
  CV.lay.style.display = "";
  CV.fit1 = true;
  wake();
}

export function cvOff() {
  if (!CV.on) return;
  CV.on = false;
  CV.hov = null;
  E.labels.style.display = "";
  CV.lay.style.display = "none";
  E.canvas.style.cursor = "";
  wake();
}

function cvPick(x, y) {
  aim(x, y);
  const L = CV.near ? [CV.hs[CV.near]] : Object.values(CV.hs),
    h =
      ray.intersectObjects(
        L.flatMap((o) => o.ch.map((b) => b.hit)),
        false
      )[0] ??
      (CV.near
        ? null
        : ray.intersectObjects(
            L.map((o) => o.hit),
            false
          )[0]);
  return h ? { key: h.object.userData.key, j: h.object.userData.j ?? null } : null;
}

export function cvInput(signal) {
  let d = null;
  const opts = { signal };
  E.canvas.addEventListener(
    "pointerdown",
    (e) => {
      d = CV.on ? [e.clientX, e.clientY] : null;
    },
    opts
  );
  E.canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!CV.on || e.buttons) return;
      CV.hov = cvPick(e.clientX, e.clientY);
      E.canvas.style.cursor = CV.hov ? "pointer" : "";
    },
    opts
  );
  E.canvas.addEventListener(
    "pointerleave",
    () => {
      if (CV.on) CV.hov = null;
    },
    opts
  );
  E.canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!CV.on || !d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return;
      d = null;
      const c = cvPick(e.clientX, e.clientY);
      if (c) cvGo(c.key, c.j);
    },
    opts
  );
}

export function cvFly(key) {
  const o = CV.hs[key];
  if (o) flyHouse(o, 34 * DS());
}

export function cvFit() {
  let L = Object.values(CV.hs).filter((o) => o.n);
  if (!L.length) L = Object.values(CV.hs);
  if (!L.length) return resetCam();
  const b = new T.Box3().setFromPoints(L.map((o) => o.g.position)),
    mid = b.getCenter(new T.Vector3()),
    mob = phone(),
    w = E.canvas.clientWidth - panelWidth(),
    h = E.canvas.clientHeight * (mob ? 0.5 : 1);
  const ext = Math.max(62, Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) + 34),
    tn = (Math.tan((E.camera.fov * Math.PI) / 360) * h) / E.canvas.clientHeight,
    t = mid.setY(L.reduce((a, o) => a + o.g.position.y / L.length, 7));
  flyRaw(t, orbitAt(t, AZIMUTH, 0.86, Math.max((ext * 0.5) / ((tn * w) / h), (ext * 0.36) / tn) * 1.12), 0.9);
}

/** Brighter towards the ground. */
function beamTex() {
  const c = document.createElement("canvas");
  c.width = 1;
  c.height = 128;
  const g = c.getContext("2d"),
    gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "#000");
  gr.addColorStop(1, "#fff");
  g.fillStyle = gr;
  g.fillRect(0, 0, 1, 128);
  return keep(new T.CanvasTexture(c));
}

function cvInit() {
  E.renderer.localClippingEnabled = true;
  CVBEAM.alphaMap ??= beamTex();
  const sc = new T.Scene(),
    sl = new T.DirectionalLight("#ffffff", 2.4);
  sc.background = new T.Color("#0e0e10");
  sl.position.set(60, 120, 90);
  sc.add(new T.HemisphereLight("#ffffff", "#4a4a55", 1.5), sl);
  CV.sc = sc;
  CV.grp = new T.Group();
  sc.add(CV.grp);
  CV.lay = document.createElement("div");
  CV.lay.id = "cv8";
  E.labels.after(CV.lay);
}

function cvLand() {
  if (CV.land) {
    CV.sc.remove(CV.land);
    CV.land.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
  const g = (CV.land = new T.Group()),
    st = 3,
    nx = Math.ceil((E.field.x1 - E.field.x0) / st) + 1,
    nz = Math.ceil((E.field.z1 - E.field.z0) / st) + 1,
    h = new Float32Array(nx * nz),
    P3 = new Float32Array(nx * nz * 3),
    idx = [],
    L = 0.4,
    coast = [];
  const X = (i) => E.field.x0 + i * st,
    Z = (j) => E.field.z0 + j * st;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      h[k] = i && j && i < nx - 1 && j < nz - 1 ? hAt(X(i), Z(j)) : -5;
      P3.set([wx(X(i)), Math.max(h[k], -4), wz(Z(j))], k * 3);
    }
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i,
        b = a + 1,
        d = a + nx,
        e = d + 1,
        c = [
          [a, i, j],
          [b, i + 1, j],
          [e, i + 1, j + 1],
          [d, i, j + 1]
        ];
      if (Math.max(h[a], h[b], h[d], h[e]) > L) idx.push(a, b, d, b, e, d);
      const cut = [];
      for (let q = 0; q < 4; q++) {
        const [p, pi, pj] = c[q],
          [r, ri, rj] = c[(q + 1) % 4];
        if (h[p] > L !== h[r] > L) {
          const f = (L - h[p]) / (h[r] - h[p]);
          cut.push(wx(X(lerp(pi, ri, f))), L, wz(Z(lerp(pj, rj, f))));
        }
      }
      if (cut.length % 6 === 0) coast.push(...cut);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(P3, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(new T.Mesh(geo, new T.MeshLambertMaterial({ color: "#26262b", side: T.DoubleSide, clippingPlanes: [new T.Plane(new T.Vector3(0, 1, 0), -L)] })));
  const cm = cvMat(0.36);
  cm.depthTest = false;
  g.add(cvSegs(coast, cm));
  CV.sc.add(g);
}

function cvFrameOf(w, d, t) {
  const f = 0.86 + t * 0.02,
    h = 0.8 + 5.3 * f,
    a = w / 2,
    b = d / 2,
    e = 0.7,
    ap = h + 4.6 * f,
    p = [...cvRect(w, d, 0.8), ...cvRect(w, d, h)],
    rf = cvRect(w + e * 2, d + e * 2, h);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ])
    p.push(x * a, 0.8, z * b, x * a, h, z * b);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ])
    rf.push(x * (a + e), h, z * (b + e), 0, ap, 0);
  const dx = -w * 0.18;
  p.push(dx - 0.75, 0.8, b, dx - 0.75, 3, b, dx - 0.75, 3, b, dx + 0.75, 3, b, dx + 0.75, 3, b, dx + 0.75, 0.8, b);
  return [p, rf];
}

function cvMake() {
  const w = CV.want;
  CV.want = null;
  if (!CV.sc) cvInit();
  if (CV.city !== S.city || CV.box !== JSON.stringify([E.field.x0, E.field.z0, E.field.x1, E.field.z1])) {
    CV.city = S.city;
    CV.box = JSON.stringify([E.field.x0, E.field.z0, E.field.x1, E.field.z1]);
    cvLand();
    CV.sig = "";
  }
  const sg = JSON.stringify([
    w.houses.map((h) => [h.key, h.t, h.chests.map((c) => [c.col, c.fill > 0, !!c.gift])]),
    Object.values(SP).map((o) => [o.kind, o.i, Math.round(o.g.position.x), Math.round(o.g.position.z), !!P[S.city][o.kind][o.i]])
  ]);
  if (sg !== CV.sig) {
    CV.sig = sg;
    CV.ways = {};
    CV.grid = null;
    const old = CV.hs;
    CV.hs = {};
    CV.grp.traverse((o) => {
      if (o.isLineSegments) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    CV.grp.clear();
    CV.lay.innerHTML = "";
    /* every other place: just its edge */
    const flat = [];
    for (const o of Object.values(SP)) {
      if (w.houses.some((h) => h.key === o.kind + o.i) || !unlocked(o.kind, o.i)) continue;
      const s = PSIZE[o.kind] * 0.92,
        r = cvRect(s, s, 0.35),
        p = o.g.position;
      for (let k = 0; k < r.length; k += 3) flat.push(r[k] + p.x, r[k + 1] + o.base, r[k + 2] + p.z);
    }
    CV.grp.add(cvSegs(flat, cvMat(0.13)));
    for (const h of w.houses) {
      const o = h.key === "bank" ? null : SP[h.key];
      if (h.key !== "bank" && !o) continue;
      if (h.key === "bank" && !E.bank) continue;
      const hg = o && o.g.userData.house,
        hd = hg && hg.userData,
        g = new T.Group();
      g.position.copy(o ? o.g.position : E.bank.position);
      if (o) g.position.y = o.base;
      if (hg) hg.getWorldQuaternion(g.quaternion);
      const W = hd ? hd.w : 9.6,
        D = hd ? hd.d : 9,
        m = cvMat(0.4),
        mr = cvMat(0.4),
        [f1, f2] = cvFrameOf(W, D, h.t || 6),
        fr = cvSegs(f1, m),
        rf = cvSegs(f2, mr),
        fl = new T.Mesh(gBox(1, 0.05, 1), new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.05, depthWrite: false }));
      fl.scale.set(W, 1, D);
      fl.position.y = 0.8;
      g.add(fr, rf, fl);
      const hit = new T.Mesh(gBox(1, 1, 1), HIT);
      hit.visible = false;
      hit.scale.set(W + 1, 9, D + 1);
      hit.position.y = 4.5;
      hit.userData = { key: h.key };
      g.add(hit);
      const q = Math.min(W - 0.5, D - 0.5) / 12.4,
        at = o ? pos(S.city, o.kind, o.i) : [0, 0],
        nr = ROOM_AT.find(([x, z]) => Math.hypot(x - at[0], z - at[1]) < 3),
        L = ROOMS[!o || h.vault || h.chests.length > 3 ? "v" : nr ? nr[2] : "abc"[o.i % 3]].chest,
        n = Math.min(h.chests.length, 14),
        co = Math.min(n, n > 6 ? 4 : n > 4 ? 3 : 2) || 1,
        ro = Math.ceil(n / co) || 1,
        cw = (W - 0.8) / co,
        cd = (D - 0.8) / ro;
      const H1 = { g, m, mr, fl, hit, W, D, k: old[h.key] ? old[h.key].k : 0, card: null, ch: [], key: h.key };
      for (let j = 0; j < n; j++) {
        const c = h.chests[j],
          b = chestBox(c.col);
        if (c.gift) {
          b.g.add(box(0.62, 0.5, 0.62, "#efe9dc", 0.3, 1.55, 0), box(0.66, 0.52, 0.14, "#c4452f", 0.3, 1.55, 0));
        }
        b.gold.visible = c.fill > 0;
        const r = Math.floor(j / co),
          inRow = r === ro - 1 ? n - r * co : co,
          l = L[j % L.length];
        const beam = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 20, 20, 1, true), CVBEAM);
        beam.position.y = 10.8;
        beam.visible = false;
        b.g.add(beam);
        const ht = new T.Mesh(gBox(2, 1.9, 1.5), HIT);
        ht.visible = false;
        ht.position.y = 0.9;
        ht.userData = { key: h.key, j };
        b.g.add(ht);
        b.far = [(j - r * co - (inRow - 1) / 2) * cw, (r - (ro - 1) / 2) * cd, Math.min(2.1, cw / 2.05, cd / 1.5)];
        b.nearP = n > 3 ? [b.far[0], b.far[1], b.far[2] * 0.82] : [l[0] * q, -l[1] * q, q * 1.35];
        b.beam = beam;
        b.hit = ht;
        g.add(b.g);
        b.all = [];
        b.g.traverse((x) => {
          if (x.isMesh && x !== beam && x !== ht) b.all.push([x, x.material]);
        });
        H1.ch.push(b);
      }
      CV.grp.add(g);
      CV.hs[h.key] = H1;
    }
  }
  /* cards, matches, numbers */
  for (const h of w.houses) {
    const o = CV.hs[h.key];
    if (!o) continue;
    o.off = h.off;
    const put = (e, cls, html, click) => {
      if (!e) {
        e = document.createElement("div");
        e.onpointerenter = () => {
          CV.hov = { key: h.key, j: e.j ?? null };
        };
        e.onpointerleave = () => {
          CV.hov = null;
        };
        CV.lay.appendChild(e);
      }
      if (e.h !== html) {
        e.h = html;
        e.innerHTML = html;
        e.w = 0;
      }
      e.className = cls;
      e.onclick = (ev) => {
        if (!ev.target.closest("[data-j]")) click();
      };
      return e;
    };
    o.card = put(o.card, "cc8" + (h.off ? " off" : ""), h.html, () => cvGo(h.key));
    o.card.querySelectorAll("[data-j]").forEach((x) => {
      x.onclick = () => cvGo(h.key, +x.dataset.j);
    });
    o.n = h.chests.length;
    o.ch.forEach((b, j) => {
      const c = h.chests[j];
      b.lab = put(b.lab, "cn8" + (c.hit === false ? " off" : "") + (c.sel ? " on" : ""), c.html, () => cvGo(h.key, j));
      b.lab.j = j;
      b.st = c.hit;
      b.sel = !!c.sel;
      b.beam.visible = c.hit === true || b.sel;
      const gh = c.hit === false;
      if (gh !== !!b.gh) {
        b.gh = gh;
        b.all.forEach(([x, m]) => {
          x.material = gh ? CVGHOST : m;
        });
      }
    });
  }
  if (CV.fit1) {
    CV.fit1 = false;
    if (!w.key) cvFit();
  }
  const ws = JSON.stringify(w.stops || []);
  if (ws !== CV.ws || sg !== CV.sg) {
    CV.ws = ws;
    CV.sg = sg;
    cvPath(w.stops || []);
  }
}

function cvGrid() {
  const st = 4,
    nx = Math.ceil((E.field.x1 - E.field.x0) / st) + 1,
    nz = Math.ceil((E.field.z1 - E.field.z0) / st) + 1,
    h = new Float32Array(nx * nz),
    c = new Float32Array(nx * nz),
    R0 = Object.values(SP)
      .filter((o) => unlocked(o.kind, o.i))
      .map((o) => [o.g.position.x, o.g.position.z, PSIZE[o.kind] / 2 + 0.5]);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = E.field.x0 + i * st,
        z = E.field.z0 + j * st,
        X = wx(x),
        Z = wz(z);
      h[k] = hAt(x, z);
      c[k] = h[k] < 0.5 ? 1e6 : R0.some(([a, b, r]) => Math.abs(X - a) < r && Math.abs(Z - b) < r) ? 9 : 1;
    }
  return { st, nx, nz, h, c };
}

function cvWay(A, B) {
  const G = (CV.grid ??= cvGrid()),
    { st, nx, nz, h, c } = G,
    cell = (p) => clamp(Math.round((mz(p[1]) - E.field.z0) / st), 0, nz - 1) * nx + clamp(Math.round((mx(p[0]) - E.field.x0) / st), 0, nx - 1),
    s = cell(A),
    e = cell(B),
    D = new Float32Array(nx * nz).fill(1e12),
    F = new Int32Array(nx * nz).fill(-1),
    q = [[0, s]];
  D[s] = 0;
  const up = (i) => {
      while (i) {
        const p = (i - 1) >> 1;
        if (q[p][0] <= q[i][0]) break;
        [q[p], q[i]] = [q[i], q[p]];
        i = p;
      }
    },
    pop = () => {
      const r = q[0],
        l = q.pop();
      if (q.length) {
        q[0] = l;
        let i = 0;
        for (;;) {
          let m = i;
          for (const x of [2 * i + 1, 2 * i + 2]) if (x < q.length && q[x][0] < q[m][0]) m = x;
          if (m === i) break;
          [q[m], q[i]] = [q[i], q[m]];
          i = m;
        }
      }
      return r;
    };
  while (q.length) {
    const [d, k] = pop();
    if (k === e) break;
    if (d > D[k]) continue;
    const i = k % nx,
      j = (k - i) / nx;
    for (let b = -1; b < 2; b++)
      for (let a = -1; a < 2; a++) {
        if ((!a && !b) || i + a < 0 || i + a >= nx || j + b < 0 || j + b >= nz) continue;
        const n = k + b * nx + a,
          w = d + ((a && b ? 1.414 : 1) * (c[n] + c[k])) / 2 + Math.abs(h[n] - h[k]) * 2.5;
        if (w < D[n]) {
          D[n] = w;
          F[n] = k;
          q.push([w, n]);
          up(q.length - 1);
        }
      }
  }
  let L = [B];
  for (let k = F[e]; k >= 0 && k !== s; k = F[k]) L.push([wx(E.field.x0 + (k % nx) * st), wz(E.field.z0 + Math.floor(k / nx) * st)]);
  L.push(A);
  L.reverse();
  for (let r = 0; r < 3; r++)
    L = L.flatMap((p, i) =>
      i === 0 || i === L.length - 1
        ? [p]
        : [
            [p[0] * 0.75 + L[i - 1][0] * 0.25, p[1] * 0.75 + L[i - 1][1] * 0.25],
            [p[0] * 0.75 + L[i + 1][0] * 0.25, p[1] * 0.75 + L[i + 1][1] * 0.25]
          ]
    );
  return L;
}

function cvDoor(key) {
  const o = CV.hs[key],
    v = new T.Vector3(-o.W * 0.18, 0, o.D / 2 + 1.5);
  o.g.updateMatrixWorld();
  o.g.localToWorld(v);
  return [v.x, v.z];
}

function cvPath(stops) {
  if (CV.path) {
    CV.sc.remove(CV.path.m);
    CV.path.m.dispose();
    CV.path = null;
  }
  if (CV.start) {
    CV.sc.remove(CV.start);
    CV.start = null;
  }
  const keys = stops.filter((k, i) => CV.hs[k] && k !== stops[i - 1]);
  if (!keys.length) return;
  const p0 = MAPS[S.city].poi.find((p) => p.n === "FASTTRAVEL_POINT_ISLAND");
  if (!p0) return;
  let at = [wx(p0.x), wz(p0.z)],
    id = "start";
  const S0 = at,
    pts = [];
  for (const k of keys) {
    const to = cvDoor(k);
    pts.push(...(CV.ways[id + k] ??= cvWay(at, to)));
    at = to;
    id = k;
  }
  const seg = [];
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (l > 0.01) {
      seg.push([pts[i - 1], pts[i], len, l]);
      len += l;
    }
  }
  if (!seg.length) return;
  const n = Math.max(1, Math.floor(len / 3.6)),
    m = new T.InstancedMesh(
      new T.CircleGeometry(0.62, 12).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }),
      n
    );
  m.frustumCulled = false;
  m.renderOrder = 4;
  CV.sc.add(m);
  CV.path = { m, n, seg, len };
  const r = (CV.start = new T.Mesh(
    new T.RingGeometry(2, 2.6, 32).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.8, depthTest: false })
  ));
  r.position.set(S0[0], Math.max(hW(...S0), 0.4) + 0.3, S0[1]);
  r.renderOrder = 4;
  CV.sc.add(r);
}

export function cvFrame(t, dt, now) {
  if (CV.want && showsIsland()) cvMake();
  const W = E.canvas.clientWidth,
    Hh = E.canvas.clientHeight,
    dist = E.camera.position.distanceTo(E.controls.target) / DS(),
    ez = Math.min(1, dt * 7),
    hov = CV.hov;
  let nr = null,
    bd = 9;
  if (dist < (CV.near ? 72 : 56))
    for (const o of Object.values(CV.hs)) {
      const q = Math.hypot(o.g.position.x - E.controls.target.x, o.g.position.z - E.controls.target.z);
      if (q < bd) {
        bd = q;
        nr = o.key;
      }
    }
  if (nr !== CV.near && !E.fly) {
    CV.near = nr;
    CV.lay.classList.toggle("near", !!nr);
    cvNear(nr);
  }
  const place = (e, x, y) => {
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    },
    proj = (v) => {
      v.project(E.camera);
      return v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15 ? [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * Hh, v.z] : null;
    },
    L = [];
  for (const o of Object.values(CV.hs)) {
    const isN = CV.near === o.key,
      hv = !!hov && hov.key === o.key;
    o.k = lerp(o.k, isN ? 1 : 0, ez);
    o.m.opacity = lerp(o.m.opacity, isN ? 0.55 : hv ? 0.95 : o.off ? 0.12 : CV.near ? 0.16 : o.n ? 0.5 : 0.2, ez);
    o.mr.opacity = o.m.opacity * (1 - o.k * 0.92);
    o.fl.material.opacity = lerp(o.fl.material.opacity, hv && !isN ? 0.13 : isN ? 0.07 : o.off ? 0.015 : o.n ? 0.05 : 0.015, ez);
    const k = ease(o.k);
    o.ch.forEach((b, j) => {
      const f = b.far,
        n = b.nearP,
        s = lerp(f[2], n[2], k),
        h1 = hv && hov.j === j;
      b.g.position.set(lerp(f[0], n[0], k), 0.85, lerp(f[1], n[1], k));
      b.g.scale.setScalar(s * (b.st === true && !isN ? 1.12 + 0.06 * Math.sin(t * 4) : 1));
      b.beam.visible = o.k < 0.3 && (b.st === true || b.sel);
      b.open = lerp(b.open, b.sel ? 1 : h1 ? 0.3 : 0, Math.min(1, dt * 8));
      b.piv.rotation.x = -b.open * 1.8;
      const show = isN && o.k > 0.7;
      b.lab.style.display = show ? "" : "none";
      if (show) {
        const p = proj(b.g.localToWorld(PV.set(0, 1.75, 0)));
        if (p) {
          const any = o.ch.some((c) => c.sel);
          L.push({ e: b.lab, x: p[0], y: p[1], z: p[2], hv: h1, pr: h1 || b.sel ? 0 : any || b.gh ? 2 : 1, u: s });
        } else b.lab.style.display = "none";
      }
    });
    if (CV.near || (!o.n && !hv)) {
      o.card.style.display = "none";
      continue;
    }
    PV.copy(o.g.position);
    PV.y += 11.5;
    const p = proj(PV);
    if (!p) {
      o.card.style.display = "none";
      continue;
    }
    o.card.style.display = "";
    L.push({ e: o.card, x: p[0], y: p[1], z: p[2], hv, pr: hv ? 0 : o.off ? 2 : 1 });
  }
  /* cards never cover each other or a house: the ones behind move up on a thin line, without room only the head stays */
  const u = Hh / (2 * dist * DS() * Math.tan((E.camera.fov * Math.PI) / 360)),
    put = L.map((s) =>
      s.u ? { x: s.x, y: s.y + 1.9 * s.u * u, w: 1.5 * s.u * u, h: 1.2 * s.u * u, own: s } : { x: s.x, y: s.y + 11 * u, w: 8 * u, h: 8 * u, own: s }
    );
  L.sort((a, b) => a.pr - b.pr || b.y - a.y);
  for (const s of L) {
    const e = s.e;
    if (!e.w) {
      const sm0 = e.classList.contains("sm");
      e.classList.remove("sm");
      e.w = e.offsetWidth;
      e.hh = e.offsetHeight;
      e.classList.add("sm");
      e.w1 = e.offsetWidth;
      e.h1 = e.offsetHeight;
      e.classList.toggle("sm", sm0);
    }
    const at = (w, h, max) => {
      for (let g = 0; g <= max; g += 8) {
        const y = s.y - g;
        if (y - h < 6) return null;
        if (!put.some((o) => o.own !== s && Math.abs(o.x - s.x) < (o.w + w) / 2 + 6 && y > o.y - o.h - 6 && y - h < o.y + 6)) return y;
      }
      return null;
    };
    let sm = !s.hv && (s.pr === 2 || (W < 700 && !s.u)),
      y = sm ? null : at(e.w, e.hh, 190);
    if (y == null && s.hv) y = Math.max(e.hh + 6, s.y);
    if (y == null) {
      sm = true;
      y = at(e.w1, e.h1, 260) ?? s.y;
    }
    e.y1 = e.y1 == null || Math.abs(s.y - y - e.y1) > 400 ? s.y - y : lerp(e.y1, s.y - y, ez);
    if (Math.abs(e.y1 - (s.y - y)) < 0.5) e.y1 = s.y - y;
    e.classList.toggle("sm", sm);
    e.classList.toggle("hl", s.hv);
    e.style.zIndex = s.hv ? 5 : s.pr === 2 ? 0 : 1;
    e.style.setProperty("--st", Math.max(0, e.y1).toFixed(0) + "px");
    put.push({ x: s.x, y, w: sm ? e.w1 : e.w, h: sm ? e.h1 : e.hh, own: s });
    const hw = (sm ? e.w1 : e.w) / 2 + 6;
    place(e, clamp(s.x, Math.min(hw, W / 2), Math.max(W - hw, W / 2)), s.y - e.y1);
  }
  const r = CV.path;
  if (r) {
    const M = new T.Matrix4(),
      off = (t * 5) % 3.6;
    for (let i = 0; i < r.n; i++) {
      const s = i * 3.6 + off,
        p = seaPt(r, s),
        q = Math.max(0.01, Math.min(1, s / 5, (r.len - s) / 3) * clamp(dist / 170, 0.24, 1.15));
      M.makeScale(q, 1, q).setPosition(p[0], Math.max(hW(p[0], p[1]), 0.4) + 0.35, p[1]);
      r.m.setMatrixAt(i, M);
    }
    r.m.instanceMatrix.needsUpdate = true;
  }
  E.renderer.render(CV.sc, E.camera);
}
