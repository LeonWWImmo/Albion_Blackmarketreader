// The treasury behind the bank page (ui/bank.js): a round iron door swings open, behind it lies a heap of silver
// as large as what the player has, with the three most valuable things on it. Coins fall onto it once.
import * as T from "three";
import { dice, dust, glowTex, mix, openShow, part, slabs, soft, still } from "./show.js";

/** The door turns its wheel, opens, and the visitor steps in; the coins fall meanwhile. */
const DOOR = [0.25, 0.95];
const SWING = [0.8, 2.1];
const STEP_IN = [1.0, 2.9];
const FALL_S = 0.42;
const COINS_MAX = 1300;
const SPOTS = [
  [0, 4.75, 0.6, 2.5],
  [-4.7, 2.95, 1.1, 1.9],
  [4.7, 2.95, 1.1, 1.9]
];

const metal = (color, rough = 0.35, more) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: 0.4, ...more });
const stone = (color) => new T.MeshStandardMaterial({ color, roughness: 0.9 });
/** How full the treasury is, 0 to 1: from ten thousand to a billion silver. */
const fullness = (silver) => Math.min(1, Math.max(0, Math.log10(Math.max(1, silver) / 1e4) / 5));

/** The iron door, its hinge at the group's place, with the wheel that turns. */
function vaultDoor(radius) {
  const hinge = new T.Group();
  const g = new T.Group();
  g.position.x = radius;
  const iron = metal("#5a6069", 0.45);
  const edge = metal("#8b919a", 0.35);
  const brass = metal("#b48b4a", 0.3);
  const put = (geometry, material, x, y, z, turn) => {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    if (turn) m.rotation.set(...turn);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const flat = [Math.PI / 2, 0, 0];
  put(new T.CylinderGeometry(radius, radius * 0.96, 0.7, 48), iron, 0, 0, 0, flat);
  put(new T.TorusGeometry(radius * 0.93, 0.13, 10, 56), edge, 0, 0, 0.35);
  put(new T.CylinderGeometry(radius * 0.66, radius * 0.66, 0.16, 40), edge, 0, 0, 0.4, flat);
  put(new T.CylinderGeometry(radius * 0.6, radius * 0.6, 0.18, 40), iron, 0, 0, 0.42, flat);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    put(new T.CylinderGeometry(0.13, 0.13, 0.16, 10), brass, Math.cos(a) * radius * 0.8, Math.sin(a) * radius * 0.8, 0.4, flat);
  }
  const wheel = new T.Group();
  wheel.position.z = 0.85;
  const spoke = (geometry, turn) => {
    const m = new T.Mesh(geometry, brass);
    m.rotation.set(0, 0, turn);
    m.castShadow = true;
    wheel.add(m);
  };
  spoke(new T.TorusGeometry(1, 0.1, 10, 40), 0);
  for (const a of [0, 1, 2]) spoke(new T.CylinderGeometry(0.07, 0.07, 2.5, 8), (a * Math.PI) / 3);
  put(new T.CylinderGeometry(0.28, 0.34, 0.7, 20), brass, 0, 0, 0.75, flat);
  g.add(wheel);
  hinge.add(g);
  return { hinge, wheel };
}
/** A chest with an open lid, coins glinting in it. */
function chest() {
  const g = new T.Group();
  const wood = stone("#7d5436");
  const band = metal("#9a7a45", 0.4);
  const add = (w, h, d, material, x, y, z, turn = 0) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.rotation.x = turn;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  add(2.9, 1.3, 1.7, wood, 0, 0.65, 0);
  for (const x of [-1.2, 0, 1.2]) {
    add(0.24, 1.36, 1.78, band, x, 0.66, 0);
    add(0.24, 0.2, 1.66, band, x, 2.0, -1.0, -1.2);
  }
  add(2.9, 0.16, 1.66, wood, 0, 1.96, -1.06, -1.2);
  add(2.6, 0.1, 1.42, metal("#d9b45e", 0.3), 0, 1.28, 0);
  return g;
}

