// The 3D island: starts and stops it and draws the frames.
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { timerOf } from "../core/calc.js";
import { P, S, ui, unlocked } from "../core/state.js";
import { weatherState } from "../ui/view.js";
import {
  BEAMS,
  BOATS,
  BURST,
  CHIM,
  COINS,
  CV,
  E,
  FIRES,
  FLAGS,
  INN,
  POPS,
  PV,
  RABBITS,
  SEA,
  SHARED,
  SP,
  U,
  clamp,
  ease,
  freeTree,
  fresh,
  lerp,
  rnd
} from "./base.js";
import { DS, islandFocus, resetCam, viewOffset, zoom } from "./camera.js";
import { cvFit, cvFly, cvFrame, cvInput, cvOff, cvOn } from "./chestmap.js";
import { coinsFly, effectsFrame, ghostOff, ghostOn } from "./effects.js";
import { hallUnveil } from "./hall.js";
import { bindInput, bindWheel } from "./input.js";
import { onScreen, place, signsFrame, waveAt } from "./labels.js";
import { applyTime, liveHour, setTime, sunLight } from "./light.js";
import { chestLid, innFrame } from "./rooms.js";
import { seaFit, seaFly, seaFrame, seaInput, seaOff, seaOn, seaSet } from "./sea.js";
import { growPlants, sync } from "./spots.js";
import { coverWithSnow, wxBuild } from "./weather.js";
import { BUILD, clearWorld, hop, showsIsland } from "./world.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

const pace = { avg: 1 / 60, frames: 0, ratio: 1 };

/** Full speed while something moves or is being used, half speed while the island only lives on, nothing when nobody is there. */
const FULL = 13,
  HALF = 32,
  BUSY_MS = 2500,
  SLEEP_MS = 180000,
  CALM_MS = 4000;

/** How close and how low the camera may go over an island. */
export const LAND_LIMITS = { minDistance: 16, maxDistance: 620, maxPolarAngle: 1.32 };

/** Something happened: draw (again), smoothly for a moment. */
export function wake() {
  E.awakeAt = performance.now();
  if (E.raf || !E.renderer || S.tab !== "island" || ui.covered || document.hidden) return;
  if (E.dirty) sync();
  if (E.raf) return;
  E.lastFrame = E.awakeAt;
  E.raf = requestAnimationFrame(frame);
}

const UP = new T.Vector3(0, 1, 0);
function frame(now) {
  E.raf = 0;
  if (!E.renderer || S.tab !== "island" || ui.covered || document.hidden) return;
  const idle = now - E.awakeAt,
    moving = !!E.fly || !!E.hourTo || COINS.length + BURST.length + POPS.length + BEAMS.length > 0;
  if (!moving && !(E.drift && !calm.matches) && idle > (calm.matches ? CALM_MS : SLEEP_MS)) return;
  E.raf = requestAnimationFrame(frame);
  if (!E.world || SEA.wait || now - E.lastFrame < (moving || idle < BUSY_MS ? FULL : HALF)) return;
  const dt = Math.min(0.05, (now - E.lastFrame) / 1000),
    t = (now - E.startAt) / 1000;
  E.lastFrame = now;
  U.t.value = t;
  if (moving || idle < BUSY_MS) sharpness(dt);
  if (E.hourTo) {
    const k = clamp((now - E.hourTo.t0) / 2200, 0, 1);
    E.hour = lerp(E.hourTo.from, E.hourTo.to, ease(k));
    if (k >= 1) {
      E.hour = ((E.hourTo.to % 24) + 24) % 24;
      E.hourTo = null;
    }
  } else if (!E.timeMode) E.hour = liveHour();
  if (now - E.lastTick > 250 || E.hourTo) applyTime(E.hour);
  if (E.fly) {
    const k = clamp((now - E.fly.t0) / E.fly.d, 0, 1),
      e = ease(k);
    E.controls.target.lerpVectors(E.fly.ft, E.fly.tt, e);
    E.camera.position.lerpVectors(E.fly.fp, E.fly.tp, e);
    if (k >= 1) E.fly = null;
  }
  if (E.drift && !E.fly && !SEA.on && !CV.on && !calm.matches) {
    const off = E.camera.position.clone().sub(E.controls.target).applyAxisAngle(UP, dt * 0.05);
    E.camera.position.copy(E.controls.target).add(off);
  }
  E.controls.update();
  if (now - E.shadowAt > (moving || idle < 400 ? 60 : 140)) {
    E.shadowAt = now;
    E.renderer.shadowMap.needsUpdate = true;
  }
  if (SEA.on) return seaFrame(t, dt, now);
  if (CV.on) return cvFrame(t, dt, now);
  const W = E.canvas.clientWidth,
    Hh = E.canvas.clientHeight,
    tick = now - E.lastTick > 250;
  if (tick) E.lastTick = now;
  if (tick) {
    const weather = weatherState();
    if (E.weather?.kind !== weather) wxBuild(weather);
    if (E.snowy !== (weather === "snow")) coverWithSnow(!E.snowy);
  }
  spotsFrame(t, dt, now, W, Hh);
  lifeFrame(t, dt);
  signsFrame(W, Hh, tick);
  effectsFrame(t, dt, now, W, Hh);
  innFrame(t, dt, W, Hh);
  E.renderer.render(E.scene, E.camera);
}

