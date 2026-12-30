// Where the camera looks.
import * as T from "three";
import { mapOf } from "../core/state.js";
import { E, clamp, parse } from "./base.js";
import { wake } from "./index.js";
import { wx, wz } from "./world.js";

/** Width of the panel beside the island (it lies below on a phone). */
export const panelWidth = () => (phone() ? 0 : (E.canvas.parentElement.querySelector(".ins")?.offsetWidth ?? 0) + 14);

/** Height of the site's header, which lies over the top of the picture. */
const headHeight = () => parseFloat(getComputedStyle(E.canvas).getPropertyValue("--head")) || 0;

export const phone = () => innerWidth <= 700;

/** The way the camera looks at an island first. */
export const AZIMUTH = Math.PI / 4;

/** The point at distance d around t. */
export const orbitAt = (t, az, pol, d) =>
  new T.Vector3(t.x + Math.sin(az) * Math.sin(pol) * d, t.y + Math.cos(pol) * d, t.z + Math.cos(az) * Math.sin(pol) * d);

export const DS = () => (innerWidth <= 700 ? 1.75 : 1);

export function viewOffset() {
  E.head = headHeight();
  const W = E.canvas.clientWidth,
    Hh = E.canvas.clientHeight;
  // the island lies in the middle of what the panel leaves free, with the horizon under the header
  E.camera.setViewOffset(W, Hh, panelWidth() / 2, Hh * (phone() ? 0.13 : -0.11), W, Hh);
  E.camera.aspect = W / Hh;
  E.camera.updateProjectionMatrix();
}

/** Where the camera looks at the whole island from. */
export function homeView() {
  const t = islandFocus(),
    [x0, z0, x1, z1] = mapOf().box,
    W = E.canvas.clientWidth - panelWidth(),
    Hh = E.canvas.clientHeight * (phone() ? 0.55 : 1);
  const dist = (E.fitDist = ((Math.max(x1 - x0, z1 - z0) * 0.5) / Math.tan((E.camera.fov * Math.PI) / 360) / clamp(W / Math.max(1, Hh), 0.5, 1.25)) * 0.8 * (mapOf().far ?? 1));
  return { t, p: orbitAt(t, AZIMUTH, 1.12, dist) };
}

export function resetCam(now) {
  const { t, p } = homeView();
  if (now) {
    E.fly = null;
    E.controls.target.copy(t);
    E.camera.position.copy(p);
    E.controls.update();
  } else flyRaw(t, p, 1.1);
}

export function flyHouse(o, d = 38 * DS()) {
  const off = E.camera.position.clone().sub(E.controls.target),
    t = o.g.position.clone();
  t.y += 2.4;
  flyRaw(t, orbitAt(t, Math.atan2(off.x, off.z), 0.8, d), 1.15);
}

export function flyRaw(t, p, d = 0.9) {
  E.fly = { t0: performance.now(), d: d * 1000, ft: E.controls.target.clone(), fp: E.camera.position.clone(), tt: t.clone(), tp: p.clone() };
  wake();
}

export function islandFocus() {
  if (E.focus) return E.focus.clone();
  const m = mapOf();
  if (m.focus) return (E.focus = new T.Vector3(wx(m.focus[0]), 0, wz(m.focus[1]))).clone();
  let sx = 0,
    sz = 0,
    n = 0;
  for (const [x, z, w, h] of parse(m.land)) {
    sx += x + w / 2;
    sz += z + h / 2;
    n++;
  }
  E.focus = new T.Vector3(wx(sx / n), 3, wz(sz / n));
  return E.focus.clone();
}

export function flyTo(v, dist) {
  const dir = E.camera.position.clone().sub(E.controls.target).normalize();
  const t = new T.Vector3(v.x, v.y + 2, v.z);
  flyRaw(t, t.clone().add(dir.multiplyScalar(dist)));
}

export function zoom(f) {
  const off = E.camera.position.clone().sub(E.controls.target).multiplyScalar(f);
  if (off.length() < E.controls.minDistance || off.length() > E.controls.maxDistance) return;
  flyRaw(E.controls.target, E.controls.target.clone().add(off), 0.35);
}
