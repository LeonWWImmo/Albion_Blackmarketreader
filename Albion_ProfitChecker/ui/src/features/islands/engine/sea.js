// The sea map: every island in small, from its own terrain.
import * as T from "three";
import { MAPS, SEA_AT, loadMap } from "../core/data.js";
import { goIsland } from "../ui/sea.js";
import { E, HIT, PV, SEA, box, clamp, gIco, lerp, mat, mesh, parse, prism, sky } from "./base.js";
import { flyRaw, flyTo, orbitAt, panelWidth, phone, resetCam } from "./camera.js";
import { LAND_LIMITS, wake } from "./index.js";
import { aim, ray, showCard } from "./input.js";
import { CL, sunLight } from "./light.js";
import { ROOF } from "./models.js";
import { groundColors, paintTerrain } from "./terrain.js";
import { SHALLOW, depthByte, rasterField, waterOf } from "./world.js";

const SK = 0.235;

const SY = 0.36;

export async function seaOn(d) {
  if (!E.renderer) return;
  if (!SEA.sc) {
    SEA.wait = true;
    try {
      await seaBuild();
    } finally {
      SEA.wait = false;
    }
  }
  if (!E.renderer) return;
  showCard(null);
  E.hover = E.fly = null;
  seaSet(d);
  SEA.on = true;
  SEA.seen = 0;
  E.labels.style.display = "none";
  SEA.lay.style.display = "";
  Object.assign(E.controls, { minDistance: 40, maxPolarAngle: 1.15 });
  seaFit(true);
  wake();
}

export function seaOff() {
  if (!SEA.on) return;
  SEA.on = false;
  SEA.hov = null;
  E.labels.style.display = "";
  SEA.lay.style.display = "none";
  Object.assign(E.controls, LAND_LIMITS);
  E.canvas.style.cursor = "";
  if (E.world) resetCam(true);
  wake();
}

export function seaPick(x, y) {
  aim(x, y);
  return (
    ray.intersectObjects(
      Object.values(SEA.isl).map((o) => o.hit),
      false
    )[0]?.object.userData.city ?? null
  );
}

export function seaInput(signal) {
  let d = null;
  const opts = { signal };
  E.canvas.addEventListener(
    "pointerdown",
    (e) => {
      d = SEA.on ? [e.clientX, e.clientY] : null;
    },
    opts
  );
  E.canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!SEA.on || e.buttons) return;
      SEA.hov = seaPick(e.clientX, e.clientY);
      E.canvas.style.cursor = SEA.hov ? "pointer" : "";
    },
    opts
  );
  E.canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!SEA.on || !d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return;
      d = null;
      const c = seaPick(e.clientX, e.clientY);
      if (c) goIsland(c);
    },
    opts
  );
}

export function seaFit(now) {
  const mob = phone(),
    w = E.canvas.clientWidth - panelWidth(),
    h = E.canvas.clientHeight * (mob ? 0.5 : 1),
    tn = (Math.tan((E.camera.fov * Math.PI) / 360) * h) / E.canvas.clientHeight,
    d = Math.max(212 / ((tn * w) / h), (150 / tn) * 0.96) * (mob ? 0.98 : 1),
    t = new T.Vector3(0, 0, 8),
    p = orbitAt(t, 0, 0.74, d);
  SEA.d = d;
  E.controls.maxDistance = d * 1.15;
  if (now) {
    E.fly = null;
    E.controls.target.copy(t);
    E.camera.position.copy(p);
    E.controls.update();
  } else flyRaw(t, p, 0.9);
}

