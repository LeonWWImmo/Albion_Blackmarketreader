// The hall of honour behind the battle trophies (ui/hall.js): a dark hall of stone with a niche for every kill.
// The visitor walks in from the door; the light goes to the kill that is looked at, in the colour of its rank, and
// the camera walks along the wall from one to the next. The bays are the same few, moved along with the camera.
import * as T from "three";
import { dice, drawn, dust, glowTex, mix, openShow, part, slabs, soft, still } from "./show.js";

/** From niche to niche. */
const STEP = 9;
/** Bays on each side of the camera. */
const SIDE = 2;
const ENTER_S = 2.6;
const EYE = [3.9, 12.6];
/** Where a picture hangs: height, and its width. */
const HANG = [3.85, 3.3];

const stone = (color, rough = 0.85) => new T.MeshStandardMaterial({ color, roughness: rough });

/** The stonework of one bay, drawn once for all. */
function masonry() {
  const parts = [];
  const add = (geometry, material, x, y, z, shadow = true) => parts.push({ geometry, material, at: new T.Matrix4().makeTranslation(x, y, z), shadow });
  const wall = stone("#4b4d55");
  const pale = stone("#6b6a6e", 0.7);
  const dark = stone("#33353c");
  const gold = new T.MeshStandardMaterial({ color: "#a98548", roughness: 0.4, metalness: 0.55 });
  // the wall with an arched opening
  const s = new T.Shape();
  s.moveTo(-STEP / 2, 0).lineTo(-STEP / 2, 14).lineTo(STEP / 2, 14).lineTo(STEP / 2, 0).lineTo(2.5, 0).lineTo(2.5, 5.6);
  s.absarc(0, 5.6, 2.5, 0, Math.PI, false);
  s.lineTo(-2.5, 0).closePath();
  add(new T.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false, curveSegments: 20 }), wall, 0, 0, -2.2);
  add(new T.PlaneGeometry(5.2, 8.4), dark, 0, 4.1, -2.15);
  // the frame of the arch
  const ring = new T.TorusGeometry(2.62, 0.17, 8, 28, Math.PI);
  add(ring, pale, 0, 5.6, -1.05);
  for (const x of [-2.62, 2.62]) {
    add(new T.CylinderGeometry(0.17, 0.17, 5.6, 10), pale, x, 2.8, -1.05);
    add(new T.BoxGeometry(0.62, 0.3, 0.62), pale, x, 5.55, -1.05);
  }
  add(new T.BoxGeometry(0.9, 0.95, 0.5), pale, 0, 8.3, -1);
  // half a column at the edge of the bay, and a big one near the visitor
  for (const [z, r] of [[-0.95, 0.62], [6.3, 0.72]]) {
    add(new T.CylinderGeometry(r * 0.92, r, 12, 20), pale, STEP / 2, 6.6, z);
    add(new T.CylinderGeometry(r * 1.32, r * 1.45, 0.42, 20), pale, STEP / 2, 0.42, z);
    add(new T.BoxGeometry(r * 3.1, 0.3, r * 3.1), wall, STEP / 2, 0.12, z);
  }
  // the plinth
  add(new T.CylinderGeometry(1.5, 1.62, 0.28, 8), pale, 0, 0.14, 0.1);
  add(new T.CylinderGeometry(1.05, 1.16, 1.15, 8), wall, 0, 0.85, 0.1);
  add(new T.CylinderGeometry(1.32, 1.32, 0.2, 8), pale, 0, 1.52, 0.1);
  add(new T.CylinderGeometry(1.33, 1.33, 0.07, 8), gold, 0, 1.66, 0.1, false);
  add(new T.BoxGeometry(STEP, 0.35, 0.5), pale, 0, 0.17, -1.05);
  return parts;
}
/** The cloth behind the plinth, with its folds; white, the rank's colour comes from the material. */
function cloth() {
  const g = new T.PlaneGeometry(3.1, 6.3, 18, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const down = 0.5 - p.getY(i) / 6.3;
    p.setZ(i, Math.sin(p.getX(i) * 5.2 + down) * 0.075 * (0.4 + down));
    if (down > 0.99) p.setY(i, p.getY(i) + Math.abs(p.getX(i)) * 0.42); // it ends in a point
  }
  g.computeVertexNormals();
  return g;
}
const clothTex = () =>
  drawn(256, 512, (x) => {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 256, 512);
    x.fillStyle = "rgba(0,0,0,.34)";
    x.fillRect(16, 0, 224, 512);
    const roll = dice(3);
    x.globalAlpha = 0.018;
    for (let i = 0; i < 260; i++) {
      x.fillStyle = roll() < 0.5 ? "#000" : "#fff";
      x.fillRect(0, roll() * 512, 256, 1);
    }
  });
