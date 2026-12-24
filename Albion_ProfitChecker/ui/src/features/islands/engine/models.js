// The models: animals, plants, houses, stations, ships.
import * as T from "three";
import { LAB } from "../core/data.js";
import { CHIM, FIRES, FLAGS, GC, LANT, bake, ball, box, gBox, gCone, gCyl, glowMat, keep, mat, mesh, prism, rnd, softTex, winMat } from "./base.js";

const CROP_SHAPE = { WHEAT: "tall", CORN: "tall", PUMPKIN: "big", CABBAGE: "round", POTATO: "root", TURNIP: "root", CARROT: "root", BEAN: "vine" };

export const ANI = {
  /* body colour, head colour, body l,w,h, leg, extras */
  CHICKEN: { bird: 1, c: "#f5f1e6", s: 0.85, comb: "#d9343a", beak: "#f2b234" },
  GOOSE: { bird: 1, c: "#f2f2ee", s: 1.15, neck: 1, beak: "#f08a24" },
  GOAT: { c: "#d9cdb7", h: "#cbbda5", l: 2.2, w: 1, t: 1.05, leg: 1.1, horn: "#7d6a55" },
  SHEEP: { c: "#f3efe6", h: "#2b2b2b", l: 2.3, w: 1.6, t: 1.5, leg: 0.85, fluffy: 1 },
  PIG: { c: "#f0a8a8", h: "#eb9b9b", l: 2.4, w: 1.4, t: 1.25, leg: 0.65, snout: "#e17e80" },
  COW: { c: "#f4f1ea", h: "#f4f1ea", l: 3.4, w: 1.6, t: 1.7, leg: 1.35, horn: "#e9dcc0", spots: "#2a2a2a" },
  HORSE: { c: "#8a5a35", h: "#7b4e2e", l: 3.2, w: 1.2, t: 1.5, leg: 1.9, mane: "#3b2616", tall: 1 },
  OX: { c: "#9a7b55", h: "#8a6c48", l: 3.4, w: 1.8, t: 1.8, leg: 1.3, horn: "#efe6d0" },
  WOLF: { c: "#6f747c", h: "#666b73", l: 2.8, w: 1.1, t: 1.15, leg: 1.3, ears: 1, tail: 1 },
  BOAR: { c: "#5a4332", h: "#4f3a2b", l: 3, w: 1.5, t: 1.5, leg: 1, horn: "#efe6d0", tusk: 1 },
  BEAR: { c: "#5b3d27", h: "#553824", l: 3.4, w: 2, t: 2, leg: 1.3, ears: 1 },
  STAG: { c: "#9b6a3f", h: "#8f603a", l: 3.2, w: 1.2, t: 1.5, leg: 2, antler: "#e2d3b5", tall: 1 },
  MOOSE: { c: "#4f3826", h: "#47321f", l: 3.6, w: 1.5, t: 1.8, leg: 2, antler: "#d8c7a4", tall: 1 },
  DRAGON: { c: "#4f7a3a", h: "#486f35", l: 3.6, w: 1.4, t: 1.3, leg: 1, tail: 1, spikes: "#c9b25a" },
  MAMMOTH: { c: "#6b4a33", h: "#614330", l: 4.4, w: 2.6, t: 2.8, leg: 2, horn: "#f0e8d6", tusk: 1 },
  COUGAR: { c: "#c79a5b", h: "#bb8f52", l: 3, w: 1, t: 1.05, leg: 1.3, ears: 1, tail: 1 },
  DRAKE: { c: "#a33b2b", h: "#922f22", l: 3.6, w: 1.6, t: 1.6, leg: 1.4, tail: 1, spikes: "#2b2b2b" },
  RAM: { c: "#efe9dc", h: "#cfc6b5", l: 2.6, w: 1.5, t: 1.6, leg: 1.1, horn: "#b89a6a", fluffy: 1 },
  MOABIRD: { bird: 1, c: "#4a6fa5", s: 2.4, neck: 1.6, beak: "#f2c14e" },
  OWL: { bird: 1, c: "#8a6a4a", s: 1.8, beak: "#e0b252" },
  SPIDER: { spider: 1, c: "#2b2230", h: "#b3262b" }
};

export const aniKey = (id) => {
  const k = Object.keys(ANI).find((k) => id.includes(k));
  return ANI[k] || ANI.WOLF;
};

export const ROOF = ["#c9a253", "#c9a253", "#b35a40", "#b4533c", "#b4533c", "#a84a3a", "#963f36", "#7f3530"];

export const JOBCOL = { gather: "#5f7f3a", craft: "#3f6fb0", merc: "#a83a32", fish: "#2f8a9a" };

const TIERC = ["#8a8f96", "#8a8f96", "#6f8a5a", "#5b86b8", "#a8433a", "#c9772f", "#d2b13c", "#e9e6df"];

const gLid = (r, len) => (GC[`l${r},${len}`] ??= keep(new T.CylinderGeometry(r, r, len, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2)));