async function seaBuild() {
  const sc = new T.Scene(),
    hl = new T.HemisphereLight("#d6ecff", "#71624a", 1.5),
    sl = sunLight(230, 0.5);
  sc.add(hl, sl, sl.target);
  sc.background = sky;
  SEA.hemi = hl;
  SEA.sun = sl;
  const W = 560,
    Hh = 440,
    q = 2,
    F = new Uint8Array(W * q * Hh * q * 4);
  for (let i = 0; i < F.length; i += 4) {
    F[i] = (1.5 / 14) * 255;
    F[i + 3] = 255;
  }
  await Promise.all(
    Object.entries(SEA_AT).map(async ([city, [px, pz]]) => {
      const m = await loadMap(city),
        [h, paint] = await Promise.all([rasterField(m), paintTerrain(m, 1)]),
        at = (x, z) =>
          h.h[
            clamp(Math.round(((h.z1 - z) / (h.z1 - h.z0)) * (h.Hh - 1)), 0, h.Hh - 1) * h.W +
              clamp(Math.round(((x - h.x0) / (h.x1 - h.x0)) * (h.W - 1)), 0, h.W - 1)
          ];
      const tex = new T.CanvasTexture(paint);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 4;
      /* middle of the land, so the island sits on its spot */
      let ax = 1e9,
        bx = -1e9,
        az = 1e9,
        bz = -1e9;
      for (let z = h.z0; z < h.z1; z += 5)
        for (let x = h.x0; x < h.x1; x += 5)
          if (at(x, z) > 0.4) {
            ax = Math.min(ax, x);
            bx = Math.max(bx, x);
            az = Math.min(az, z);
            bz = Math.max(bz, z);
          }
      const cx = (ax + bx) / 2,
        cz = (az + bz) / 2,
        rad = (Math.max(bx - ax, bz - az) / 2) * SK,
        g = new T.Group();
      g.position.set(px, 0, pz);
      const st = 3,
        nx = Math.ceil((h.x1 - h.x0) / st) + 1,
        nz = Math.ceil((h.z1 - h.z0) / st) + 1,
        P3 = new Float32Array(nx * nz * 3),
        UV = new Float32Array(nx * nz * 2),
        hh = new Float32Array(nx * nz),
        idx = [];
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = Math.min(h.x1, h.x0 + i * st),
            z = Math.max(h.z0, h.z1 - j * st),
            k = j * nx + i,
            y = (hh[k] = at(x, z));
          P3.set([(x - cx) * SK, y * SY, -(z - cz) * SK], k * 3);
          UV.set([(x - h.x0) / (h.x1 - h.x0), (z - h.z0) / (h.z1 - h.z0)], k * 2);
        }
      for (let j = 0; j < nz - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i,
            b = a + 1,
            d = a + nx,
            e = d + 1;
          if (Math.max(hh[a], hh[b], hh[d], hh[e]) > -2) idx.push(a, d, b, b, d, e);
        }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.BufferAttribute(P3, 3));
      geo.setAttribute("uv", new T.BufferAttribute(UV, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const tm = new T.MeshLambertMaterial({ map: tex }),
        land = mesh(geo, tm, 0, 0, 0, true);
      g.add(land);
      const tr = parse(m.tree).filter(([x, z], i) => i % 2 === 0 && at(x, z) > 1.2),
        cm = new T.MeshLambertMaterial({ flatShading: true, color: groundColors(m.biome)[6] }),
        im = new T.InstancedMesh(gIco(1, 0), cm, tr.length),
        M = new T.Matrix4();
      tr.forEach(([x, z, r], i) => {
        const s = clamp(r, 2.6, 4.4) * SK * 1.5;
        im.setMatrixAt(i, M.makeScale(s, s * 1.15, s).setPosition((x - cx) * SK, at(x, z) * SY + s * 0.8, -(z - cz) * SK));
      });
      im.castShadow = true;
      g.add(im);
      const hit = new T.Mesh(new T.CylinderGeometry(rad * 0.95, rad * 0.95, 10, 12), HIT);
      hit.visible = false;
      hit.position.y = 3;
      hit.userData.city = city;
      g.add(hit);
      for (let y = 0; y < Hh * q; y++) {
        const Z = y / q - Hh / 2,
          z = cz - (Z - pz) / SK;
        if (z < h.z0 || z > h.z1) continue;
        for (let x = 0; x < W * q; x++) {
          const X = x / q - W / 2,
            xx = cx + (X - px) / SK;
          if (xx < h.x0 || xx > h.x1) continue;
          const v = depthByte(at(xx, z)),
            i = (y * W * q + x) * 4;
          if (v > F[i]) F[i] = v;
        }
      }
      const b = new T.Group();
      g.add(b);
      sc.add(g);
      SEA.isl[city] = { g, b, tm, cm, hit, rad, at, cx, cz, lift: 0, sig: "" };
    })
  );
  if (!E.renderer) return;
  SEA.water = waterOf(new T.DataTexture(F, W * q, Hh * q), new T.Vector4(-W / 2, -Hh / 2, W, Hh), SHALLOW.FOREST, new T.Color(1, 1, 1));
  const w = new T.Mesh(new T.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), SEA.water);
  w.renderOrder = 2;
  sc.add(w, mesh(new T.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), mat("#2f86a3"), 0, -2.2, 0, false));
  const bt = new T.Group();
  bt.add(box(1.7, 0.7, 4, "#7a5534", 0, 0.5, 0), box(1.2, 0.5, 1.1, "#8a6240", 0, 0.7, 2.2), box(0.18, 4.2, 0.18, "#5a3a22", 0, 2.6, 0.2));
  const sail = new T.Mesh(
    new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute([0, 1.2, 0.3, 0, 4.6, 0.3, 0, 1.2, -2.4], 3)),
    new T.MeshLambertMaterial({ color: "#f4ecd8", side: T.DoubleSide })
  );
  sail.geometry.computeVertexNormals();
  bt.add(sail);
  bt.visible = false;
  bt.scale.setScalar(1.25);
  sc.add(bt);
  SEA.boat = bt;
  SEA.lay = document.createElement("div");
  SEA.lay.id = "sea8";
  E.labels.after(SEA.lay);
  SEA.sc = sc;
}

