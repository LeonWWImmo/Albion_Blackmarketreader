// Coins, sparks, previews, the gold at the bank, the podium.
import * as T from "three";
import { ui } from "../core/state.js";
import { bankTier } from "../ui/chests.js";
import {
  BEAMS,
  BURST,
  CHIM,
  COINS,
  E,
  LANT,
  POIPICK,
  POPS,
  PV,
  SP,
  STAND,
  bake,
  box,
  freeTree,
  gCone,
  gCyl,
  glowMat,
  hitBox,
  mat,
  mesh,
  rnd,
  softTex,
  starTex
} from "./base.js";
import { islandFocus } from "./camera.js";
import { wake } from "./index.js";
import { burst, mkLabel, onScreen, place } from "./labels.js";
import { chest, cup } from "./models.js";
import { spotModel } from "./spots.js";
import { freeSpot } from "./world.js";

const easeBack = (k) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};

/** What only lasts a moment: sparks, rising texts, coins, buildings popping up, the light over a new trophy, the preview. */
export function effectsFrame(t, dt, now, W, Hh) {
  for (let k = BURST.length - 1; k >= 0; k--) {
    const b = BURST[k];
    if (b.isSprite) {
      const u = b.userData;
      u.t += dt;
      u.v.y -= 22 * dt;
      b.position.addScaledVector(u.v, dt);
      b.material.opacity = 1 - u.t / 1.3;
      if (u.t > 1.3) {
        E.world.remove(b);
        b.material.dispose();
        BURST.splice(k, 1);
      }
      continue;
    }
    const q = (now - b.userData.t0) / 1600,
      p = q < 1 && onScreen(PV.copy(b.userData.o.g.position).setY(b.userData.o.g.position.y + 14 + q * 8), W, Hh);
    if (p) {
      place(b, p);
      b.style.opacity = 1 - q * q;
    }
    if (q >= 1) {
      b.remove();
      BURST.splice(k, 1);
    }
  }
  for (let k = COINS.length - 1; k >= 0; k--) {
    const c = COINS[k],
      u = c.userData;
    u.t += dt;
    if (u.t < 0) continue;
    c.visible = true;
    const f = Math.min(1, u.t / u.d);
    c.position.lerpVectors(u.A, u.B, f);
    c.position.y += Math.sin(f * Math.PI) * u.h;
    c.rotation.set(t * 9 + k, t * 5, 0);
    if (f >= 1) {
      E.world.remove(c);
      COINS.splice(k, 1);
      if (u.first) {
        E.bank.userData.bump = 1;
        if (u.text) burst({ g: E.bank }, u.text);
      }
    }
  }
  if (E.bank?.userData.bump) {
    const b = (E.bank.userData.bump = Math.max(0, E.bank.userData.bump - dt * 2.2));
    E.bank.scale.setScalar(1 + Math.sin(b * Math.PI) * 0.08);
  }
  for (let k = POPS.length - 1; k >= 0; k--) {
    const p = POPS[k];
    p.t += dt;
    const q = Math.min(1, p.t / 0.55);
    p.g.scale.setScalar(q < 1 ? Math.max(0.01, easeBack(q)) : 1);
    if (q >= 1) POPS.splice(k, 1);
  }
  for (let k = BEAMS.length - 1; k >= 0; k--) {
    const b = BEAMS[k];
    b.userData.t += dt;
    const q = b.userData.t / 2.6;
    b.material.opacity = Math.sin(Math.min(1, q) * Math.PI) * 0.5;
    b.scale.x = b.scale.z = 1 + q * 0.6;
    if (q >= 1) {
      E.world.remove(b);
      b.material.dispose();
      BEAMS.splice(k, 1);
    }
  }
  for (const e of E.hall?.eas ?? []) {
    if (e.userData.rise == null) continue;
    const q = Math.min(1, (e.userData.rise += dt) / 1.4);
    e.scale.setScalar(Math.max(0.01, easeBack(q)));
    if (q >= 1) {
      e.userData.rise = null;
      beamAt(e.getWorldPosition(new T.Vector3()));
    }
  }
  if (E.ghost) {
    const g = E.ghost.g.position;
    g.y = E.ghost.y + 0.9 + Math.sin(t * 3) * 0.25;
    const p = onScreen(PV.copy(g).setY(g.y + 12), W, Hh);
    if (p) place(E.ghost.lab, p);
  }
}

/** A see-through model of another choice on the spot, with what it would earn. */
export function ghostOn(kind, i, txt, up) {
  ghostOff();
  const o = SP[kind + i];
  if (!o) return;
  wake();
  const g = spotModel(kind, i);
  g.traverse((m) => {
    if (!m.isMesh) return;
    m.material = m.material.clone();
    Object.assign(m.material, { transparent: true, opacity: 0.62, depthWrite: false });
    if (m.material.emissive) {
      m.material.emissive.set("#5cf0c8");
      m.material.emissiveIntensity = 0.28;
    }
    m.castShadow = false;
  });
  g.position.copy(o.g.position);
  E.spots.add(g);
  const hidden = o.g.children.filter((c) => c !== o.ring && c.visible);
  for (const c of hidden) c.visible = false;
  E.ghost = { g, o, hidden, lab: mkLabel(`ghost ${up ? "up" : "down"}`, txt), y: o.g.position.y };
}

export function ghostOff() {
  if (!E.ghost) return;
  E.spots?.remove(E.ghost.g);
  E.ghost.g.traverse((x) => {
    for (const list of [CHIM, LANT]) {
      const i = list.indexOf(x);
      if (i >= 0) list.splice(i, 1);
    }
  });
  freeTree(E.ghost.g);
  E.ghost.lab.remove();
  for (const c of E.ghost.hidden) c.visible = true;
  E.ghost = null;
}