export function station(k) {
  const g = new T.Group(),
    wall = "#e9dccb",
    tim = "#5a3a26";
  if (k === "MILL") {
    g.add(mesh(gCyl(2.6, 3.2, 6, 8), mat("#a79a8c"), 0, 3, 0));
    g.add(mesh(gCone(3.3, 3, 8), mat("#b4533c"), 0, 7.5, 0));
    const bl = new T.Group();
    bl.position.set(0, 6, 3.3);
    for (let a = 0; a < 4; a++) {
      const arm = new T.Group();
      arm.rotation.z = (a * Math.PI) / 2;
      arm.add(box(0.35, 5.4, 0.2, tim, 0, 2.7, 0));
      arm.add(box(1.4, 3.6, 0.1, "#efe6d2", 0.85, 3.3, 0.1));
      bl.add(arm);
    }
    g.add(bake(bl));
    g.userData.mill = bl;
    return bake(g, [bl]);
  }
  g.add(box(6, 3.4, 5, k === "ALCHEMIST" ? "#4d4f8e" : wall, 0, 1.7, 0));
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ])
    g.add(box(0.35, 3.4, 0.35, tim, a * 3, 1.7, b * 2.5));
  const rf = prism(7, 2.6, 6.2, k === "ALCHEMIST" ? "#5b4a7a" : "#b4533c");
  rf.position.y = 3.4;
  g.add(rf);
  g.add(box(1.2, 2, 0.15, "#4a2f1c", 0, 1, 2.55));
  if (k === "BUTCHER") for (const x of [-2, -1.2, 2]) g.add(box(0.5, 0.9, 0.5, "#a33a32", x, 2.2, 2.9));
  if (k === "COOK") {
    g.add(box(0.9, 2.4, 0.9, "#8f8578", 2, 5, -1));
    g.add(mesh(gCyl(0.9, 0.7, 1, 8), mat("#3a3a40"), -4, 0.5, 1.5));
  }
  if (k === "ALCHEMIST") {
    const gl = new T.Sprite(glowMat());
    gl.material.color.set("#7dff9a");
    gl.scale.set(5, 5, 1);
    gl.position.set(-3.8, 1.2, 1.6);
    g.add(gl);
    LANT.push(gl);
    g.add(ball(0.6, mat("#9dffb0", { emissive: "#2bd66a" }), -3.8, 1, 1.6, 1));
  }
  if (k === "SMELTER") {
    g.add(box(1.4, 4.4, 1.4, "#6d6359", 2.2, 5, -1.2));
    const gl = new T.Sprite(glowMat());
    gl.material.color.set("#ff8a3d");
    gl.scale.set(4, 4, 1);
    gl.position.set(0, 1, 2.8);
    g.add(gl);
    LANT.push(gl);
    g.add(box(1.6, 1.2, 0.2, "#ff7a2a", 0, 0.8, 2.56));
  }
  if (k === "LUMBER")
    for (let a = 0; a < 3; a++) {
      const lg = mesh(gCyl(0.45, 0.45, 4.4, 7), mat("#8a5a34"), -4.3, 0.5 + a * 0.2, -1 + a * 0.9);
      lg.rotation.x = Math.PI / 2;
      g.add(lg);
    }
  if (k === "TANNERY") {
    g.add(box(0.25, 2.6, 0.25, tim, -4.6, 1.3, -1.6));
    g.add(box(0.25, 2.6, 0.25, tim, -4.6, 1.3, 1.6));
    g.add(box(0.15, 1.8, 2.8, "#b07a4a", -4.6, 1.6, 0));
  }
  if (k === "WEAVER") for (const z of [-1, 1]) g.add(mesh(gCyl(0.7, 0.7, 1.2, 10), mat(z < 0 ? "#d9cfa8" : "#8fb3d9"), -4, 0.6, z * 1.3));
  if (k === "STABLE") {
    const hs = animal(aniKey("horse"));
    hs.position.set(-4.2, 0, 1.5);
    hs.scale.setScalar(0.8);
    g.add(hs);
  }
  return bake(g);
}

export function rabbit() {
  const g = new T.Group(),
    c = Math.random() < 0.5 ? "#d9cfc0" : "#8b7359",
    b = ball(0.6, c, 0, 0.62, 0, 1);
  b.scale.set(1, 0.9, 1.35);
  g.add(b);
  g.add(ball(0.42, c, 0, 1.15, 0.62, 1));
  for (const x of [-0.16, 0.16]) {
    const e = box(0.14, 0.8, 0.1, c, x, 1.72, 0.5);
    e.rotation.x = -0.25;
    g.add(e);
    g.add(box(0.08, 0.5, 0.04, "#f1b9b0", x, 1.72, 0.56).rotateX(-0.25));
  }
  g.add(ball(0.2, "#f6f2ea", 0, 0.72, -0.8, 1));
  g.add(ball(0.06, "#1d1d1d", 0.2, 1.22, 0.95, 1));
  g.add(ball(0.06, "#1d1d1d", -0.2, 1.22, 0.95, 1));
  bake(g);
  g.scale.setScalar(1.15);
  return g;
}