/** Light that falls from above, thinner at its edge and its end. */
const beamTex = () =>
  drawn(128, 256, (x) => {
    const across = x.createLinearGradient(0, 0, 128, 0);
    for (const [at, a] of [[0, 0], [0.5, 1], [1, 0]]) across.addColorStop(at, `rgba(255,255,255,${a})`);
    x.fillStyle = across;
    x.fillRect(0, 0, 128, 256);
    x.globalCompositeOperation = "destination-in";
    const down = x.createLinearGradient(0, 0, 0, 256);
    for (const [at, a] of [[0, 0.9], [0.65, 0.35], [1, 0]]) down.addColorStop(at, `rgba(255,255,255,${a})`);
    x.fillStyle = down;
    x.fillRect(0, 0, 128, 256);
  });

/**
 * Opens the hall in `host`. `show(list, i)` hangs the kills up, [{ key, color, node() }], and walks to one of them.
 * Null where the browser has no WebGL.
 */
export function openGallery(host) {
  let list = [];
  let to = 0;
  /** Where the visitor stands, in niches. */
  let at = 0;
  let entered = still() ? ENTER_S : 0;
  const room = openShow(host, frame, 44);
  if (!room) return null;
  const { scene, camera } = room;
  const hung = new Map();

  const bays = 2 * SIDE + 1;
  const hall = new T.Group();
  for (const { geometry, material, at: place, shadow } of masonry()) {
    const m = new T.InstancedMesh(geometry, material, bays);
    for (let k = 0; k < bays; k++) m.setMatrixAt(k, new T.Matrix4().makeTranslation((k - SIDE) * STEP, 0, 0).multiply(place));
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    hall.add(m);
  }
  const weave = clothTex();
  const folds = cloth();
  const glow = glowTex();
  const banners = [];
  const flames = [];
  for (let k = 0; k < bays; k++) {
    const b = new T.Mesh(folds, new T.MeshStandardMaterial({ map: weave, roughness: 0.95, side: T.DoubleSide }));
    b.position.set((k - SIDE) * STEP, 4.9, -1.72);
    b.receiveShadow = true;
    hall.add(b);
    banners.push(b);
    // a torch on the column
    const x = (k - SIDE + 0.5) * STEP;
    const iron = new T.Mesh(new T.CylinderGeometry(0.2, 0.08, 0.55, 8), stone("#26272b", 0.5));
    iron.position.set(x, 3.9, 0.1);
    const f = new T.Sprite(new T.SpriteMaterial({ map: glow, color: "#ff9a3d", transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    const core = new T.Sprite(new T.SpriteMaterial({ map: glow, color: "#ffe3a6", transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    f.position.set(x, 4.5, 0.15);
    core.position.set(x, 4.38, 0.16);
    hall.add(iron, f, core);
    flames.push([f, core, k * 2.4]);
  }
  scene.add(hall);
  const tiles = slabs(74, "#191a1f");
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.repeat.set(12, 5);
  const floor = new T.Mesh(new T.PlaneGeometry(STEP * 8, 30), new T.MeshStandardMaterial({ map: tiles, roughness: 0.38, metalness: 0.15 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = 10;
  floor.receiveShadow = true;
  const motes = dust(70, [9, 8, 6]);
  const sky = new T.HemisphereLight("#8ea3c9", "#1c1612", 0);
  const spot = new T.SpotLight("#fff", 0, 30, 0.33, 0.75, 1.6);
  spot.castShadow = true;
  spot.shadow.mapSize.setScalar(1024);
  spot.shadow.bias = -0.0005;
  spot.shadow.normalBias = 0.04;
  const fires = [-0.5, 0.5].map((x) => Object.assign(new T.PointLight("#ffb27a", 0, 13, 1.7), { offset: x * STEP }));
  const beam = new T.Mesh(new T.PlaneGeometry(5.4, 10), new T.MeshBasicMaterial({ map: beamTex(), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  const pool = new T.Mesh(new T.PlaneGeometry(8.5, 5.5), new T.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2;
  scene.add(floor, motes, sky, spot, spot.target, ...fires, beam, pool);

  const WHITE = new T.Color("#fff3df");
  const NONE = new T.Color("#4a4d55");
  const tint = new T.Color("#ffffff");
  const wanted = new T.Color();

  /** Pictures only for the niches around the visitor. */
  function hang() {
    const near = new Set();
    for (let i = Math.max(0, Math.round(at) - SIDE); i <= Math.min(list.length - 1, Math.round(at) + SIDE); i++) near.add(`${i}|${list[i].key}`);
    for (const [k, h] of hung) {
      if (near.has(k)) continue;
      h.down();
      hung.delete(k);
    }
    for (const k of near) {
      if (hung.has(k)) continue;
      const i = parseInt(k);
      const el = list[i].node();
      host.append(el);
      const place = new T.Vector3(i * STEP, HANG[0], 0.35);
      hung.set(k, { el, i, place, down: room.pin(el, place, HANG[1]) });
    }
  }
  function frame(t, dt, look) {
    entered = Math.min(ENTER_S, entered + dt);
    const e = soft(part(entered, 0, ENTER_S));
    const lit = part(entered, ENTER_S * 0.42, ENTER_S);
    const gap = to - at;
    at = still() || Math.abs(gap) < 0.0008 ? to : at + gap * (1 - Math.exp(-dt * 3.6));
    const walk = Math.min(1, Math.abs(gap));
    const x = at * STEP;
    hang();
    // the bays go along with the visitor
    const base = Math.round(at);
    hall.position.x = floor.position.x = base * STEP;
    floor.position.x = x - (x % (STEP * 2)); // the slabs stay where they are
    banners.forEach((b, k) => {
      const kill = list[base + k - SIDE];
      b.material.color.set(kill?.color ?? NONE).multiplyScalar(kill ? 0.5 : 0.4);
      b.rotation.x = Math.sin(t * 0.7 + k) * 0.006;
    });
    // the light is where the visitor looks, dimmer on the way
    const on = lit * (1 - walk * 0.75);
    wanted.set(list[Math.round(at)]?.color ?? "#ffffff").lerp(WHITE, 0.45);
    tint.lerp(wanted, still() ? 1 : 1 - Math.exp(-dt * 5));
    const lx = Math.round(at) * STEP;
    spot.position.set(lx, 12.5, 6.2);
    spot.target.position.set(lx, 2.9, -0.6);
    spot.color.copy(tint);
    spot.intensity = 620 * on;
    beam.position.set(lx, 6.4, -0.7);
    beam.material.color.copy(tint);
    beam.material.opacity = 0.2 * on;
    pool.position.set(lx, 0.02, 1.5);
    pool.material.color.copy(tint);
    pool.material.opacity = 0.1 * on;
    const warm = mix(0.55, 1, part(entered, 0, 1.3));
    sky.intensity = 0.32 + 0.4 * warm;
    fires.forEach((l, k) => {
      l.position.set(base * STEP + l.offset, 4.6, 1.3);
      l.intensity = warm * (19 + Math.sin(t * 5.3 + k * 2) * 1.3);
    });
    for (const [f, core, ph] of flames) {
      const s = 1 + Math.sin(t * 6.1 + ph) * 0.06 + Math.sin(t * 9.7 + ph) * 0.04;
      f.scale.set(1.7 * s, 2.1 * s, 1);
      core.scale.set(0.5 * s, 0.85 * s, 1);
      f.material.opacity = 0.62 * warm;
      core.material.opacity = warm;
    }
    motes.position.z = 1;
    motes.drift(t);
    motes.position.x += x;
    motes.material.opacity = 0.42 * on;
    for (const h of hung.values()) {
      const near = Math.max(0, 1 - Math.abs(h.i - at) * 1.6);
      h.place.y = HANG[0] + (h.i === to && !still() ? Math.sin(t * 0.9) * 0.05 : 0);
      h.el.style.opacity = String(mix(0.2, 1, near) * mix(0.15, 1, lit));
      h.el.style.filter = near > 0.98 ? "" : `brightness(${mix(0.45, 1, near).toFixed(2)}) saturate(${mix(0.5, 1, near).toFixed(2)})`;
      h.el.classList.toggle("on", h.i === to);
    }
    camera.position.set(x + look.x * 0.55, mix(5.2, EYE[0], e) - look.y * 0.22, mix(27, EYE[1], e) + walk * 1.1);
    camera.lookAt(x + look.x * 0.12, mix(4.2, 3.35, e), -0.6);
    return entered < ENTER_S || at !== to;
  }
  void room.begin();
  return {
    show(kills, i) {
      const same = kills.length === list.length && kills.every((k, n) => k.key === list[n].key);
      const first = !list.length;
      list = kills;
      to = Math.max(0, i);
      if (first || (!same && list[Math.round(at)] === undefined)) at = to;
      if (Math.abs(to - at) > 3) at = to - 3 * Math.sign(to - at); // from far away only the last steps
      room.wake();
    }
  };
}