/** Fewer pixels where the graphics card cannot keep up, more again when it can. */
function sharpness(dt) {
  pace.avg = pace.avg * 0.95 + dt * 0.05;
  if (++pace.frames <= 90) return;
  pace.frames = 0;
  const max = Math.min(devicePixelRatio, 2),
    to = pace.avg > 1 / 38 ? Math.max(0.75, pace.ratio - 0.25) : pace.avg < 1 / 46 ? Math.min(max, pace.ratio + 0.25) : pace.ratio;
  if (to !== pace.ratio) E.renderer.setPixelRatio((pace.ratio = to));
}

/** The spots: outline, lifting under the pointer, animals, plants, signs. */
function spotsFrame(t, dt, now, W, Hh) {
  const quiet = !!INN.cur || !!E.heat || S.signs === false || !!ui.visit,
    near = E.camera.position.distanceTo(E.controls.target) < 170 * DS();
  for (const o of Object.values(SP)) {
    const u = o.g.userData,
      p = P[S.city][o.kind][o.i],
      open = unlocked(o.kind, o.i),
      tm = p && o.kind === "farm" ? timerOf("farm", o.i) : null,
      ready = !!tm && tm.left <= 0,
      sel = S.sel?.[0] === o.kind && S.sel[1] === o.i,
      hov = E.hover === o;
    o.lift = lerp(o.lift, hov && !sel ? 0.5 : 0, 0.18);
    o.g.position.y = o.base + o.lift;
    let op =
        INN.cur === o ? 0 : sel ? 0.95 : ready ? 0.85 : hov ? 0.9 : quiet || !open ? 0 : Math.max(0.5, waveAt(o, now)),
      col = !sel && ready ? 0xffc94d : 0xffffff;
    if (E.heat && o.hv && !sel) {
      op = 0.95;
      col = o.hv.hex;
    }
    o.line.opacity = op;
    o.line.color.setHex(col);
    o.ring.visible = op > 0;
    if (u.labr) {
      u.labr.visible = ready;
      if (ready) {
        u.labr.position.y = 0.2 + Math.abs(Math.sin(t * 3.2 + o.i)) * 0.45;
        u.labr.rotation.y = Math.sin(t * 1.3 + o.i) * 0.5;
      }
    }
    if (u.spin) u.spin.rotation.y += dt * 1.2;
    if (u.mill) u.mill.rotation.z += dt * 0.9;
    if (u.plants) growPlants(u.plants, tm ? 0.22 + 0.78 * tm.frac : 1, t, ready);
    if (u.animals) {
      const g = tm && p.mode !== "prod" ? 0.55 + 0.45 * tm.frac : 1;
      for (const a of u.animals) {
        a.scale.setScalar(g);
        graze(a, t, dt);
      }
    }
    const cls = o.lab.classList,
      shown =
        (ready || (!quiet && cls.contains("fr8") && (o.kind === "farm" || near)) || cls.contains("hv0") || cls.contains("ghl")) &&
        onScreen(PV.copy(o.g.position).setY(o.g.position.y + (p?.type === "house" ? 15 : p ? 8 : 1.5)), W, Hh);
    o.lab.style.display = shown ? "" : "none";
    if (shown) place(o.lab, [shown[0], shown[1] - (o.lab.up8 ?? 0)]);
  }
}