export function chest() {
  const c = new T.Group();
  c.add(box(2.6, 0.6, 2, "#9a9184", 0, 0.3, 0));
  c.add(box(2.2, 1.2, 1.5, "#7a4a2a", 0, 1.2, 0));
  const lid = mesh(new T.CylinderGeometry(0.75, 0.75, 2.2, 8, 1, false, 0, Math.PI), mat("#8a5530"), 0, 1.8, 0);
  lid.rotation.z = Math.PI / 2;
  lid.rotation.y = Math.PI / 2;
  c.add(lid);
  for (const x of [-0.8, 0.8]) c.add(box(0.18, 1.3, 1.6, "#d9a63a", x, 1.25, 0));
  c.add(box(0.4, 0.45, 0.1, "#e8c050", 0, 1.55, 0.8));
  return c;
}

export function galleon() {
  const g = new T.Group(),
    hull = "#4a2e1f";
  g.add(box(24, 4.2, 8, hull, 0, 0.6, 0));
  const bow = prism(8, 5, 4.2, hull);
  bow.rotation.set(0, 0, -Math.PI / 2);
  bow.position.set(12, 2.7, 0);
  bow.scale.set(1, 1.6, 1);
  g.add(bow);
  g.add(box(23, 0.4, 7.4, "#8a6440", 0, 2.8, 0));
  g.add(box(7, 3.4, 8.2, "#3e2618", -9, 4.3, 0));
  g.add(box(7.2, 0.5, 8.4, "#8a6440", -9, 6.1, 0));
  for (const z of [-3.9, 3.9]) g.add(box(16, 0.8, 0.3, "#5a3a24", 1.5, 3.3, z));
  g.add(box(0.6, 1.2, 6, "#c9a24a", -12.6, 4.3, 0));
  for (const [x, h] of [
    [-2, 22],
    [6, 18]
  ]) {
    g.add(box(0.6, h, 0.6, "#5a3d22", x, 2.8 + h / 2, 0));
    for (const y of [h * 0.45, h * 0.8]) {
      const sl = box(0.25, h * 0.32, 9.5, "#a8322d", x + 0.5, 2.8 + y, 0);
      g.add(sl);
      g.add(mesh(gCyl(1.6, 1.6, 0.3, 12), mat("#f1e6c8"), x + 0.7, 2.8 + y, 0, false).rotateZ(Math.PI / 2));
    }
    g.add(box(0.2, 1.2, 2.4, "#a8322d", x, 3.4 + h, 1.2));
  }
  g.add(box(14, 0.2, 0.2, "#3a2a1a", 15, 9, 0).rotateZ(-0.5));
  return bake(g);
}

export function rowboat() {
  const b = new T.Group();
  b.add(box(5.5, 0.9, 2, "#6b4a2c", 0, 0.2, 0));
  b.add(box(5, 0.2, 1.6, "#8a6440", 0, 0.6, 0));
  b.add(box(0.3, 0.2, 1.6, "#5a3d22", 0.6, 0.8, 0));
  return bake(b);
}

export function dummy() {
  const d = new T.Group();
  d.add(box(0.4, 3.6, 0.4, "#7a5534", 0, 1.8, 0));
  d.add(box(3, 0.35, 0.35, "#7a5534", 0, 3, 0));
  d.add(box(1.5, 1.8, 0.9, "#4a4a55", 0, 2.6, 0));
  d.add(ball(0.6, "#c9b28a", 0, 3.9, 0, 1));
  d.add(box(1.7, 0.4, 1.1, "#6b2a2a", 0, 3.4, 0));
  return d;
}

export function kiosk() {
  const k = new T.Group();
  for (const x of [-1.8, 1.8]) k.add(box(0.45, 4.6, 0.45, "#6b4628", x, 2.3, 0));
  const r = prism(2.8, 1.8, 5, "#b4533c");
  r.position.y = 4.6;
  k.add(r);
  k.add(box(2.6, 1.8, 0.2, "#c9b38a", 0, 2.4, 0));
  k.add(box(2.2, 1.3, 0.1, "#efe6d2", 0, 2.4, 0.12));
  return k;
}

export function personFig(c, x, y, z, s = 1) {
  const g = new T.Group();
  g.add(box(0.9 * s, 1.5 * s, 0.6 * s, c, 0, 0.95 * s, 0));
  g.add(ball(0.48 * s, "#f1c9a0", 0, 2.05 * s, 0, 1));
  g.add(box(0.3 * s, 0.7 * s, 0.3 * s, "#3b2c20", -0.22 * s, 0.25 * s, 0));
  g.add(box(0.3 * s, 0.7 * s, 0.3 * s, "#3b2c20", 0.22 * s, 0.25 * s, 0));
  g.position.set(x, y, z);
  return g;
}

