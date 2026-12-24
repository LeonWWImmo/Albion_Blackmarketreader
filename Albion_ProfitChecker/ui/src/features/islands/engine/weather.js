// Rain and snow.
import * as T from "three";
import { E, U, lerp, rnd, softTex } from "./base.js";

/** Rain and snow fall on the graphics card: every drop starts at its own height and wraps around. */
export function wxBuild(kind) {
  if (E.weather?.obj) {
    E.scene.remove(E.weather.obj);
    E.weather.obj.geometry.dispose();
    E.weather.obj.material.dispose();
  }
  E.weather = { kind, obj: null };
  E.lastTick = 0;
  const rain = kind === "rain";
  if (!rain && kind !== "snow") return;
  const n = rain ? 2200 : 1800,
    ends = rain ? 2 : 1,
    at = new Float32Array(n * ends * 3),
    top = new Float32Array(n * ends);
  for (let i = 0; i < n; i++) {
    const x = rnd(-170, 170),
      y = rnd(0, 120),
      z = rnd(-170, 170);
    for (let k = 0; k < ends; k++) {
      at.set([x + k * 0.35, k * 3, z + k * 0.15], (i * ends + k) * 3);
      top[i * ends + k] = y;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(at, 3));
  g.setAttribute("top", new T.BufferAttribute(top, 1));
  const m = rain
    ? new T.LineBasicMaterial({ color: "#c4dcf0", transparent: true, opacity: 0.5, depthWrite: false })
    : new T.PointsMaterial({ map: softTex, color: "#ffffff", size: 1.5, transparent: true, depthWrite: false, opacity: 0.95 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = U.t;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float top; uniform float uT;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\ntransformed.y+=mod(top-uT*${rain ? "95." : "7."},120.);${rain ? "" : "transformed.x+=sin(uT*.8+top)*1.5;"}`
      );
  };
  E.weather.obj = rain ? new T.LineSegments(g, m) : new T.Points(g, m);
  E.weather.obj.frustumCulled = false;
  E.scene.add(E.weather.obj);
}

/** Snow lies on the ground and the trees while it snows. */
export function coverWithSnow(on) {
  E.snowy = on;
  if (E.terrain) {
    E.terrain.material.emissive.set(on ? "#d5dde5" : "#000000");
    E.terrain.material.emissiveIntensity = on ? 0.3 : 0;
  }
  if (!E.crowns || !E.crownColors) return;
  const colors = E.crowns.instanceColor.array;
  const white = new T.Color("#eef3f6").toArray();
  for (let i = 0; i < colors.length; i++) {
    const k = !on ? 0 : Math.floor(i / 3) % 2 ? 0.82 : 0.4;
    colors[i] = lerp(E.crownColors[i], white[i % 3], k);
  }
  E.crowns.instanceColor.needsUpdate = true;
}