/** An animal eats, walks somewhere else, eats again. */
function graze(a, t, dt) {
  const d = a.userData,
    s = d.st;
  if (s.idle > 0) {
    s.idle -= dt;
    d.head.rotation.x = lerp(d.head.rotation.x, 0.5 + 0.15 * Math.sin(t * 5 + s.ph), 0.1);
    for (const l of d.legs) l.rotation.x = lerp(l.rotation.x, 0, 0.2);
    if (s.idle <= 0) {
      s.tx = rnd(-s.b, s.b);
      s.tz = rnd(-s.b, s.b);
    }
    return;
  }
  const dx = s.tx - s.x,
    dz = s.tz - s.z,
    dd = Math.hypot(dx, dz);
  if (dd < 0.3) {
    s.idle = rnd(1, 4.5);
    return;
  }
  const st = Math.min(dd, s.sp * dt * 2.2);
  s.x += (dx / dd) * st;
  s.z += (dz / dd) * st;
  a.position.set(s.x, 0.1 + Math.abs(Math.sin(t * 9 + s.ph)) * (d.bird ? 0.25 : 0.12), s.z);
  let ry = Math.atan2(dx, dz);
  const cr = a.rotation.y;
  while (ry - cr > Math.PI) ry -= 2 * Math.PI;
  while (ry - cr < -Math.PI) ry += 2 * Math.PI;
  a.rotation.y = lerp(cr, ry, 0.15);
  d.head.rotation.x = lerp(d.head.rotation.x, 0, 0.15);
  d.legs.forEach((l, k) => (l.rotation.x = Math.sin(t * 10 + s.ph + k * Math.PI) * 0.55));
}

/** What lives around the spots: smoke, clouds, birds, boats, flags, rabbits, fireflies. */
function lifeFrame(t, dt) {
  for (const c of CHIM)
    for (const pf of c.userData.puffs) {
      const k = (t * 0.16 + pf.userData.ph) % 1;
      pf.position.set(Math.sin(k * 5 + pf.userData.ph * 9) * 0.8 + k * 2.2, k * 9, k * 0.8);
      pf.scale.setScalar(1 + k * 3.2);
      pf.material.opacity = Math.sin(k * Math.PI) * 0.55;
      pf.material.color.setScalar(lerp(0.35, 0.85, 1 - E.night));
    }
  const at = islandFocus();
  for (const c of E.world.getObjectByName("clouds").children) {
    c.position.x += c.userData.v * dt;
    if (c.position.x > 460) c.position.x = -460;
  }
  for (const b of E.world.getObjectByName("birds").children) {
    const d = b.userData;
    d.a += d.sp * dt;
    b.position.set(at.x + Math.cos(d.a) * d.r, d.h + Math.sin(t * 0.7 + d.ph) * 3, at.z + Math.sin(d.a) * d.r);
    b.rotation.y = -d.a + (d.sp > 0 ? 0 : Math.PI);
    const f = Math.sin(t * 9 + d.ph) * 0.55;
    d.lp.rotation.z = f;
    d.rp.rotation.z = -f;
  }
  BOATS.forEach((b, k) => {
    b.position.y = Math.sin(t * 1.1 + k) * 0.22;
    b.rotation.z = Math.sin(t * 0.9 + k) * 0.025;
  });
  FLAGS.forEach((f, k) => (f.rotation.y = Math.sin(t * 2.2 + k) * 0.25));
  RABBITS.forEach((r) => hop(r, dt));
  for (const f of FIRES) {
    const s = 0.85 + Math.sin(t * 11 + f.f.id) * 0.12;
    f.f.scale.set(s, s * 1.1, s);
    f.gl.material.opacity = 0.45 + Math.sin(t * 7 + f.f.id) * 0.12;
  }
  if (E.flies?.material.opacity > 0.02) {
    const a = E.flies.geometry.attributes.position,
      b = E.flies.geometry.userData.base;
    for (let i = 0; i < a.count; i++)
      a.setXYZ(i, b[i * 3] + Math.sin(t * 0.7 + i) * 2.5, b[i * 3 + 1] + Math.sin(t * 1.3 + i * 2) * 1.2, b[i * 3 + 2] + Math.cos(t * 0.6 + i) * 2.5);
    a.needsUpdate = true;
  }
  if (E.weather?.obj) {
    E.weather.obj.position.set(E.controls.target.x, 0, E.controls.target.z);
    E.weather.obj.scale.setScalar(clamp(E.camera.position.distanceTo(E.controls.target) / 220, 1, 2.6));
  }
}

/** Everything that starts fresh with each visit of the page. */
function reset() {
  Object.assign(E, fresh());
  U.t.value = 0;
  Object.assign(SEA, { on: false, wait: false, sc: null, isl: {}, hov: null, lay: null, routes: [], boat: null, water: null, seen: 0, rs: "" });
  Object.assign(CV, {
    on: false,
    sc: null,
    land: null,
    city: null,
    box: "",
    want: null,
    sig: "",
    hs: {},
    hov: null,
    near: null,
    lay: null,
    path: null,
    start: null,
    grid: null,
    ways: {},
    ws: "",
    sg: "",
    fit1: false
  });
  Object.assign(INN, { cur: null, hover: -1, hadd: false, light: null });
}