export function plant(sd, herb) {
  const g = new T.Group(),
    c = sd.color,
    kind = herb ? "herb" : CROP_SHAPE[sd.k] || "root";
  if (kind === "tall") {
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26,
        r = k ? 0.7 : 0;
      const st = box(0.28, 3.2, 0.28, c, Math.cos(a) * r, 1.6, Math.sin(a) * r);
      st.rotation.z = rnd(-0.12, 0.12);
      g.add(st);
      g.add(box(0.5, 0.9, 0.5, c, Math.cos(a) * r, 3.3, Math.sin(a) * r));
    }
  } else if (kind === "big") {
    g.add(mesh(gCone(1.4, 0.7, 6), mat("#4f8a35"), 0, 0.35, 0));
    const b = ball(1.35, c, 0, 1, 0, 1);
    b.scale.y = 0.72;
    g.add(b);
    g.add(box(0.22, 0.7, 0.22, "#5c7a2a", 0, 2, 0));
  } else if (kind === "round") {
    g.add(ball(1.2, "#5e9e46", 0, 0.9, 0, 1));
    g.add(ball(0.85, c, 0, 1.25, 0, 1));
  } else if (kind === "vine") {
    g.add(box(0.18, 2.8, 0.18, "#7a5a32", 0, 1.4, 0));
    g.add(ball(0.8, "#4e9a3c", 0, 1.8, 0));
    g.add(ball(0.35, c, 0.5, 1.3, 0.3));
    g.add(ball(0.35, c, -0.4, 2.2, -0.2));
  } else if (kind === "herb") {
    g.add(ball(1, "#3f7a3c", 0, 0.8, 0));
    for (let k = 0; k < 4; k++) g.add(ball(0.32, c, Math.cos(k * 1.6) * 0.8, 1.35 + (k % 2) * 0.25, Math.sin(k * 1.6) * 0.8));
  } else {
    g.add(mesh(gCone(0.9, 1.9, 5), mat("#4e9a3c"), 0, 1.25, 0));
    g.add(ball(0.5, c, 0, 0.35, 0));
  }
  return g;
}

export function animal(d) {
  const g = new T.Group(),
    legs = [],
    head = new T.Group();
  let body;
  if (d.bird) {
    const s = d.s;
    body = ball(0.75 * s, d.c, 0, 1 * s, 0, 1);
    body.scale.set(1, 0.85, 1.25);
    g.add(body);
    head.position.set(0, 1.55 * s + (d.neck || 0) * 0.5 * s, 0.55 * s);
    if (d.neck) head.add(box(0.3 * s, d.neck * s, 0.3 * s, d.c, 0, -d.neck * 0.45 * s, 0));
    head.add(ball(0.38 * s, d.c, 0, 0, 0, 1));
    head.add(box(0.22 * s, 0.18 * s, 0.5 * s, d.beak, 0, -0.05 * s, 0.4 * s));
    if (d.comb) head.add(box(0.12 * s, 0.35 * s, 0.35 * s, d.comb, 0, 0.38 * s, 0));
    for (const x of [-0.25, 0.25]) {
      const l = box(0.12 * s, 0.6 * s, 0.12 * s, d.beak, x * s, 0.3 * s, 0);
      legs.push(l);
      g.add(l);
    }
  } else if (d.spider) {
    body = ball(1.3, d.c, 0, 1.3, -0.6, 1);
    body.scale.set(1, 0.8, 1.2);
    g.add(body);
    head.position.set(0, 1.1, 0.9);
    head.add(ball(0.7, d.c, 0, 0, 0, 1));
    head.add(ball(0.18, d.h, 0.25, 0.2, 0.55));
    head.add(ball(0.18, d.h, -0.25, 0.2, 0.55));
    for (let k = 0; k < 8; k++) {
      const side = k < 4 ? -1 : 1,
        z = (k % 4) * 0.5 - 0.9,
        l = box(2.2, 0.16, 0.16, d.c, side * 1.3, 0.9, z);
      l.rotation.z = side * 0.55;
      legs.push(l);
      g.add(l);
    }
  } else {
    const { l, w, t, leg } = d;
    body = box(w, t, l, d.c, 0, leg + t / 2, 0);
    g.add(body);
    if (d.fluffy) {
      for (let k = 0; k < 5; k++) g.add(ball(w * 0.45, d.c, rnd(-w * 0.25, w * 0.25), leg + t * 0.75, -l / 2 + (k * l) / 4.5));
    }
    if (d.spots) {
      g.add(box(w + 0.04, t * 0.5, l * 0.3, d.spots, 0, leg + t * 0.6, -l * 0.15));
      g.add(box(w * 0.6, t * 0.4, l * 0.2, d.spots, w * 0.25, leg + t * 0.4, l * 0.25));
    }
    if (d.mane) g.add(box(0.25, t * 0.9, l * 0.4, d.mane, 0, leg + t * 1.15, l * 0.25));
    if (d.spikes) for (let k = 0; k < 4; k++) g.add(mesh(gCone(0.25, 0.7, 4), mat(d.spikes), 0, leg + t + 0.3, -l / 2 + 0.5 + (k * l) / 4));
    const hs = Math.min(w, t) * 0.85;
    head.position.set(0, leg + t * (d.tall ? 1.25 : 0.85), l / 2 + hs * 0.35);
    head.add(box(hs * 0.9, hs, hs * 1.15, d.h, 0, 0, hs * 0.3));
    if (d.tall) head.add(box(hs * 0.6, hs * 1.1, hs * 0.6, d.c, 0, -hs * 0.6, -hs * 0.2));
    if (d.snout) head.add(box(hs * 0.5, hs * 0.4, 0.3, d.snout, 0, -hs * 0.1, hs * 0.95));
    if (d.horn)
      for (const x of [-1, 1]) {
        const h = box(0.18, d.tusk ? 0.2 : 0.7, d.tusk ? 1.1 : 0.18, d.horn, x * hs * 0.35, d.tusk ? -hs * 0.35 : hs * 0.6, d.tusk ? hs * 0.9 : 0);
        h.rotation.z = d.tusk ? 0 : x * -0.4;
        head.add(h);
      }
    if (d.antler)
      for (const x of [-1, 1]) {
        const a = box(0.18, 1.6, 0.18, d.antler, x * hs * 0.5, hs * 1.2, 0);
        a.rotation.z = x * -0.5;
        head.add(a);
        head.add(box(1, 0.18, 0.18, d.antler, x * hs * 1.1, hs * 1.6, 0));
      }
    if (d.ears) for (const x of [-1, 1]) head.add(mesh(gCone(0.22, 0.55, 4), mat(d.h), x * hs * 0.32, hs * 0.7, 0));
    if (d.tail) {
      const tl = box(0.25, 0.25, l * 0.45, d.c, 0, leg + t * 0.8, -l / 2 - l * 0.2);
      tl.rotation.x = 0.35;
      g.add(tl);
    }
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ]) {
      const lg = new T.Group();
      lg.position.set(x * w * 0.32, leg, z * l * 0.36);
      lg.add(box(0.32 * Math.max(1, w * 0.45), leg, 0.32 * Math.max(1, w * 0.45), d.h, 0, -leg / 2, 0));
      legs.push(lg);
      g.add(lg);
    }
  }
  g.add(bake(head));
  bake(g, [head, ...legs]);
  g.userData = { legs, head, bird: !!d.bird };
  return g;
}