/** A new building pops up with some dust. */
export function popIn(g) {
  g.scale.setScalar(0.01);
  POPS.push({ g, t: 0 });
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * 6.283;
    spark(
      softTex,
      k % 3 ? "#d9c7a4" : "#ffffff",
      4,
      new T.Vector3(Math.cos(a) * 5, 1.5, Math.sin(a) * 5).add(g.position),
      new T.Vector3(Math.cos(a) * 9, rnd(4, 9), Math.sin(a) * 9),
      T.NormalBlending
    );
  }
}

function spark(map, color, size, at, v, blending = T.AdditiveBlending) {
  const sp = new T.Sprite(new T.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending }));
  sp.position.copy(at);
  sp.scale.setScalar(size);
  sp.userData = { v, t: 0 };
  E.world.add(sp);
  BURST.push(sp);
}

/** A pillar of light and stars over a new trophy. */
function beamAt(p) {
  const h = 50,
    b = mesh(
      gCyl(3.2, 3.2, h, 18),
      new T.MeshBasicMaterial({ color: "#ffd76a", transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }),
      p.x,
      p.y + h / 2,
      p.z,
      false
    );
  b.userData = { t: 0 };
  E.world.add(b);
  BEAMS.push(b);
  for (let k = 0; k < 30; k++)
    spark(starTex, k % 2 ? "#ffd76a" : "#ffffff", 2.6, new T.Vector3(rnd(-2, 2), 3, rnd(-2, 2)).add(p), new T.Vector3(rnd(-9, 9), rnd(14, 30), rnd(-9, 9)));
}

/** The gold in front of the bank grows with the value of the island. */
export function bankPile() {
  const tier = bankTier();
  if (!E.pile || tier === E.tier) return;
  E.tier = tier;
  freeTree(E.pile);
  E.pile.clear();
  const gold = mat("#f2c14e", { emissive: "#6a4a08" }),
    add = (o) => (E.pile.add(o), o);
  const pile = (x, z, r, h) => {
    add(mesh(gCone(r, h, 9), gold, x, 0.6 + h / 2, z));
    for (let k = 0; k < 5; k++)
      add(mesh(gCyl(0.38, 0.38, 0.12, 10), gold, x + rnd(-r, r) * 1.1, 0.66, z + rnd(-r, r) * 1.1)).rotation.set(rnd(-0.4, 0.4), 0, rnd(-0.4, 0.4));
  };
  if (tier >= 1) pile(-1.8, -2.7, 0.9, 0.9);
  if (tier >= 2) for (let k = 0; k < 6; k++) add(box(1.1, 0.42, 0.55, gold, 1.3 + (k % 3) * 0.6, 0.82 + Math.floor(k / 3) * 0.44, -2.7 + (k % 2) * 0.3));
  if (tier >= 3) pile(3.6, 2.4, 1.2, 1.2);
  if (tier >= 4) {
    const c = add(chest());
    c.position.set(-3.6, 0.6, 2.4);
    c.scale.setScalar(1.1);
    c.rotation.y = 0.5;
    pile(-3.6, 2.4, 0.7, 1.6);
  }
  if (tier >= 5) {
    pile(0, -3.4, 1.6, 1.7);
    const gl = add(new T.Sprite(glowMat()));
    gl.material.color.set("#ffd76a");
    gl.material.opacity = 0.35;
    gl.scale.set(12, 12, 1);
    gl.position.set(0, 2.2, -2);
  }
  bake(E.pile);
}

/** The podium of the ranking, near the bank. */
export function rankStand() {
  if (STAND.g || ui.visit) return;
  const at = freeSpot(E.bank ? E.bank.position : islandFocus(), 6) ?? freeSpot(islandFocus(), 5);
  if (!at) return;
  const g = new T.Group();
  g.position.copy(at);
  for (const [x, h, c, l] of [
    [0, 2.4, "#f2c14e", 3],
    [-3, 1.6, "#c9d1d9", 2],
    [3, 1, "#b07a4a", 1]
  ]) {
    const k = cup(c, l);
    k.scale.setScalar(0.8);
    k.position.set(x, h - 1.1, 0);
    g.add(box(2.8, h, 2.8, "#a39a8c", x, h / 2, 0), box(3, 0.2, 3, "#c2b9a9", x, h + 0.05, 0), k);
  }
  const hit = hitBox(11, 9, 6, 4, { poi: "RANK" });
  g.add(hit);
  POIPICK.push(hit);
  g.userData.poi = "RANK";
  E.world.add(g);
  bake(g);
  STAND.g = g;
}

export function coinsFly(kind, i, text, n = 18) {
  const o = SP[kind + i];
  if (!o || !E.bank || !E.world) return;
  const A = o.g.position.clone().add(new T.Vector3(0, 4, 0)),
    B = E.bank.position.clone().add(new T.Vector3(0, 3, 0));
  const gm = mat("#f2c14e", { emissive: "#7a5a10" });
  for (let k = 0; k < n; k++) {
    const c = mesh(gCyl(1.25, 1.25, 0.4, 14), gm, A.x, A.y, A.z, false);
    c.visible = false;
    c.userData = {
      A: A.clone().add(new T.Vector3(rnd(-2.5, 2.5), rnd(0, 2), rnd(-2.5, 2.5))),
      B: B.clone().add(new T.Vector3(rnd(-1.5, 1.5), 0, rnd(-1.5, 1.5))),
      t: -k * 0.07,
      d: 1.2 + rnd(0, 0.5),
      h: rnd(16, 28),
      first: k === 0,
      text
    };
    E.world.add(c);
    COINS.push(c);
  }
}