function seaWay(a, b) {
  const A = SEA_AT[a],
    B = SEA_AT[b],
    dx = B[0] - A[0],
    dz = B[1] - A[1],
    L = Math.hypot(dx, dz),
    ob = Object.keys(SEA_AT).filter((c) => c !== a && c !== b);
  let best = null,
    bd = -1;
  for (const k of [0.1, -0.1, 0.28, -0.28, 0.5, -0.5, 0.75, -0.75]) {
    const C = [(A[0] + B[0]) / 2 - dz * k, (A[1] + B[1]) / 2 + dx * k],
      pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40,
        u = 1 - t;
      pts.push([u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1]]);
    }
    let d = 1e9;
    for (const c of ob) for (const p of pts) d = Math.min(d, Math.hypot(p[0] - SEA_AT[c][0], p[1] - SEA_AT[c][1]) - SEA.isl[c].rad);
    if (d > bd) {
      bd = d;
      best = pts;
    }
    if (d > 5) break;
  }
  const ra = SEA.isl[a].rad * 0.92,
    rb = SEA.isl[b].rad * 0.92;
  return best.filter((p) => Math.hypot(p[0] - A[0], p[1] - A[1]) > ra && Math.hypot(p[0] - B[0], p[1] - B[1]) > rb);
}

export function seaSet(d) {
  if (!SEA.sc) return;
  for (const [c, o] of Object.entries(SEA.isl)) {
    const x = d.isl[c],
      sg = JSON.stringify([x.own, x.spots]);
    let e = SEA.lay.querySelector(`[data-c="${c}"]`);
    if (!e) {
      e = document.createElement("div");
      e.dataset.c = c;
      e.onclick = (ev) => {
        if (!ev.target.closest("button")) goIsland(c);
      };
      e.onpointerenter = () => {
        SEA.hov = c;
      };
      e.onpointerleave = () => {
        SEA.hov = null;
      };
      SEA.lay.appendChild(e);
    }
    e.className = "sl8" + (x.own ? "" : " no");
    if (e.h !== x.html) {
      e.h = x.html;
      e.innerHTML = x.html;
    }
    if (sg === o.sig) continue;
    o.sig = sg;
    o.b.clear();
    o.tm.color.set(x.own ? "#ffffff" : "#b3c0c8");
    o.cm.color.set(groundColors(MAPS[c].biome)[6]);
    if (!x.own) o.cm.color.multiply(CL("#b3c0c8"));
    for (const s of x.spots) {
      const g = new T.Group(),
        y = Math.max(0, o.at(s.x, s.z)) * SY,
        w = s.s * SK * 1.08;
      g.position.set((s.x - o.cx) * SK, y, -(s.z - o.cz) * SK);
      g.scale.setScalar(w);
      if (s.t === "house") {
        g.add(box(0.8, 0.62, 0.8, "#e6dac2", 0, 0.3, 0));
        const r = prism(1, 0.5, 0.96, ROOF[(s.l || 6) - 1]);
        r.position.y = 0.6;
        g.add(r);
      } else {
        g.add(box(1, 0.22, 1, s.t === "field" ? "#6d5236" : "#7a5534", 0, 0.08, 0));
        g.add(box(0.86, 0.12, 0.86, s.c, 0, 0.2, 0));
        if (s.t === "field") for (const k of [-0.29, 0, 0.29]) g.add(box(0.1, 0.18, 0.8, CL(s.c).multiplyScalar(0.8).getStyle(), k, 0.28, 0));
        else
          for (const [a, b] of [
            [-0.2, 0.1],
            [0.18, -0.2],
            [0.12, 0.24]
          ])
            g.add(box(0.2, 0.18, 0.3, "#f3eee2", a, 0.34, b));
      }
      o.b.add(g);
    }
  }
  const rs = JSON.stringify(d.routes);
  if (rs !== SEA.rs) {
    SEA.rs = rs;
    SEA.routes.forEach((r) => {
      SEA.sc.remove(r.m);
      r.m.dispose();
      r.m.material.dispose();
    });
    SEA.routes = d.routes
      .filter((r) => r.stops.length > 1)
      .map((r) => {
        const pts = [];
        for (let i = 1; i < r.stops.length; i++) pts.push(...seaWay(r.stops[i - 1], r.stops[i]), null);
        const seg = [];
        let len = 0;
        for (let i = 1; i < pts.length; i++)
          if (pts[i] && pts[i - 1]) {
            const a = pts[i - 1],
              b = pts[i],
              l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            seg.push([a, b, len, l]);
            len += l;
          }
        const n = Math.floor(len / 5),
          m = new T.InstancedMesh(
            new T.CircleGeometry(0.85, 14).rotateX(-Math.PI / 2),
            new T.MeshBasicMaterial({ color: r.col, transparent: true, opacity: 0.95, depthWrite: false }),
            n
          );
        m.renderOrder = 3;
        m.frustumCulled = false;
        SEA.sc.add(m);
        return { m, n, seg, len };
      });
  }
}