export function fence(g, s, c, y = 0, gap = false) {
  const h = s / 2 - 0.3,
    m = mat(c);
  for (const [a, b, w, d] of [
    [0, -h, s - 0.2, 0.22],
    [0, h, s - 0.2, 0.22],
    [-h, 0, 0.22, s - 0.2],
    [h, 0, 0.22, s - 0.2]
  ]) {
    if (gap && b === h) {
      for (const x of [-1, 1]) {
        g.add(box(s * 0.36, 0.22, 0.22, m, x * s * 0.32, y + 0.9, b));
        g.add(box(s * 0.36, 0.22, 0.22, m, x * s * 0.32, y + 1.6, b));
      }
      continue;
    }
    g.add(box(w, 0.22, d, m, a, y + 0.9, b));
    g.add(box(w, 0.22, d, m, a, y + 1.6, b));
  }
  for (let k = 0; k <= 4; k++)
    for (const sg of [-1, 1]) {
      const t = -h + (k * h) / 2;
      if (!(gap && sg === 1 && k === 2)) g.add(box(0.36, 2.1, 0.36, "#7a5534", t, y + 1.05, sg * h));
      if (k && k < 4) g.add(box(0.36, 2.1, 0.36, "#7a5534", sg * h, y + 1.05, t));
    }
}

export function laborerFig(p) {
  const l = LAB.find((x) => x.k === p.lab) || {},
    g = personFig(JOBCOL[l.kind] || "#5f7f3a", 0, 0, 0, 1.15);
  const bk = box(0.9, 1.1, 0.25, "#e8d9b0", 0, 1.3, 0.45);
  g.add(bk);
  return g;
}

export function cup(c, lvl) {
  const g = new T.Group(),
    m = mat(c, { emissive: lvl === 3 ? "#5a4108" : lvl === 2 ? "#2a2f36" : "#3a1e0a" });
  g.add(box(2, 1.4, 2, "#9a9184", 0, 0.7, 0));
  g.add(box(2.3, 0.25, 2.3, "#b3aa9b", 0, 1.5, 0));
  g.add(mesh(gCyl(0.25, 0.6, 0.9, 8), m, 0, 2.05, 0));
  g.add(mesh(gCyl(0.95, 0.35, 1.4, 10), m, 0, 3.2, 0));
  for (const x of [-1, 1]) {
    const h = mesh(new T.TorusGeometry(0.45, 0.12, 6, 10, Math.PI), m, x * 0.95, 3.3, 0);
    h.rotation.z = (x * -Math.PI) / 2;
    g.add(h);
  }
  return g;
}

function brazier(x, z) {
  const g = new T.Group();
  g.add(mesh(gCyl(0.35, 0.5, 3, 8), mat("#4a4440"), 0, 1.5, 0));
  g.add(mesh(gCyl(1.3, 0.7, 1, 10), mat("#5a524c"), 0, 3.3, 0));
  const f = mesh(gCone(0.9, 2.2, 7), mat("#ff9a3c", { emissive: "#ff6a00" }), 0, 4.6, 0, false);
  g.add(f);
  const gl = new T.Sprite(glowMat());
  gl.material.color.set("#ff9a3c");
  gl.scale.set(12, 12, 1);
  gl.position.y = 4.6;
  g.add(gl);
  FIRES.push({ f, gl });
  g.position.set(x, 0, z);
  return g;
}

