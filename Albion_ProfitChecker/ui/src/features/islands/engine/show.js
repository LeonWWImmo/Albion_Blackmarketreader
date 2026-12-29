// What the hall of trophies (gallery.js) and the treasury (treasury.js) have in common: a small 3D scene of its
// own at the top of a page, pictures that hang at places in it, a camera that follows the pointer a little.
// It only draws while it is seen, at half speed while nothing moves, and ends with the element it is in.
import * as T from "three";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const QUIET = 32;
/** The edge of a picture before it is scaled to its place, in CSS pixels. */
const PIN = 200;

export const still = () => calm.matches;
export const mix = (a, b, t) => a + (b - a) * t;
export const part = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)));
export const soft = (t) => 1 - (1 - t) ** 3;
/** The same numbers every time. */
export function dice(seed) {
  let a = seed * 7919 + 1;
  return () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646;
}

export function drawn(w, h, draw) {
  const c = document.createElement("canvas");
  Object.assign(c, { width: w, height: h });
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** A soft round spot of light. */
export const glowTex = () =>
  drawn(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.3, "rgba(255,255,255,.42)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  });
/** Floor slabs, a little uneven in tone. */
export const slabs = (light, joint) =>
  drawn(512, 512, (x) => {
    const roll = dice(5);
    x.fillStyle = joint;
    x.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 4; r++)
      for (let k = -1; k < 4; k++) {
        const tone = light + roll() * 14 - 7;
        x.fillStyle = `rgb(${tone},${tone + 2},${tone + 7})`;
        x.fillRect(k * 128 + (r % 2) * 64 + 1.5, r * 128 + 1.5, 125, 125);
      }
  });
/** Dust in the light: a few slow points. */
export function dust(count, [w, h, d]) {
  const roll = dice(11);
  const at = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) at.set([(roll() - 0.5) * w, roll() * h, (roll() - 0.5) * d], i * 3);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(at, 3));
  const p = new T.Points(g, new T.PointsMaterial({ size: 0.045, color: "#ffe9c8", transparent: true, opacity: 0.4, depthWrite: false, blending: T.AdditiveBlending }));
  return Object.assign(p, {
    drift(t) {
      for (let i = 0; i < count; i++) at[i * 3 + 1] = (((at[i * 3 + 1] + 0.0016) % h) + h) % h;
      p.position.x = Math.sin(t * 0.1) * 0.4;
      g.attributes.position.needsUpdate = true;
    }
  });
}

/**
 * Opens a scene in `host` (null without WebGL). `frame(t, dt, look)` moves it and returns whether something still
 * moves; look = where the pointer is, -1 to 1. Returns { scene, camera, pin, wake, begin }; nothing is drawn before begin().
 */
export function openShow(host, frame, fov = 35) {
  const canvas = document.createElement("canvas");
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(fov, 1, 0.5, 120);
  scene.background = new T.Color("#07090c");
  scene.fog = new T.Fog("#07090c", 14, 40);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  host.prepend(canvas);

  const end = new AbortController();
  const pins = new Set();
  const look = { x: 0, y: 0 };
  const to = { x: 0, y: 0 };
  const v = new T.Vector3();
  let raf = 0;
  let last = 0;
  let start = 0;
  let seen = true;
  /** The graphics card gets its programs first, beside the page: without this the page would stand still for seconds. */
  let ready = false;
  let moving = true;

  function place({ el, at, size }) {
    v.copy(at).project(camera);
    const px = (size / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(at))) * host.clientHeight;
    const shown = v.z < 1 && Math.abs(v.x) < 1.4;
    el.style.visibility = shown ? "" : "hidden";
    if (shown) el.style.transform = `translate(${((v.x + 1) / 2) * host.clientWidth}px, ${((1 - v.y) / 2) * host.clientHeight}px) translate(-50%, -50%) scale(${px / PIN})`;
  }
  function draw(now) {
    raf = 0;
    if (!seen || document.hidden || end.signal.aborted) return;
    raf = requestAnimationFrame(draw);
    if (last && !moving && now - last < QUIET) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    start ||= now;
    for (const k of ["x", "y"]) look[k] += (to[k] - look[k]) * (1 - Math.exp(-dt * 3));
    moving = frame((now - start) / 1000, dt, look) || Math.abs(to.x - look.x) + Math.abs(to.y - look.y) > 0.01;
    camera.updateMatrixWorld();
    for (const p of pins) place(p);
    renderer.render(scene, camera);
    if (still() && !moving) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  function wake() {
    moving = true;
    if (raf || !ready) return;
    last = 0;
    raf = requestAnimationFrame(draw);
  }
  const size = new ResizeObserver(() => {
    if (!host.clientWidth) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    wake();
  });
  size.observe(host);
  const sight = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (!host.isConnected) close(); // the page behind it is gone
    else if (seen) wake();
  });
  sight.observe(host);
  const { signal } = end;
  document.addEventListener("visibilitychange", () => !document.hidden && wake(), { signal });
  if (!calm.matches && matchMedia("(hover: hover)").matches)
    addEventListener("pointermove", (e) => Object.assign(to, { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 }), { signal, passive: true });

  /** Call it when everything that is ever lit stands in the scene. */
  async function begin() {
    await renderer.compileAsync(scene, camera).catch(() => {});
    if (end.signal.aborted) return;
    ready = true;
    wake();
  }
  function close() {
    if (end.signal.aborted) return;
    end.abort();
    cancelAnimationFrame(raf);
    size.disconnect();
    sight.disconnect();
    scene.traverse((o) => {
      o.geometry?.dispose();
      if (o.isInstancedMesh || o.isLight) o.dispose();
      for (const m of [o.material].flat()) {
        m?.map?.dispose();
        m?.dispose();
      }
    });
    scene.environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  return {
    scene,
    camera,
    wake,
    begin,
    /** Hangs an element at a place, `size` wide in the scene; returns the way to take it down. */
    pin(el, at, size) {
      const p = { el, at, size };
      Object.assign(el.style, { position: "absolute", left: "0", top: "0", width: `${PIN}px`, height: `${PIN}px`, visibility: "hidden" });
      pins.add(p);
      return () => {
        pins.delete(p);
        el.remove();
      };
    }
  };
}
