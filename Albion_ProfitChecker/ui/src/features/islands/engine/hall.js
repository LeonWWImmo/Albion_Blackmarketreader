// The hall of battle trophies.
import * as T from "three";
import { MAPS } from "../core/data.js";
import { S } from "../core/state.js";
import { hallList } from "../ui/hall.js";
import { E, FIRES, FLAGS, POIPICK, bake, box, freeTree, glowMat, hitBox, mat } from "./base.js";
import { AZIMUTH, flyTo } from "./camera.js";
import { wake } from "./index.js";
import { hallModel } from "./models.js";
import { clearTrees, freeSpot, wx, wz } from "./world.js";

/** The hall with the newest six trophies in front of it; none on the guild's island. */
export function hallBuild() {
  const L = hallList(),
    sg = L ? L.map((x) => x.id).join() : "none";
  if (E.hall?.sig === sg) return;
  if (E.hall?.g) {
    E.world.remove(E.hall.g);
    E.hall.g.traverse((o) => {
      for (const list of [POIPICK, FLAGS]) {
        const i = list.indexOf(o);
        if (i >= 0) list.splice(i, 1);
      }
    });
    freeTree(E.hall.g);
    FIRES.length = 0;
  }
  E.hall = { sig: sg, tex: E.hall?.tex ?? {}, at: E.hall?.at ?? null, fresh: E.hall?.fresh ?? null, g: null, eas: [] };
  if (!L) return;
  if (!E.hall.at && (E.hall.at = hallSpot())) clearTrees(E.hall.at.p, 30 * Math.max(0.62, E.hall.at.s));
  if (!E.hall.at) return;
  const g = new T.Group(),
    inner = hallModel();
  g.add(inner);
  g.position.copy(E.hall.at.p);
  g.rotation.y = AZIMUTH;
  g.scale.setScalar(Math.max(0.62, E.hall.at.s) * 0.78);
  L.slice(0, 6).forEach((ex, k, show) => {
    const e = easel(ex, k, show.length);
    inner.add(e);
    E.hall.eas.push(e);
    if (ex.id === E.hall.fresh) {
      e.userData.rise = 0;
      E.hall.fresh = null;
    }
  });
  const hit = hitBox(28, 16, 22, 8, { poi: "HALL" });
  inner.add(hit);
  POIPICK.push(hit);
  g.userData.poi = "HALL";
  E.world.add(g);
  E.hall.g = g;
}

/** Flies to the hall, where a new trophy rises. */
export function hallUnveil(id) {
  if (!E.hall) return;
  E.hall.fresh = id;
  E.hall.sig = "";
  hallBuild();
  if (E.hall.g) flyTo(E.hall.g.position.clone().add(new T.Vector3(0, 0, 18)), 80);
}

function easel(ex, k, n) {
  const g = new T.Group(),
    gold = ex.kind === "kill" || ex.kind === "loot";
  for (const [x, a] of [
    [-1.6, 0.12],
    [1.6, -0.12]
  ]) {
    const l = box(0.3, 7.5, 0.3, "#5a3a22", x, 3.6, -0.4);
    l.rotation.z = a;
    g.add(l);
  }
  const bl = box(0.3, 6.5, 0.3, "#5a3a22", 0, 3.2, -1.6);
  bl.rotation.x = -0.3;
  g.add(bl);
  g.add(box(5.6, 0.3, 0.8, "#5a3a22", 0, 2.6, 0.1));
  const fr = new T.Group();
  fr.add(box(6.2, 4.4, 0.35, gold ? mat("#d9a63a", { emissive: "#5a3a06" }) : "#6b4428", 0, 0, 0));
  let tex = E.hall.tex[ex.id];
  if (!tex) {
    tex = E.hall.tex[ex.id] = new T.TextureLoader().load(ex.img, wake);
    tex.colorSpace = T.SRGBColorSpace;
  }
  const pic = new T.Mesh(new T.PlaneGeometry(5.5, 3.7), new T.MeshBasicMaterial({ map: tex, toneMapped: false }));
  pic.position.z = 0.19;
  fr.add(pic);
  fr.position.set(0, 5, 0.3);
  fr.rotation.x = -0.08;
  g.add(fr);
  bake(g);
  const sp = new T.Sprite(glowMat());
  sp.material.color.set(gold ? "#ffd76a" : "#fff1d6");
  sp.material.opacity = 0.25;
  sp.scale.set(14, 14, 1);
  sp.position.set(0, 5, 1.5);
  g.add(sp);
  const hit = hitBox(7, 8, 3, 4.5, { poi: "HALL", k: ex.id });
  g.add(hit);
  POIPICK.push(hit);
  const a = (k - (n - 1) / 2) * 0.34;
  g.position.set(Math.sin(a) * 30, 1.4, -Math.cos(a) * 30 + 40);
  g.rotation.y = -a;
  return g;
}

function hallSpot() {
  const m = MAPS[S.city],
    b = m.box,
    tries = [
      [0.8, 0.72],
      [0.75, 0.8],
      [0.85, 0.64],
      [0.7, 0.7],
      [0.8, 0.56],
      [0.65, 0.78]
    ];
  for (const need of [17, 14, 11])
    for (const [fx, fz] of tries) {
      const X = wx(b[0] + (b[2] - b[0]) * fx),
        Z = wz(b[1] + (b[3] - b[1]) * fz),
        p = freeSpot(new T.Vector3(X, 0, Z), need);
      if (p && !(m.tower && Math.hypot(p.x - wx(m.tower[0]), p.z - wz(m.tower[1])) < 34)) return { p, s: need / 17 };
    }
  return null;
}