export function hallModel() {
  const g = new T.Group(),
    stone = "#cfc4ae",
    trim = "#efe6d2",
    red = "#8e2a26";
  g.add(box(28, 1.4, 22, "#8f8778", 0, 0.7, 0));
  g.add(box(14, 0.7, 3, "#9a9184", 0, 0.35, 12.2));
  g.add(box(20, 9, 11, stone, 0, 1.4 + 4.5, -4));
  const r = prism(23, 5, 13, red);
  r.position.set(0, 10.4, -4);
  g.add(r);
  g.add(box(22, 1, 1.8, trim, 0, 10.9, 2.6));
  const ped = prism(22, 3, 1.8, trim);
  ped.position.set(0, 11.4, 2.6);
  g.add(ped);
  for (let k = 0; k < 6; k++) {
    const x = -9 + k * 3.6;
    g.add(mesh(gCyl(0.75, 0.85, 8.6, 10), mat(trim), x, 1.4 + 4.3, 2.6));
    g.add(box(2, 0.5, 2, trim, x, 1.65, 2.6));
  }
  g.add(box(4.2, 6, 0.4, "#3a2416", 0, 1.4 + 3, 1.55));
  g.add(box(4.6, 0.5, 0.5, "#c9a227", 0, 7.6, 1.6));
  for (const s of [-1, 1]) {
    const sw = new T.Group();
    sw.add(box(0.35, 4.2, 0.2, "#d6dde4", 0, 0, 0));
    sw.add(box(1.6, 0.3, 0.3, "#c9a227", 0, -1.4, 0));
    sw.add(box(0.3, 0.9, 0.3, "#5a3a22", 0, -2, 0));
    sw.rotation.z = s * 0.75;
    sw.position.set(0, 12.6, 3.6);
    g.add(sw);
  }
  for (const x of [-7.2, -3.6, 3.6, 7.2]) {
    const b = box(2.2, 5, 0.15, red, x, 6.4, 3.7);
    g.add(b);
    g.add(box(0.8, 0.8, 0.1, "#e0b252", x, 6.6, 3.8));
  }
  for (const x of [-8, 8]) {
    const pole = new T.Group();
    pole.add(box(0.25, 7, 0.25, "#5a3a22", 0, 3.5, 0));
    const fl = box(0.08, 2.4, 3.4, red, 0, 5.6, 1.7);
    pole.add(fl);
    pole.position.set(x, 12, -6);
    g.add(pole);
    FLAGS.push(fl);
  }
  g.add(brazier(-11.5, 9.5));
  g.add(brazier(11.5, 9.5));
  return bake(g, [...FLAGS, ...FIRES.map((f) => f.f)]);
}

export function bed(t) {
  const g = new T.Group(),
    wood = "#6d4728",
    c = TIERC[t - 1];
  g.add(box(1.6, 0.35, 2.7, wood, 0, 0.28, 0));
  g.add(box(1.45, 0.28, 2.5, "#efe7d6", 0, 0.56, 0));
  g.add(box(1.5, 0.14, 1.65, c, 0, 0.71, 0.45));
  g.add(box(1.5, 0.1, 0.22, "#f4eee0", 0, 0.76, -0.45));
  g.add(box(1.05, 0.2, 0.5, "#ffffff", 0, 0.78, -0.92));
  g.add(box(1.75, 1.35, 0.18, wood, 0, 0.72, -1.38));
  g.add(box(1.75, 0.7, 0.16, wood, 0, 0.42, 1.38));
  for (const x of [-0.8, 0.8]) g.add(ball(0.13, t >= 7 ? "#d9a63a" : wood, x, 1.46, -1.38, 1));
  return g;
}

export function table(t) {
  const g = new T.Group(),
    wood = "#83562f";
  g.add(box(3, 0.16, 1.5, wood, 0, 1.02, 0));
  for (const [x, z] of [
    [-1.25, -0.55],
    [1.25, -0.55],
    [-1.25, 0.55],
    [1.25, 0.55]
  ])
    g.add(box(0.18, 0.95, 0.18, "#6d4728", x, 0.48, z));
  g.add(box(0.7, 0.03, 1.52, TIERC[t - 1], 0, 1.12, 0));
  for (const z of [-1.15, 1.15]) {
    g.add(box(2.5, 0.12, 0.5, "#6d4728", 0, 0.55, z));
    for (const x of [-1, 1]) g.add(box(0.14, 0.5, 0.4, "#5a3a22", x, 0.26, z));
  }
  g.add(mesh(gCyl(0.26, 0.2, 0.1, 10), mat("#d8d2c4"), -0.8, 1.15, 0.2));
  g.add(mesh(gCyl(0.12, 0.1, 0.26, 8), mat("#b98b4a"), -0.35, 1.23, -0.3));
  g.add(ball(0.13, "#c4452f", -0.8, 1.26, 0.2, 1));
  g.add(mesh(gCyl(0.06, 0.06, 0.3, 6), mat("#f3ead2"), 0.7, 1.25, 0));
  g.add(ball(0.07, mat("#ffe2a0", { emissive: "#ffb347" }), 0.7, 1.46, 0, 1));
  return g;
}

