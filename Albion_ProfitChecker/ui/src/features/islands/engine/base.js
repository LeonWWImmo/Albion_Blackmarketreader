// Shared by the 3D island: the running state, shapes and materials every model uses.
import * as T from "three";

/** The running engine: the renderer, what is on screen and what it is doing. */
export const E = {};
export const fresh = () => ({
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  canvas: null,
  labels: null,
  card: null,
  hemi: null,
  sun: null,
  stars: null,
  flies: null,
  world: null,
  spots: null,
  field: null,
  built: null,
  water: null,
  terrain: null,
  ahead: 0,
  heat: null,
  ghost: null,
  bank: null,
  pile: null,
  tier: -1,
  crowns: null,
  crownColors: null,
  weather: null,
  snowy: false,
  taken: [],
  hover: null,
  lastSel: null,
  fly: null,
  night: 0,
  hour: 12,
  hourTo: null,
  timeMode: 0,
  lastTick: 0,
  focus: null,
  fitDist: 450,
  hotPoi: null,
  wave: 0,
  hall: null,
  trunks: null,
  raf: 0,
  dirty: false,
  awakeAt: 0,
  shadowAt: 0,
  bind: null,
  lastFrame: 0,
  startAt: 0
});

export const SHARED = new Set();

/** Marks what every island uses again: it stays loaded until the page is left. */
export const keep = (o) => (SHARED.add(o), o);

const MC = {};

export const GC = {};

function canvasTex(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return keep(t);
}

export const loadImg = (src) =>
  new Promise((done, failed) => {
    const i = new Image();
    i.onload = () => done(i);
    i.onerror = () => failed(new Error("picture not readable"));
    i.src = src;
  });

/** The sky's colour, also mirrored in the water. */
export const sky = new T.Color();

/** What hit boxes are made of; they are never drawn. */
export const HIT = keep(new T.MeshBasicMaterial());

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const lerp = (a, b, t) => a + (b - a) * t;

export const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export const rnd = (a, b) => a + Math.random() * (b - a);

export const parse = (s) => (s ? s.split(";").map((r) => r.split(",").map(Number)) : []);

export const FLAGS = [];

export const RABBITS = [];

export const COINS = [];

export const STAND = { g: null };

export const BOATS = [];

export const CLOUDS = [];

export const U = { t: { value: 0 } };

export const SP = {};

export const PICK = [];

export const POIPICK = [];

export const CHIM = [];

export const BURST = [];

export const LANT = [];

export const mat = (c, o) => (MC[c + (o ? JSON.stringify(o) : "")] ??= keep(new T.MeshLambertMaterial({ color: c, flatShading: true, ...o })));

/** One material for everything baked: the colours lie in the shapes. */
const PAINT = keep(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
const plain = (m) => m === MC[`#${m.color?.getHexString()}`] || m === PAINT;

/**
 * Makes one mesh of all the still parts of a model, so the graphics card gets one call instead of
 * dozens. What is listed in `moving` stays as it is, with everything in it; so do pictures and sprites
 * (only flat shaded materials work without the normals, which are left out).
 */
export function bake(root, moving = []) {
  const still = new Map();
  const visit = (o) => {
    if (moving.includes(o) || !o.visible) return;
    o.children.forEach(visit);
    if (!o.isMesh || o.isInstancedMesh || o === root || !SHARED.has(o.material) || !o.material.flatShading) return;
    const material = plain(o.material) ? PAINT : o.material;
    const key = `${material.uuid} ${o.castShadow}`;
    if (!still.has(key)) still.set(key, { material, castShadow: o.castShadow, parts: [] });
    still.get(key).parts.push(o);
  };
  visit(root);
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  for (const { material, castShadow, parts } of still.values()) {
    if (parts.length < 2) continue;
    const baked = new T.Mesh(joined(parts, toRoot, material === PAINT), material);
    baked.castShadow = castShadow;
    baked.receiveShadow = true;
    for (const o of parts) {
      let from = o.parent;
      from.remove(o);
      while (from !== root && !from.children.length && !Object.keys(from.userData).length) {
        const up = from.parent;
        up.remove(from);
        from = up;
      }
      if (!SHARED.has(o.geometry)) o.geometry.dispose();
    }
    root.add(baked);
  }
  return root;
}
/** Flat shading works the normals out by itself: places and colours are all that is needed. */
function joined(parts, toRoot, painted) {
  let points = 0,
    corners = 0;
  for (const { geometry: g } of parts) {
    points += g.attributes.position.count;
    corners += g.index?.count ?? g.attributes.position.count;
  }
  const at = new Float32Array(points * 3),
    color = painted ? new Float32Array(points * 3) : null,
    index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners),
    v = new T.Vector3(),
    m = new T.Matrix4();
  let p = 0,
    c = 0;
  for (const o of parts) {
    const { position, color: own } = o.geometry.attributes,
      first = p;
    m.multiplyMatrices(toRoot, o.matrixWorld);
    for (let i = 0; i < position.count; i++, p++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m).toArray(at, p * 3);
      if (color) (own ? v.fromBufferAttribute(own, i) : o.material.color).toArray(color, p * 3);
    }
    const n = o.geometry.index?.count ?? position.count;
    for (let i = 0; i < n; i++) index[c++] = first + (o.geometry.index ? o.geometry.index.getX(i) : i);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(at, 3));
  if (color) g.setAttribute("color", new T.BufferAttribute(color, 3));
  g.setIndex(new T.BufferAttribute(index, 1));
  return g;
}

