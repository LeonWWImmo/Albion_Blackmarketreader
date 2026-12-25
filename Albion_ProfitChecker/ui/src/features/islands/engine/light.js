// Day and night.
import * as T from "three";
import { CLOUDS, E, LANT, clamp, lerp, sm, winMat } from "./base.js";
import { islandFocus, phone } from "./camera.js";
import { wake } from "./index.js";
import { SKY } from "./sky.js";

const TIMES = [null, 8, 19.5, 23.5];

export const CL = (s) => new T.Color(s);

/** For sums on the way. */
const MIX = new T.Color();

const C_ = {
  sunD: CL("#ffedcf"),
  sunS: CL("#ffb072"),
  moon: CL("#9db3ff"),
  hsD: CL("#c4e2ff"),
  hsS: CL("#d9b4d8"),
  hsN: CL("#4a64a8"),
  hgD: CL("#71624a"),
  hgN: CL("#2a3048")
};

/** The sky at day, at sunrise and sunset, and at night (sky.js). */
const SKIES = {
  uTop: ["#1c66ad", "#4a4590", "#050a1c"],
  uMid: ["#58aee6", "#c9799f", "#10204a"],
  uHaze: ["#cfeaf2", "#ffbe8c", "#2b4676"],
  uGlow: ["#ffe9bd", "#ff9a4a", "#a9c0ff"],
  uHills: ["#3f7fa6", "#7a4f86", "#0d1a38"],
  uCloud: ["#ffffff", "#ffc9b0", "#30426e"]
};
for (const k in SKIES) SKIES[k] = SKIES[k].map(CL);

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
  // never straight above, so there are always shadows; in the evening the sun sets in front of the camera
  if (day > 0.02) dir = new T.Vector3(Math.cos(a) * 0.9, clamp(up, 0.22, 0.72), lerp(0.45, -0.7, sm(0.1, 0.9, -Math.cos(a)))).normalize();
  else dir = new T.Vector3(0.45, 0.85, 0.35).normalize();
  E.sun.position.copy(c).addScaledVector(dir, 420);
  E.sun.target.position.copy(c);
  E.sun.color.copy(C_.moon).lerp(C_.sunD.clone().lerp(C_.sunS, gold), sm(0, 0.45, day));
  E.sun.intensity = lerp(1.1, 3.3, day) * (1 + gold * 0.5);
  E.hemi.color.copy(C_.hsN).lerp(C_.hsD.clone().lerp(C_.hsS, Math.min(1, gold * 1.3)), day);
  E.hemi.groundColor.copy(C_.hgN).lerp(C_.hgD, day);
  E.hemi.intensity = lerp(1.25, 1.35, day) * (1 + gold * 0.3);
  for (const c of CLOUDS) c.castShadow = day > 0.6; // only their shadows are seen
  const ov = E.weather ? { rain: 0.8, snow: 0.55, cloudy: 0.45 }[E.weather.kind] || 0 : 0;
  for (const [k, [d, s, n]] of Object.entries(SKIES)) SKY[k].value.copy(n).lerp(MIX.copy(d).lerp(s, gold), k === "uGlow" ? sm(0, 0.4, day) : day);
  if (ov) {
    for (const [k, dim] of [["uTop", 0.72], ["uMid", 0.9], ["uHaze", 1], ["uHills", 0.6], ["uCloud", 0.95]])
      SKY[k].value.lerp(MIX.set("#8d9ba8").multiplyScalar(dim * lerp(0.2, 1, day)), ov);
    SKY.uGlow.value.multiplyScalar(1 - ov);
    E.sun.intensity *= 1 - ov * 0.55;
  }
  SKY.uCover.value = lerp(0.44, 0.85, ov);
  SKY.uNight.value = E.night;
  if (day > 0.02) SKY.uSun.value.set(dir.x, 0.026 + Math.max(0, up) * 0.2, dir.z).normalize();
  else SKY.uSun.value.set(-0.8, 0.066, -0.6).normalize();
  E.scene.fog.color.copy(SKY.uHaze.value);
  E.scene.fog.near = lerp(560, 260, ov);
  E.scene.fog.far = lerp(1900, 1300, ov);
  if (E.water) {
    E.water.uniforms.uLight.value.setRGB(lerp(0.38, 1, day), lerp(0.46, 1, day) * (1 - gold * 0.22), lerp(0.55, 1, day) * (1 + gold * 0.02));
  }
  winMat.emissiveIntensity = sm(0.25, 0.85, E.night) * 1.6;
  for (const l of LANT) l.material.opacity = sm(0.3, 0.9, E.night) * 0.9;
  if (E.stars) E.stars.material.opacity = sm(0.55, 0.95, E.night);
  // fireflies at night, pollen in the sun by day
  if (E.flies) {
    E.flies.material.color.set(E.night > 0.5 ? "#e9ff8a" : "#fff3c4");
    E.flies.material.opacity = Math.max(sm(0.5, 0.95, E.night), 0.5 * day * (1 - ov) * sm(0.5, 0.1, E.night));
  }
}