export function chestBox(col) {
  const g = new T.Group(),
    wood = mat("#7a4a2a"),
    met = mat("#c79a3a");
  g.add(box(1.7, 0.8, 1.05, wood, 0, 0.4, 0));
  for (const x of [-0.62, 0.62]) g.add(box(0.12, 0.84, 1.1, met, x, 0.42, 0));
  g.add(box(1.74, 0.1, 1.09, met, 0, 0.05, 0));
  g.add(box(1.5, 0.06, 0.86, mat("#2a1a0e"), 0, 0.79, 0));
  const gold = new T.Group();
  for (const [x, z, r] of [
    [-0.4, 0, 0.2],
    [0, 0.1, 0.24],
    [0.42, -0.05, 0.19],
    [0.18, -0.2, 0.17],
    [-0.2, -0.18, 0.18]
  ])
    gold.add(ball(r, mat("#f0c04a", { emissive: "#5a4108" }), x, 0.78, z, 0));
  gold.visible = false;
  g.add(gold);
  const piv = new T.Group();
  piv.position.set(0, 0.8, -0.52);
  const lid = mesh(gLid(0.53, 1.7), mat("#8a5530"), 0, 0, 0.52);
  piv.add(lid);
  for (const x of [-0.62, 0.62]) piv.add(mesh(gLid(0.56, 0.12), met, x, 0, 0.52));
  piv.add(box(0.26, 0.32, 0.08, met, 0, -0.02, 1.07));
  g.add(piv);
  if (col) g.add(box(0.5, 0.34, 0.05, col, 0, 0.4, 0.55));
  return { g, piv, gold, open: 0, to: 0 };
}

function wallG(len, h, out, inn, ry, x, z) {
  const g = new T.Group();
  g.position.set(x, 0.8, z);
  g.rotation.y = ry; /* +z of the group points outside */
  const b = new T.Group();
  b.add(box(len, h, 0.16, out, 0, h / 2, 0.08));
  b.add(box(len, h, 0.12, inn, 0, h / 2, -0.06));
  g.add(b);
  const dec = new T.Group();
  g.add(dec);
  b.add(box(len - 0.1, 0.22, 0.1, "#6b4526", 0, 0.11, -0.16));
  b.add(box(len - 0.1, 0.24, 0.12, "#5a3a26", 0, h - 0.12, -0.16));
  for (const x of [-len * 0.26, len * 0.26]) {
    b.add(box(0.2, h, 0.1, "#5a3a26", x, h / 2, -0.16));
  }
  b.add(box(1.5, 1.35, 0.08, "#5a3a26", 0, h * 0.56, -0.15));
  b.add(box(1.24, 1.1, 0.1, mat("#fbe3ad", { emissive: "#8a6a2c" }), 0, h * 0.56, -0.16));
  b.add(box(0.09, 1.1, 0.12, "#5a3a26", 0, h * 0.56, -0.17));
  bake(b);
  g.userData = { b, dec, n: new T.Vector3(Math.sin(ry), 0, Math.cos(ry)), c: 0, h };
  return g;
}