/** Starts the 3D island in `view`; null where the browser has no WebGL. */
export function mountIsland(view) {
  reset();
  E.canvas = document.createElement("canvas");
  E.canvas.id = "c3d";
  try {
    E.renderer = new T.WebGLRenderer({ canvas: E.canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  E.bind = new AbortController();
  const { signal } = E.bind;
  view.insertBefore(E.canvas, view.firstChild);
  E.labels = document.createElement("div");
  E.labels.id = "lab3d";
  E.canvas.after(E.labels);
  E.card = document.createElement("div");
  E.card.className = "card3d";
  view.appendChild(E.card);
  Object.assign(pace, { avg: 1 / 60, frames: 0, ratio: Math.min(devicePixelRatio, 2) });
  E.renderer.setPixelRatio(pace.ratio);
  E.renderer.shadowMap.enabled = true;
  E.renderer.shadowMap.type = T.PCFSoftShadowMap;
  E.renderer.shadowMap.autoUpdate = false;
  E.scene = new T.Scene();
  E.scene.fog = new T.Fog("#8fd0ea", 900, 2400);
  E.camera = new T.PerspectiveCamera(38, 1, 2, 3000);
  E.hemi = new T.HemisphereLight("#d6ecff", "#71624a", 1.5);
  E.sun = sunLight(240, 0.6);
  INN.light = new T.PointLight("#ffd9a0", 0, 26, 1.4);
  E.scene.add(E.hemi, E.sun, E.sun.target, INN.light);
  E.controls = new OrbitControls(E.camera, E.canvas);
  Object.assign(
    E.controls,
    { enableDamping: true, dampingFactor: 0.08, zoomToCursor: true, screenSpacePanning: false, zoomSpeed: 2.8, minPolarAngle: 0.12 },
    LAND_LIMITS
  );
  E.controls.addEventListener("start", () => {
    E.fly = null;
  });
  E.controls.addEventListener("change", () => {
    E.awakeAt = performance.now();
  });
  const size = new ResizeObserver(() => {
    if (!E.canvas.clientWidth) return;
    E.renderer.setSize(E.canvas.clientWidth, E.canvas.clientHeight, false);
    viewOffset();
    wake();
  });
  size.observe(E.canvas);
  signal.addEventListener("abort", () => size.disconnect());
  document.addEventListener("visibilitychange", wake, { signal });
  for (const type of ["pointermove", "pointerdown", "keydown"]) view.parentElement.addEventListener(type, wake, { signal, passive: true });
  bindInput(signal);
  bindWheel(signal);
  seaInput(signal);
  cvInput(signal);
  E.renderer.setSize(E.canvas.clientWidth, E.canvas.clientHeight, false);
  viewOffset();
  E.startAt = performance.now();
  return {
    on: true,
    wake,
    sync,
    zoom,
    wave() {
      E.wave = performance.now();
      wake();
    },
    ready: showsIsland,
    /** Behind a question over the whole page the island turns slowly; afterwards it lies as before. */
    drift(on) {
      if (!!E.drift === on) return;
      E.drift = on;
      if (!on && !SEA.on && !CV.on && !INN.cur && !calm.matches) resetCam();
      wake();
    },
    fit: () => (SEA.on ? seaFit() : CV.on ? cvFit() : resetCam()),
    room: () => (INN.cur ? [INN.cur.kind, INN.cur.i] : null),
    coins: coinsFly,
    ghost: ghostOn,
    ghostOff,
    chestLid,
    hallUnveil,
    setHeat(mode) {
      E.heat = mode || null;
      sync();
    },
    get timeMode() {
      return E.timeMode;
    },
    setTime,
    sea: seaOn,
    seaOff,
    seaSet,
    seaFly,
    inSea: () => SEA.on,
    cvOn,
    cvOff,
    cvSet(d) {
      CV.want = d;
      wake();
    },
    cvReady: () => showsIsland() && !CV.want,
    cvFly,
    cvNear: () => CV.near,
    dispose: unmountIsland
  };
}

function unmountIsland() {
  if (!E.renderer) return;
  BUILD.n++;
  cancelAnimationFrame(E.raf);
  E.raf = 0;
  E.bind.abort();
  E.controls.dispose();
  clearWorld();
  for (const s of [E.scene, SEA.sc, CV.sc]) if (s) freeTree(s);
  for (const o of SHARED) o.dispose(); // they load again with the next visit
  for (const e of [E.canvas, E.labels, E.card, SEA.lay, CV.lay]) e?.remove();
  E.renderer.dispose();
  E.renderer.forceContextLoss();
  reset();
}