/** Opens the treasury in `host`; `quick`: the door already stands open. Null where the browser has no WebGL. */
export function openTreasury(host, { quick = false } = {}) {
  let time = still() ? 99 : quick ? SWING[1] : 0;
  let coins = null;
  /** When the coins began to fall. */
  let since = 0;
  const room = openShow(host, frame, 38);
  if (!room) return null;
  const { scene, camera } = room;
  // the front wall with its round opening, the cellar behind it
  const R = 4.3;
  const MID = 3.7;
  const s = new T.Shape();
  s.moveTo(-26, -1).lineTo(26, -1).lineTo(26, 16).lineTo(-26, 16).closePath();
  s.holes.push(new T.Path().absarc(0, MID, R, 0, Math.PI * 2, true));
  const front = new T.Mesh(new T.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: false, curveSegments: 40 }), stone("#3d4048"));
  front.position.z = 6.2;
  const frameRing = new T.Mesh(new T.TorusGeometry(R + 0.12, 0.34, 12, 64), metal("#6d737c", 0.4));
  frameRing.position.set(0, MID, 7.45);
  const { hinge, wheel } = vaultDoor(R - 0.06);
  hinge.position.set(-(R - 0.06), MID, 7.3);
  const back = new T.Mesh(new T.PlaneGeometry(40, 16), stone("#3a3330"));
  back.position.set(0, 6, -4.6);
  const tiles = slabs(70, "#1d1a19");
  tiles.wrapS = tiles.wrapT = T.RepeatWrapping;
  tiles.repeat.set(7, 5);
  const floor = new T.Mesh(new T.PlaneGeometry(44, 30), new T.MeshStandardMaterial({ map: tiles, roughness: 0.5, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = 6;
  for (const m of [front, frameRing, back, floor]) m.receiveShadow = true;
  scene.add(front, frameRing, hinge, back, floor);
  // columns and arches along the back
  const pillar = stone("#5f5854");
  for (const x of [-10.4, -3.45, 3.45, 10.4]) {
    const c = new T.Mesh(new T.CylinderGeometry(0.5, 0.56, 6, 16), pillar);
    c.position.set(x, 3, -4);
    const cap = new T.Mesh(new T.BoxGeometry(1.5, 0.4, 1.3), pillar);
    cap.position.set(x, 6.1, -4);
    c.castShadow = cap.castShadow = c.receiveShadow = true;
    scene.add(c, cap);
  }
  for (const x of [-6.93, 0, 6.93]) {
    const arch = new T.Mesh(new T.TorusGeometry(3.46, 0.32, 8, 32, Math.PI), pillar);
    arch.position.set(x, 6.2, -4);
    scene.add(arch);
  }
  for (const [x, z, turn] of [[-7.4, -1.2, 0.5], [7.4, -1.2, -0.5]]) {
    const c = chest();
    c.position.set(x, 0, z);
    c.rotation.y = turn;
    scene.add(c);
  }
  for (const [x, , z] of SPOTS.slice(1)) {
    const p = new T.Mesh(new T.CylinderGeometry(0.85, 0.98, 1.75, 28), pillar);
    p.position.set(x, 0.87, z);
    p.castShadow = p.receiveShadow = true;
    scene.add(p);
  }
  const sky = new T.HemisphereLight("#b9c6e0", "#6b4a30", 0.95);
  const key = new T.SpotLight("#ffe2b0", 0, 40, 0.5, 0.95, 1.5);
  key.position.set(2.5, 12.5, 5.6);
  key.target.position.set(0, 1.2, -0.5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.05;
  const lamps = [-6.93, 6.93].map((x) => Object.assign(new T.PointLight("#ffa552", 0, 15, 1.6), { home: x }));
  lamps.forEach((l) => l.position.set(l.home, 5.4, -1.6));
  const outside = new T.PointLight("#c6d4ee", 60, 24, 1.5);
  outside.position.set(3, 7, 15);
  const shine = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: "#ffcf85", transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, fog: false }));
  shine.scale.set(15, 9, 1);
  shine.position.set(0, 3, -3);
  const motes = dust(60, [10, 7, 6]);
  scene.add(sky, key, key.target, ...lamps, outside, shine, motes);

  const pinned = [];
  /** The heap: coins on a round hill, the lower ones first. */
  function pour({ silver, gold }) {
    if (coins) {
      scene.remove(coins.mesh, coins.hill);
      for (const m of [coins.mesh, coins.hill]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      coins.mesh.dispose();
      coins = null;
    }
    const full = fullness(silver);
    if (!(silver > 0 || gold > 0)) return;
    const n = Math.round(mix(70, COINS_MAX, full ** 1.3));
    const wide = mix(1.3, 4.4, full);
    const high = mix(0.28, 2.75, full);
    const top = (r) => high * Math.max(0, 1 - (r / wide) ** 1.45);
    const hill = new T.Mesh(new T.LatheGeometry([...Array(14)].map((_, i) => new T.Vector2(Math.max(0.001, (1 - i / 13) * wide), top((1 - i / 13) * wide) - 0.05)), 30), metal("#8d949e", 0.5, { side: T.DoubleSide }));
    hill.receiveShadow = true;
    const m = new T.InstancedMesh(new T.CylinderGeometry(0.23, 0.23, 0.055, 16), metal("#ffffff", 0.27), n);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    const roll = dice(23);
    const share = gold > 0 ? 0.16 : 0.06;
    const up = new T.Vector3(0, 1, 0);
    const lean = new T.Vector3();
    const color = new T.Color();
    const list = [];
    for (let i = 0; i < n; i++) {
      const r = wide * 1.07 * Math.sqrt(roll());
      const a = roll() * Math.PI * 2;
      const slope = r > wide ? 0 : 0.45;
      lean.set(Math.cos(a) * slope + (roll() - 0.5) * 0.7, 1, Math.sin(a) * slope + (roll() - 0.5) * 0.7).normalize();
      const turn = new T.Quaternion().setFromUnitVectors(up, lean);
      list.push({ x: Math.cos(a) * r, y: top(r) + 0.04 + roll() * 0.05, z: Math.sin(a) * r * 0.8, turn, from: 4 + roll() * 3, wait: 0 });
    }
    list.sort((p, q) => p.y - q.y).forEach((c, i) => {
      c.wait = (i / n) * 1.15 + roll() * 0.12;
      const light = 0.82 + roll() * 0.18;
      m.setColorAt(i, color.set(roll() < share ? "#eeb03a" : "#ccd3dc").multiplyScalar(light));
    });
    hill.scale.z = 0.8;
    scene.add(hill, m);
    coins = { mesh: m, hill, list, high };
  }
  const M = new T.Matrix4();
  const P3 = new T.Vector3();
  const ONE = new T.Vector3(1, 1, 1);
  /** Lets the coins fall; true while some are still in the air. */
  function fall(now) {
    if (!coins || coins.done) return false;
    let moving = false;
    coins.list.forEach((c, i) => {
      const k = still() ? 1 : part(now, c.wait, c.wait + FALL_S);
      if (k < 1) moving = true;
      const hop = k > 0.8 ? Math.sin(((k - 0.8) / 0.2) * Math.PI) * 0.09 : 0;
      const down = Math.min(1, k / 0.8);
      M.compose(P3.set(c.x, k ? c.y + c.from * (1 - down * down) + hop : -50, c.z), c.turn, ONE);
      coins.mesh.setMatrixAt(i, M);
    });
    coins.mesh.instanceMatrix.needsUpdate = true;
    const grown = still() ? 1 : soft(part(now, 0.05, 1.2));
    coins.hill.scale.y = Math.max(0.001, grown);
    coins.done = !moving;
    return moving;
  }
  function frame(t, dt, look) {
    time += dt;
    const turn = soft(part(time, ...DOOR));
    const swing = part(time, ...SWING);
    const open = swing * swing * (3 - 2 * swing);
    const inn = part(time, ...STEP_IN);
    const e = quick || still() ? 1 : inn * inn * (3 - 2 * inn);
    wheel.rotation.z = -turn * 4.2;
    hinge.rotation.y = -open * 2.05;
    hinge.visible = front.visible = frameRing.visible = e < 1;
    outside.intensity = 60 * (1 - e);
    key.intensity = 330 * mix(0.15, 1, open);
    shine.material.opacity = 0.17 * open;
    lamps.forEach((l, k) => (l.intensity = 24 * open + Math.sin(t * 5 + k * 2) * 2 * open));
    motes.drift(t);
    motes.material.opacity = 0.35 * open;
    if (!since && open > 0.35) since = time;
    const falling = since ? fall(time - since) : false;
    pinned.forEach(({ el, at, y }, k) => {
      const show = still() ? 1 : soft(part(time - since, 0.9 + k * 0.16, 1.5 + k * 0.16)) * (since ? 1 : 0);
      el.style.opacity = String(show);
      at.y = y + (1 - show) * 0.5 + (still() ? 0 : Math.sin(t * 0.9 + k * 2) * 0.045);
    });
    const wide = Math.min(1, camera.aspect / 1.7); // a phone sees less of the room: it stands further back
    camera.position.set(look.x * 0.6 * e, mix(MID, 4.7, e) - look.y * 0.25, mix(24, mix(15.6, 13.2, wide), e));
    camera.lookAt(look.x * 0.15, mix(MID, 1.45, e), -0.5);
    return time < STEP_IN[1] || falling || (since && time - since < 2.2);
  }
  let begun = false;
  return {
    /** What lies in it: { silver, gold, best: [{ key, node() }] }. The coins only fall again when it became more or less. */
    fill(what) {
      const sum = `${Math.round(what.silver / 1000)}|${what.gold}`;
      if (coins?.sum !== sum) {
        pour(what);
        if (coins) coins.sum = sum;
        if (since) since = time;
      }
      const keys = what.best.map((b) => b.key).join();
      if (pinned.keys !== keys) {
        pinned.splice(0).forEach((p) => p.down());
        pinned.keys = keys;
        what.best.slice(0, 3).forEach((b, k) => {
          const [x, y, z, size] = SPOTS[k];
          const high = k ? y : Math.max(2.5, (coins?.high ?? 0) + 1.75);
          const at = new T.Vector3(x, high, z);
          const el = b.node();
          host.append(el);
          pinned.push({ el, at, y: high, down: room.pin(el, at, size) });
        });
      }
      if (begun) return room.wake();
      begun = true;
      void room.begin(); // with the coins in it: their material is prepared too
    }
  };
}