export function house(p, s) {
  const g = new T.Group(),
    shell = new T.Group(),
    t = p.t,
    f = 0.86 + t * 0.02,
    w = 9.4 * f,
    d = 9 * f,
    h1 = 2.9 * f,
    h2 = 2.4 * f,
    tim = "#5a3a26",
    rc = ROOF[t - 1] || "#b4533c",
    top = 0.8 + h1 + h2;
  g.add(box(w + 0.7, 0.8, d + 0.7, "#8f8477", 0, 0.4, 0));
  /* ground floor: four walls that can drop */
  const W4 = [
    wallG(w, h1, "#4d4f8e", "#d9cbb0", 0, 0, d / 2),
    wallG(d, h1, "#4d4f8e", "#cfc0a4", Math.PI / 2, w / 2, 0),
    wallG(w, h1, "#4d4f8e", "#d9cbb0", Math.PI, 0, -d / 2),
    wallG(d, h1, "#4d4f8e", "#cfc0a4", -Math.PI / 2, -w / 2, 0)
  ];
  W4.forEach((x) => g.add(x));
  const [F, Rt, , Lf] = W4;
  F.userData.dec.add(box(1.5, 2.2, 0.14, "#4a2f1c", -w * 0.18, 1.1, 0.2));
  F.userData.dec.add(mesh(gBox(1.1, 1.2, 0.12), winMat, w * 0.22, h1 * 0.55, 0.2, false));
  for (const q of [Rt, Lf]) for (const x of [-d * 0.22, d * 0.22]) q.userData.dec.add(mesh(gBox(0.95, 1.1, 0.12), winMat, x, h1 * 0.55, 0.2, false));
  const posts = [
    [-1, -1, 2, 3],
    [1, -1, 2, 1],
    [-1, 1, 0, 3],
    [1, 1, 0, 1]
  ].map(([a, b, i, j]) => {
    const q = new T.Group();
    q.position.set(a * (w / 2 + 0.08), 0.8, b * (d / 2 + 0.08));
    q.add(box(0.42, h1, 0.42, tim, 0, h1 / 2, 0));
    q.userData = [i, j];
    g.add(q);
    return q;
  });
  g.add(mesh(gCyl(1.7 * f, 2 * f, 0.8, 10), mat("#a79a8c"), -w * 0.18, 0.4, d / 2 + 0.7));
  /* everything above */
  shell.add(box(w + 0.7, h2, d + 0.7, "#e9dccb", 0, 0.8 + h1 + h2 / 2, 0));
  shell.add(box(w + 0.9, 0.4, d + 0.9, tim, 0, 0.8 + h1, 0));
  shell.add(box(w + 0.8, 0.3, d + 0.8, tim, 0, top, 0));
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ])
    shell.add(box(0.45, h2, 0.45, tim, a * (w / 2 + 0.2), 0.8 + h1 + h2 / 2, b * (d / 2 + 0.2)));
  for (const sx of [-1, 1]) {
    const br = box(0.3, h2 * 1.15, 0.2, tim, sx * w * 0.25, 0.8 + h1 + h2 / 2, d / 2 + 0.4);
    br.rotation.z = sx * 0.55;
    shell.add(br);
  }
  for (const x of [-w * 0.32, 0, w * 0.32]) shell.add(mesh(gBox(0.9, 1, 0.15), winMat, x, 0.8 + h1 + h2 * 0.5, d / 2 + 0.42, false));
  for (const z of [-d * 0.22, d * 0.22]) shell.add(mesh(gBox(0.15, 1, 0.9), winMat, w / 2 + 0.42, 0.8 + h1 + h2 * 0.5, z, false));
  const roof = mesh(gCone(1, 1, 4), mat(rc));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set((w + 1.9) / 1.414, 5 * f, (d + 1.9) / 1.414);
  roof.position.y = top + 2.5 * f;
  shell.add(roof);
  const dm = new T.Group();
  dm.position.set(w * 0.12, top + 1.2, d / 2 - 0.5);
  dm.add(box(2.2, 1.6, 2, "#e9dccb", 0, 0, 0));
  dm.add(mesh(gBox(1, 0.8, 0.15), winMat, 0, 0, 1.02, false));
  const dr = prism(2.8, 1.3, 2.6, rc);
  dr.rotation.y = Math.PI / 2;
  dr.position.y = 0.8;
  dm.add(dr);
  shell.add(dm);
  shell.add(box(1.2, 3.4, 1.2, "#8f8578", w * 0.26, top + 2.6 * f, -d * 0.18));
  shell.add(box(1.6, 0.6, 1.6, "#a59a8a", w * 0.26, top + 4.5 * f, -d * 0.18));
  const sp = new T.Group();
  sp.position.set(w * 0.26, top + 5.1 * f, -d * 0.18);
  shell.add(sp);
  CHIM.push(sp);
  sp.userData.puffs = [];
  for (let k = 0; k < 6; k++) {
    const pf = new T.Sprite(new T.SpriteMaterial({ map: softTex, color: "#d9d4cc", transparent: true, depthWrite: false, opacity: 0 }));
    pf.userData.ph = k / 6;
    sp.add(pf);
    sp.userData.puffs.push(pf);
  }
  if (t >= 7) {
    const th = top + 0.6;
    shell.add(mesh(gCyl(1.35, 1.35, h2 + 0.8, 8), mat("#e3d6ba"), -w / 2 + 0.2, th - h2 / 2, d / 2 - 0.4));
    shell.add(mesh(gCone(1.8, 2.8, 8), mat(rc), -w / 2 + 0.2, th + 1.8, d / 2 - 0.4));
  }
  g.add(shell);
  for (const z of [d / 2 - 0.6, d / 2 - 1.8]) g.add(mesh(gCyl(0.5, 0.45, 1.1, 8), mat("#7a5232"), w / 2 + 0.95, 0.55, z));
  g.add(box(0.2, 2.6, 0.2, "#4a3a2a", w / 2 + 0.4, 1.3, d / 2 + 0.9));
  const bulb = ball(0.26, mat("#ffe2a0", { emissive: "#ffb347" }), w / 2 + 0.4, 2.75, d / 2 + 0.9);
  g.add(bulb);
  const glow = new T.Sprite(glowMat());
  glow.scale.set(5, 5, 1);
  glow.position.copy(bulb.position);
  g.add(glow);
  LANT.push(glow);
  bake(shell);
  for (const x of W4) bake(x.userData.dec);
  bake(g, [shell, ...W4, ...posts]);
  Object.assign(g.userData, { shell, walls: W4, posts, w, d, k: 0, room: null });
  return g;
}

export function dress(m, kind) {
  const c = JOBCOL[kind] || "#5f7f3a",
    skin = "#f1c9a0";
  for (const x of [-0.55, 0.55]) {
    m.add(box(0.22, 0.85, 0.3, c, x, 1.05, 0.02));
    m.add(ball(0.13, skin, x, 0.6, 0.04, 1));
  }
  m.add(box(0.92, 0.14, 0.62, "#4a3322", 0, 0.72, 0));
  for (const x of [-0.15, 0.15]) m.add(ball(0.05, "#2a1d14", x, 1.98, 0.42, 0));
  if (kind === "gather") {
    m.add(mesh(gCyl(0.74, 0.78, 0.08, 12), mat("#d8bd7a"), 0, 2.22, 0));
    m.add(mesh(gCyl(0.36, 0.44, 0.3, 10), mat("#d8bd7a"), 0, 2.38, 0));
  } else if (kind === "craft") {
    m.add(box(0.66, 0.95, 0.06, "#8a5a34", 0, 1, 0.33));
    m.add(mesh(gCyl(0.4, 0.5, 0.22, 10), mat("#4a3322"), 0, 2.36, -0.03));
  } else {
    m.add(mesh(gCyl(0.3, 0.52, 0.34, 8), mat("#9aa0a8"), 0, 2.32, 0));
    m.add(box(0.1, 0.3, 0.1, "#9aa0a8", 0, 2.02, 0.46));
  }
}