export const gBox = (w, h, d) => (GC[`b${w},${h},${d}`] ??= keep(new T.BoxGeometry(w, h, d)));

export const gIco = (r, d = 0) => (GC[`i${r},${d}`] ??= keep(new T.IcosahedronGeometry(r, d)));

export const gCyl = (a, b, h, n = 6) => (GC[`c${a},${b},${h},${n}`] ??= keep(new T.CylinderGeometry(a, b, h, n)));

export const gCone = (r, h, n = 6) => (GC[`k${r},${h},${n}`] ??= keep(new T.ConeGeometry(r, h, n)));

export const mesh = (g, m, x = 0, y = 0, z = 0, sh = true) => {
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = sh;
  o.receiveShadow = true;
  return o;
};

export const box = (w, h, d, c, x, y, z) => mesh(gBox(w, h, d), typeof c === "string" ? mat(c) : c, x, y, z);

export const ball = (r, c, x, y, z, d = 0) => mesh(gIco(r, d), typeof c === "string" ? mat(c) : c, x, y, z);

export const softTex = canvasTex(64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
});

export const starTex = canvasTex(64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.2, "rgba(255,250,210,.8)");
  g.addColorStop(1, "rgba(255,240,180,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  x.strokeStyle = "rgba(255,255,230,.9)";
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(s / 2, 4);
  x.lineTo(s / 2, s - 4);
  x.moveTo(4, s / 2);
  x.lineTo(s - 4, s / 2);
  x.stroke();
});

export const winMat = keep(new T.MeshLambertMaterial({ color: "#3a3226", flatShading: true, emissive: new T.Color("#ffc65c"), emissiveIntensity: 0 }));

export const glowMat = () =>
  new T.SpriteMaterial({ map: softTex, color: "#ffcf73", transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 });

export const PV = new T.Vector3();

export const POPS = [];

export const FIRES = [];

export const BEAMS = [];

export const INN = { cur: null, light: null, trees: [], hover: -1, pick: [], labs: [] };

export const SEA = { on: false, sc: null, isl: {}, hov: null, lay: null, routes: [], boat: null, water: null, keep: null, seen: 0 };

export const CV = {
  on: false,
  sc: null,
  land: null,
  city: null,
  want: null,
  sig: "",
  hs: {},
  hov: null,
  near: null,
  lay: null,
  path: null,
  grid: null,
  ways: {},
  fade: 0
};

/** Frees what a part of the scene holds on the graphics card, except what every island shares. */
export function freeTree(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && !o.isSprite && !SHARED.has(o.geometry)) o.geometry.dispose();
    for (const m of [o.material].flat()) {
      if (!m || SHARED.has(m)) continue;
      if (m.map && !SHARED.has(m.map)) m.map.dispose();
      m.dispose();
    }
  });
}

/** An unseen box that takes the clicks for a model. */
export function hitBox(w, h, d, y, data) {
  const hit = new T.Mesh(gBox(w, h, d), HIT);
  hit.visible = false;
  hit.position.y = y;
  hit.userData = data;
  return hit;
}

export function prism(w, h, len, c) {
  /* roof: triangle extruded along x */
  const k = `p${w},${h},${len}`;
  if (!GC[k]) {
    const s = new T.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, h);
    s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    g.rotateY(Math.PI / 2);
    GC[k] = keep(g);
  }
  return mesh(GC[k], mat(c));
}