export function seaPt(r, s) {
  let g = r.seg[0];
  for (const x of r.seg) {
    if (x[2] > s) break;
    g = x;
  }
  const k = clamp((s - g[2]) / g[3], 0, 1);
  return [lerp(g[0][0], g[1][0], k), lerp(g[0][1], g[1][1], k), Math.atan2(g[1][0] - g[0][0], g[1][1] - g[0][1])];
}

export function seaFly(c) {
  const [x, z] = SEA_AT[c];
  flyTo(new T.Vector3(x, 0, z), 95);
}

export function seaFrame(t, dt, now) {
  if (now - E.lastTick > 250 || !SEA.seen) {
    E.lastTick = now;
    SEA.seen = 1;
    SEA.hemi.color.copy(E.hemi.color);
    SEA.hemi.groundColor.copy(E.hemi.groundColor);
    SEA.hemi.intensity = E.hemi.intensity;
    SEA.sun.color.copy(E.sun.color);
    SEA.sun.intensity = E.sun.intensity;
    SEA.sun.position.copy(E.sun.position).sub(E.sun.target.position);
    const a = SEA.water.uniforms,
      b = E.water.uniforms;
    a.uLight.value.copy(b.uLight.value);
    a.uNight.value = b.uNight.value;
    a.uSun.value.copy(b.uSun.value);
  }
  E.controls.target.x = clamp(E.controls.target.x, -190, 190);
  E.controls.target.z = clamp(E.controls.target.z, -140, 150);
  E.controls.target.y = 0;
  const W = E.canvas.clientWidth,
    Hh = E.canvas.clientHeight;
  for (const [c, o] of Object.entries(SEA.isl)) {
    o.lift = lerp(o.lift, SEA.hov === c ? 1 : 0, Math.min(1, dt * 9));
    o.g.scale.setScalar(1 + o.lift * 0.05);
    const e = SEA.lay.querySelector(`[data-c="${c}"]`);
    if (!e) continue;
    PV.set(o.g.position.x, 6, o.g.position.z - o.rad * 0.62);
    PV.project(E.camera);
    e.classList.toggle("hl", SEA.hov === c);
    e.style.transform = `translate(${((PV.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-PV.y * 0.5 + 0.5) * Hh).toFixed(1)}px) translate(-50%,-100%)`;
  }
  const M = new T.Matrix4();
  for (const r of SEA.routes) {
    const off = (t * 3) % 5;
    for (let i = 0; i < r.n; i++) {
      const s = i * 5 + off,
        p = seaPt(r, s),
        k = Math.min(1, s / 6, (r.len - s) / 6);
      M.makeScale(Math.max(0.01, k), 1, Math.max(0.01, k)).setPosition(p[0], 0.35, p[1]);
      r.m.setMatrixAt(i, M);
    }
    r.m.instanceMatrix.needsUpdate = true;
  }
  const r = SEA.routes[0];
  SEA.boat.visible = !!r;
  if (r) {
    const p = seaPt(r, (t * 9) % r.len);
    SEA.boat.position.set(p[0], 0.1 + Math.sin(t * 2) * 0.12, p[1]);
    SEA.boat.rotation.y = p[2];
    SEA.boat.rotation.z = Math.sin(t * 1.4) * 0.05;
  }
  E.renderer.render(SEA.sc, E.camera);
}
