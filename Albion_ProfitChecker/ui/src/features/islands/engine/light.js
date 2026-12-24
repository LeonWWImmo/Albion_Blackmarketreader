// Day and night.
import * as T from "three";
import { CLOUDS, E, LANT, lerp, sky, sm, winMat } from "./base.js";
import { islandFocus, phone } from "./camera.js";
import { wake } from "./index.js";

const TIMES = [null, 8, 19.5, 23.5];

export const CL = (s) => new T.Color(s);

const C_ = {
  skyD: CL("#8fd0ea"),
  skyS: CL("#a88ad8"),
  skyN: CL("#16264a"),
  sunD: CL("#fff4e2"),
  sunS: CL("#ffae94"),
  moon: CL("#9db3ff"),
  hsD: CL("#d6ecff"),
  hsN: CL("#4a64a8"),
  hgD: CL("#71624a"),
  hgN: CL("#2a3048")
};

/** 0 = the time of day, 1 morning, 2 sunset, 3 night. */
export function setTime(mode) {
  E.timeMode = mode;
  const to = mode ? TIMES[mode] : liveHour() + E.ahead;
  let d = to - E.hour;
  while (d < -12) d += 24;
  while (d > 12) d -= 24;
  E.hourTo = { from: E.hour, to: E.hour + d, t0: performance.now() };
  wake();
}

/** A sun with shadows over a square of the scene. */
export function sunLight(reach, normalBias) {
  const l = new T.DirectionalLight("#fff4e2", 2.7),
    c = l.shadow.camera;
  l.castShadow = true;
  c.left = c.bottom = -reach;
  c.right = c.top = reach;
  c.near = 50;
  c.far = 900;
  l.shadow.mapSize.setScalar(phone() ? 1024 : 2048);
  l.shadow.bias = -0.0006;
  l.shadow.normalBias = normalBias;
  return l;
}

export function liveHour() {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}

export function applyTime(h) {
  const hh0 = ((h % 24) + 24) % 24,
    a = ((hh0 - 6) / 14) * Math.PI,
    up = Math.sin(a),
    day = sm(-0.12, 0.28, up),
    gold = sm(0.55, 0.08, Math.abs(up)) * day;
  E.night = 1 - day;
  const c = islandFocus();
  let dir;
  if (day > 0.02) dir = new T.Vector3(-Math.cos(a) * 0.9, Math.max(0.22, up), 0.45).normalize();
  else dir = new T.Vector3(0.45, 0.85, 0.35).normalize();
  E.sun.position.copy(c).add(dir.multiplyScalar(420));
  E.sun.target.position.copy(c);
  E.sun.color.copy(C_.moon).lerp(C_.sunD.clone().lerp(C_.sunS, gold), day);
  E.sun.intensity = lerp(1.1, 2.7, day);
  E.hemi.color.copy(C_.hsN).lerp(C_.hsD.clone().lerp(CL("#c7a8ff"), Math.min(1, gold * 1.3)), day);
  E.hemi.groundColor.copy(C_.hgN).lerp(C_.hgD, day);
  E.hemi.intensity = lerp(1.25, 1.55, day);
  for (const c of CLOUDS) c.castShadow = day > 0.6;
  sky.copy(C_.skyN).lerp(C_.skyD.clone().lerp(C_.skyS, gold * 0.85), day);
  const ov = E.weather ? { rain: 0.8, snow: 0.55, cloudy: 0.45 }[E.weather.kind] || 0 : 0;
  if (ov) {
    sky.lerp(CL("#7f8d99").multiplyScalar(lerp(0.3, 1, day)), ov * 0.8);
    E.sun.intensity *= 1 - ov * 0.55;
  }
  for (const c of CLOUDS) c.material.color.setScalar(lerp(1, 0.6, ov) * lerp(0.45, 1, day));
  E.scene.background = sky;
  E.scene.fog.color.copy(sky);
  E.scene.fog.near = lerp(900, 260, ov);
  E.scene.fog.far = lerp(2400, 1300, ov);
  if (E.water) {
    E.water.uniforms.uLight.value.setRGB(lerp(0.38, 1, day), lerp(0.46, 1, day) * (1 - gold * 0.22), lerp(0.55, 1, day) * (1 + gold * 0.02));
    E.water.uniforms.uNight.value = E.night;
    E.water.uniforms.uSun.value.copy(dir);
  }
  winMat.emissiveIntensity = sm(0.25, 0.85, E.night) * 1.6;
  for (const l of LANT) l.material.opacity = sm(0.3, 0.9, E.night) * 0.9;
  if (E.stars) E.stars.material.opacity = sm(0.55, 0.95, E.night);
  if (E.flies) E.flies.material.opacity = sm(0.5, 0.95, E.night);
}
