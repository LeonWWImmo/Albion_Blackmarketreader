// The ground of an island: terrain, sea, plants, harbour, places to click.
import * as T from "three";
import { PSIZE, loadGuildMap, loadMap } from "../core/data.js";
import { inGuild, mapKey, mapOf } from "../core/state.js";
import { islandLoading, islandReady } from "../ui/app.js";
import {
  BEAMS,
  BOATS,
  BURST,
  CHIM,
  CLOUDS,
  COINS,
  E,
  FIRES,
  FLAGS,
  HIT,
  INN,
  LANT,
  PICK,
  POIPICK,
  POPS,
  RABBITS,
  SEA,
  SP,
  STAND,
  U,
  bake,
  ball,
  box,
  clamp,
  freeTree,
  gBox,
  gCone,
  gCyl,
  gIco,
  glowMat,
  hitBox,
  lerp,
  loadImg,
  mat,
  mesh,
  parse,
  prism,
  rnd,
  sm,
  softTex
} from "./base.js";
import { islandFocus, phone, resetCam } from "./camera.js";
import { guildIsle } from "./guildIsle.js";
import { hallBuild } from "./hall.js";
import { SIGNS } from "./labels.js";
import { SKY, SKY_GLSL, skyDome } from "./sky.js";
import { chest, dummy, galleon, kiosk, rabbit, rowboat } from "./models.js";
import { sync } from "./spots.js";
import { FOREST, GRASS, blurRows, groundColors, groundTypes, paintTerrain } from "./terrain.js";

export const BUILD = { n: 0 };

export const showsIsland = () => !!(E.world && E.spots && E.built === mapKey() && SP.farm0);

const WATER_VERT = `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const WATER_FRAG = `${SKY_GLSL}
      uniform sampler2D uH; uniform vec4 uBox; uniform float uT; uniform vec3 uDeep,uShal,uLight; varying vec3 vW;
      /* height of the ground and how near the land is */
      vec2 th(vec2 p){ vec2 uv=(p-uBox.xy)/uBox.zw; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return vec2(-4.5,0.); vec4 t=texture2D(uH,uv); return vec2(t.r*14.-6.,t.g); }
      vec2 wv(vec2 p,vec2 d,float f,float s){ float a=dot(p,d)*f+uT*s; return d*f*cos(a); }
      float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+1.),f.x),f.y); }
      void main(){ vec2 p=vW.xz; vec3 v=cameraPosition-vW; float dist=length(v); v/=dist; float out_=distance(p,uFar.xy), fade=smoothstep(uFar.z,uFar.w,out_);
        vec2 bed=th(p); float d=-bed.x, big=ns(p*.018+uT*.02), fine=ns(p*.23+vec2(uT*.35,-uT*.22));
        vec2 g=wv(p,normalize(vec2(.8,.6)),.21,1.3)*.5+wv(p,normalize(vec2(-.5,.9)),.33,1.7)*.35+wv(p,normalize(vec2(.3,-.95)),.57,2.3)*.2+wv(p,normalize(vec2(-.9,-.2)),.91,2.9)*.12;
        vec2 rip=vec2(ns(p*.55+uT*.5),ns(p.yx*.55-uT*.45+9.))-.5;
        g=(g*(.35+big*.9)+rip*.4)*mix(1.,.1,smoothstep(120.,480.,dist));
        vec3 n=normalize(vec3(-g.x,1.,-g.y)), r=reflect(-v,n);
        /* from bright shallows over turquoise to the deep blue further out */
        float sh=smoothstep(4.6,.2,d);
        vec3 deep=uDeep*vec3(.34,.5,.72), c=mix(uDeep,deep,clamp(smoothstep(.45,1.5,out_/uFar.z)*.9+(big-.5)*.45,0.,1.));
        c=mix(c,uShal,clamp(sh*sh*.8+smoothstep(.05,.95,bed.y+(big-.5)*.25)*.68,0.,.92));
        c+=vec3(.1,.16,.15)*pow(1.-abs(fine*2.-1.),5.)*sh*.5;
        c*=uLight;
        float fr=.04+.96*pow(1.-max(dot(n,v),0.),4.);
        c=mix(c,skyAt(r,max(r.y,0.)*.6),min(fr,1.)*.55);
        float sp=max(dot(normalize(vec3(r.x,max(r.y,0.),r.z)),uSun),0.);
        c+=uGlow*(pow(sp,24.)*.1+pow(sp,300.)*.55);
        /* the glittering path below a low sun or the moon */
        float path=pow(max(dot(normalize(-v.xz),normalize(uSun.xz)),0.),130.)*(.3+.7*smoothstep(70.,280.,dist))*(1.-smoothstep(.08,.3,uSun.y))*smoothstep(-.1,.8,out_/uFar.z);
        c+=uGlow*path*(.12+1.5*smoothstep(.62,.95,ns(vec2(dot(p,vec2(uSun.z,-uSun.x))*.16,dot(p,uSun.xz)*.62)+vec2(uT*.2,uT*.9))));
        c+=uGlow*(1.-uNight)*.2*(1.-smoothstep(120.,330.,dist))*smoothstep(.78,1.,ns(p*vec2(.7,1.1)+vec2(uT*.6,-uT*.4)))*smoothstep(.45,.75,big);
        float wob=.22*sin(uT*1.2+p.x*.11+p.y*.09)+(fine-.5)*.5, band=abs(d-.45-wob), band2=abs(d-1.5-wob*1.6);
        float f=smoothstep(.34,.0,band)*.5+smoothstep(.16,.0,band2)*.22*fine+smoothstep(.55,.0,d)*.42;
        f=clamp(f,0.,.75); c=mix(c,vec3(.95,.98,1.)*uLight,f);
        float a=max(mix(.95,.55,sh),f);
        c=mix(c,skyAt(-v,-v.y-horizon(-v)),fade); a=mix(a,1.,fade);
        gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`;

/** A height as the brightness the water reads. */
export const depthByte = (h) => clamp((h + 6) / 14, 0, 1) * 255;

/** Leaves move in the wind, worked out on the graphics card. */
const sway = (mt) => {
  mt.onBeforeCompile = (sh) => {
    sh.uniforms.uT = U.t;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uT;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17; transformed.x+=sin(uT*1.3+ph)*.09*max(position.y,0.);transformed.z+=cos(uT*1.1+ph)*.06*max(position.y,0.);\n#endif"
      );
  };
  return mt;
};

export const SHALLOW = {
  FOREST: "#7fcfdc",
  STEPPE: "#86d2dc",
  HIGHLAND: "#7fcad8",
  SWAMP: "#78bcc6",
  MOUNTAIN: "#8fd3e0",
  CAERLEON: "#6fb3c4",
  MISTS: "#86cbd6"
};

export const wx = (x) => x - E.field.cx;

export const wz = (z) => -(z - E.field.cz);

export const mx = (X) => X + E.field.cx;

export const mz = (Z) => E.field.cz - Z;

export const hW = (X, Z) => hAt(mx(X), mz(Z));

/** The heights of an island, read from the grey picture in its map file. */
export async function rasterField(m) {
  const [x0, z0, x1, z1] = m.box;
  const { low = -6, range = 14 } = m.raster;
  const img = await loadImg(m.raster.height);
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const h = new Float32Array(c.width * c.height);
  for (let i = 0; i < h.length; i++) h[i] = (d[i * 4] / 255) * range + low;
  return { x0, z0, x1, z1, W: c.width, Hh: c.height, h, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
}

/** Takes the island on screen apart. */
export function clearWorld() {
  if (E.world) {
    E.scene.remove(E.world);
    freeTree(E.world);
  }
  if (E.weather?.obj) {
    E.scene.remove(E.weather.obj);
    E.weather.obj.geometry.dispose();
    E.weather.obj.material.dispose();
  }
  E.world = E.spots = null;
  E.labels.innerHTML = "";
  E.labels.classList.remove("room");
  SIGNS.clear();
  INN.cur = null;
  STAND.g = null;
  E.snowy = false;
  E.hall = E.ghost = E.bank = E.pile = E.crowns = E.trunks = E.crownColors = E.weather = E.focus = E.flies = E.hover = E.hotPoi = null;
  E.tier = -1;
  for (const k in SP) delete SP[k];
  for (const list of [POPS, BEAMS, FIRES, COINS, BURST, CLOUDS, BOATS, FLAGS, RABBITS, PICK, POIPICK, CHIM, LANT]) list.length = 0;
}

export async function buildWorld(city) {
  const mine = ++BUILD.n;
  E.built = mapKey();
  islandLoading();
  clearWorld();
  const m = await (inGuild() ? loadGuildMap : loadMap)(city);
  const [field, types] = await Promise.all([rasterField(m), groundTypes(m)]);
  if (mine !== BUILD.n || !E.renderer) return; // another island was opened meanwhile, or the page left
  E.field = field;
  E.world = new T.Group();
  E.scene.add(E.world);
  addGround(m, paintTerrain(m, types, 4));
  addWater(m);
  addPlants(m);
  addMeadow(m, types);
  addDocks(m);
  for (const p of m.poi) {
    const g = poiModel(p);
    if (g) E.world.add(g);
  }
  harbour(m);
  if (m.guild) guildIsle(m);
  if (m.log) addLog(m.log);
  if (E.bank) bake(E.bank, [...FLAGS, E.pile]);
  bake(E.world, [...FLAGS, ...BOATS, ...RABBITS, E.bank]);
  addSky();
  E.spots = new T.Group();
  E.world.add(E.spots);
  hallBuild();
  sync();
  if (!SEA.on) resetCam(true);
  E.renderer.compile(E.scene, E.camera);
  islandReady();
}

const SEABED = -4.55;
const seaSize = ({ box: [x0, z0, x1, z1] }) => Math.max(x1 - x0, z1 - z0);
/** The ground: a grid with the heights of the game's map, painted from its ground types. */
function addGround(m, paint) {
  const tex = new T.CanvasTexture(paint);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = Math.min(8, E.renderer.capabilities.getMaxAnisotropy());
  const st = 1.25,
    nx = Math.ceil((E.field.x1 - E.field.x0) / st) + 1,
    nz = Math.ceil((E.field.z1 - E.field.z0) / st) + 1,
    P3 = new Float32Array(nx * nz * 3),
    UV = new Float32Array(nx * nz * 2),
    idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = Math.min(E.field.x1, E.field.x0 + i * st),
        z = Math.max(E.field.z0, E.field.z1 - j * st),
        k = j * nx + i;
      P3[k * 3] = wx(x);
      P3[k * 3 + 1] = hAt(x, z);
      P3[k * 3 + 2] = wz(z);
      UV[k * 2] = (x - E.field.x0) / (E.field.x1 - E.field.x0);
      UV[k * 2 + 1] = (z - E.field.z0) / (E.field.z1 - E.field.z0);
    }
  let n = 0;
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i,
        c = a + nx;
      if (Math.max(...[a, a + 1, c, c + 1].map((v) => P3[v * 3 + 1])) < SEABED) continue; // under the sea floor
      for (const v of [a, c, a + 1, a + 1, c, c + 1]) idx[n++] = v;
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(P3, 3));
  geo.setAttribute("uv", new T.BufferAttribute(UV, 2));
  geo.setIndex(new T.BufferAttribute(idx.slice(0, n), 1));
  geo.computeVertexNormals();
  // steep parts are rock
  const N = geo.attributes.normal.array,
    cliff = new Float32Array(nx * nz);
  for (let k = 0; k < cliff.length; k++) cliff[k] = (1 - sm(0.5, 0.8, N[k * 3 + 1])) * sm(-0.6, 0.9, P3[k * 3 + 1]);
  geo.setAttribute("cliff", new T.BufferAttribute(cliff, 1));
  const mt = new T.MeshLambertMaterial({ map: tex });
  mt.onBeforeCompile = (sh) => {
    sh.uniforms.uCliff = { value: new T.Color("#8f877b") };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float cliff; varying float vCliff; varying float vY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCliff=cliff; vY=position.y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCliff; varying float vY; uniform vec3 uCliff;")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n{ float b=clamp(.55+.12*vY,.45,1.05)*(.93+.07*sin(vY*6.)); diffuseColor.rgb=mix(diffuseColor.rgb,uCliff*b,vCliff); }"
      );
  };
  E.terrain = mesh(geo, mt, 0, 0, 0, false);
  E.world.add(E.terrain);
}

/** The sea's material: colour and foam follow the heights in `heights`, laid over `box`; it ends as `far` says (sky.js). */
export function waterOf(heights, box, shallow, light, far) {
  heights.magFilter = heights.minFilter = T.LinearFilter;
  heights.needsUpdate = true;
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      ...SKY,
      uFar: { value: far },
      uT: U.t,
      uH: { value: heights },
      uBox: { value: box },
      uDeep: { value: new T.Color("#1a93b8") },
      uShal: { value: new T.Color(shallow) },
      uLight: { value: light }
    }
  });
}

/** A round piece of sea as big as `far` says. */
export function seaDisc({ x, y, w }, material, height) {
  const disc = new T.Mesh(new T.CircleGeometry(w, 72).rotateX(-Math.PI / 2), material);
  disc.position.set(x, height, y);
  disc.renderOrder = material.transparent ? 2 : 0;
  return disc;
}

function addWater(m) {
  const { x, z } = islandFocus(),
    ext = seaSize(m),
    far = new T.Vector4(x, z, ext * 0.8, ext * 1.55);
  const px = new Uint8Array(E.field.h.length * 4);
  // green: how near the land is, for a wide band of bright water around it
  let near = Float32Array.from(E.field.h, (h) => (h > 0 ? 1 : 0));
  for (let pass = 0; pass < 2; pass++) near = blurRows(blurRows(near, E.field.W, E.field.Hh), E.field.Hh, E.field.W);
  E.field.h.forEach((h, i) => {
    px[i * 4] = depthByte(h);
    px[i * 4 + 1] = Math.sqrt(near[i]) * 255;
    px[i * 4 + 3] = 255;
  });
  E.water = waterOf(
    new T.DataTexture(px, E.field.W, E.field.Hh),
    new T.Vector4(-E.field.W / 2, -E.field.Hh / 2, E.field.W, E.field.Hh),
    SHALLOW[m.biome],
    new T.Color(1, 1, 1),
    far
  );
  E.world.add(seaDisc(far, E.water, 0), seaDisc(far, mat("#1f7f98"), SEABED), skyDome(far));
}

/** Whether a place is taken by the guild's hall or its training ground. */
const within = ({ hall, arena }, x, z) => !!hall && ((Math.abs(x - hall.x) < 27 && Math.abs(z - hall.z) < 31) || (Math.abs(x - arena.x) < arena.w / 2 && Math.abs(z - arena.z) < arena.d / 2));

/** Trees, bushes and rocks, one mesh each; fireflies for the night. */
function addPlants(m) {
  E.taken = ["farm", "small"].flatMap((kind) => m.plots[kind].map(([x, z]) => [x, z, PSIZE[kind] * 0.72 + 2]));
  const free = (x, z) => !E.taken.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r) && !m.poi.some((p) => Math.hypot(x - p.x, z - p.z) < 9) && !within(m, x, z);
  const above = (list, min) => parse(list).filter(([x, z]) => free(x, z) && hAt(x, z) > min);
  const M4 = new T.Matrix4(),
    Q = new T.Quaternion(),
    V1 = new T.Vector3(),
    Sc = new T.Vector3(),
    C = new T.Color(),
    up = new T.Vector3(0, 1, 0),
    green = new T.Color(groundColors(m.biome)[6]);
  const trees = above(m.tree, 1.5);
  const crowns = new T.InstancedMesh(gIco(1, 0), sway(new T.MeshLambertMaterial({ flatShading: true })), trees.length * 2),
    trunks = new T.InstancedMesh(gCyl(0.35, 0.5, 1, 5), mat("#9a6a3a"), trees.length);
  trees.forEach(([x, z, r], i) => {
    const y = hAt(x, z),
      s = clamp(r, 2.4, 4.4) * rnd(0.85, 1.15),
      X = wx(x),
      Z = wz(z);
    trunks.setMatrixAt(i, M4.compose(V1.set(X, y + s * 0.45, Z), Q.identity(), Sc.set(s * 0.32, s * 0.9, s * 0.32)));
    Q.setFromAxisAngle(up, rnd(0, 6));
    crowns.setMatrixAt(i * 2, M4.compose(V1.set(X, y + s * 1.35, Z), Q, Sc.set(s * 0.95, s * 0.85, s * 0.95)));
    crowns.setMatrixAt(i * 2 + 1, M4.compose(V1.set(X + rnd(-0.4, 0.4), y + s * 2, Z + rnd(-0.4, 0.4)), Q, Sc.set(s * 0.62, s * 0.6, s * 0.62)));
    crowns.setColorAt(i * 2, C.copy(green).offsetHSL(rnd(-0.02, 0.03), 0, rnd(-0.08, 0.1)));
    crowns.setColorAt(i * 2 + 1, C.offsetHSL(0, 0, 0.05));
  });
  const bushes = above(m.bush, 1.5),
    bush = new T.InstancedMesh(gIco(1, 0), sway(new T.MeshLambertMaterial({ flatShading: true })), bushes.length);
  bushes.forEach(([x, z, r], i) => {
    const s = clamp(r, 1.2, 2.6);
    bush.setMatrixAt(i, M4.compose(V1.set(wx(x), hAt(x, z) + s * 0.45, wz(z)), Q.setFromAxisAngle(up, rnd(0, 6)), Sc.set(s, s * 0.75, s)));
    bush.setColorAt(i, C.copy(green).offsetHSL(0.02, 0.05, rnd(0.02, 0.12)));
  });
  const rocks = above(m.rock, 0.3),
    rock = new T.InstancedMesh(new T.DodecahedronGeometry(1, 0), new T.MeshLambertMaterial({ flatShading: true }), rocks.length);
  rocks.forEach(([x, z], i) => {
    const s = rnd(0.9, 1.8);
    rock.setMatrixAt(
      i,
      M4.compose(V1.set(wx(x), hAt(x, z) + s * 0.3, wz(z)), Q.setFromEuler(new T.Euler(rnd(0, 3), rnd(0, 3), 0)), Sc.set(s * 1.2, s * 0.8, s))
    );
    rock.setColorAt(i, C.set("#9aa0a2").offsetHSL(0, 0, rnd(-0.08, 0.06)));
  });
  for (const o of [crowns, trunks, bush, rock]) o.castShadow = true;
  crowns.receiveShadow = true;
  E.world.add(crowns, trunks, bush, rock);
  E.crowns = crowns;
  E.trunks = trunks;
  E.crownColors = crowns.instanceColor?.array.slice() ?? null;
  const n = Math.min(120, trees.length * 2 + 20),
    at = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [x, z] = trees[i % Math.max(1, trees.length)] ?? [E.field.cx, E.field.cz];
    at.set([wx(x) + rnd(-8, 8), hAt(x, z) + rnd(2, 9), wz(z) + rnd(-8, 8)], i * 3);
  }
  const fg = new T.BufferGeometry();
  fg.setAttribute("position", new T.BufferAttribute(at, 3));
  fg.userData.base = at.slice();
  E.flies = new T.Points(
    fg,
    new T.PointsMaterial({ map: softTex, size: 2.2, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 })
  );
  E.world.add(E.flies);
}

/** Grass tufts and flowers on the open ground, one mesh each; they only move on the graphics card. */
function addMeadow(m, types) {
  const [w, h] = m.raster.grid,
    M4 = new T.Matrix4(),
    Q = new T.Quaternion(),
    V1 = new T.Vector3(),
    Sc = new T.Vector3(),
    C = new T.Color(),
    up = new T.Vector3(0, 1, 0),
    green = new T.Color(groundColors(m.biome)[0]),
    kept = [...E.taken, ...m.poi.map((p) => [p.x, p.z, 9])],
    spots = [],
    want = phone() ? 2600 : 6500;
  for (let i = 0; i < want * 6 && spots.length < want; i++) {
    const px = Math.random() * w,
      py = Math.random() * h,
      type = types[(py | 0) * w + (px | 0)],
      x = E.field.x0 + (px / w) * (E.field.x1 - E.field.x0),
      z = E.field.z1 - (py / h) * (E.field.z1 - E.field.z0);
    if ((type !== GRASS && type !== FOREST) || kept.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) || within(m, x, z)) continue;
    const y = hAt(x, z);
    if (y > 0.8 && Math.abs(hAt(x + 1.5, z) - y) + Math.abs(hAt(x, z + 1.5) - y) < 1.6) spots.push([wx(x), y, wz(z)]);
  }
  // three blades, dark at the root
  const blades = new T.BufferGeometry(),
    P3 = [],
    N = [],
    K = [];
  for (let b = 0; b < 3; b++) {
    const a = b * 2.1,
      [c, s] = [Math.cos(a), Math.sin(a)];
    P3.push(c * 0.3, 0, s * 0.3, -c * 0.3, 0, -s * 0.3, s * 0.45, 1, -c * 0.45);
    for (const k of [0.85, 0.85, 1.4]) {
      N.push(0, 1, 0);
      K.push(k, k, k);
    }
  }
  for (const [name, list] of [["position", P3], ["normal", N], ["color", K]]) blades.setAttribute(name, new T.Float32BufferAttribute(list, 3));
  const leaf = sway(new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })),
    wind = leaf.onBeforeCompile;
  leaf.onBeforeCompile = (sh) => {
    wind(sh);
    // lit like the ground it stands on, from both sides
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal), nonPerturbedNormal=normal;");
  };
  const grass = new T.InstancedMesh(blades, leaf, spots.length);
  spots.forEach(([x, y, z], i) => {
    const s = rnd(0.6, 1.4);
    grass.setMatrixAt(i, M4.compose(V1.set(x, y - 0.08, z), Q.setFromAxisAngle(up, rnd(0, 6)), Sc.set(s, s * rnd(0.8, 1.2), s)));
    grass.setColorAt(i, C.copy(green).offsetHSL(rnd(-0.03, 0.04), rnd(0, 0.12), rnd(0, 0.09)));
  });
  // flowers stand in small groups of one colour
  const beds = Math.min(46, spots.length),
    flowers = new T.InstancedMesh(gIco(1, 0), sway(new T.MeshLambertMaterial({ flatShading: true })), beds * 7);
  for (let i = 0; i < beds; i++) {
    const [x, , z] = spots[(i * 137) % spots.length],
      color = ["#fff6e0", "#ffd84a", "#c58bff", "#ff7f8e", "#7fb8ff"][i % 5];
    for (let k = 0; k < 7; k++) {
      const X = x + rnd(-2.6, 2.6),
        Z = z + rnd(-2.6, 2.6),
        s = rnd(0.26, 0.42);
      flowers.setMatrixAt(i * 7 + k, M4.compose(V1.set(X, hW(X, Z) + rnd(0.6, 1), Z), Q.identity(), Sc.set(s, s * 0.7, s)));
      flowers.setColorAt(i * 7 + k, C.set(color));
    }
  }
  grass.receiveShadow = flowers.receiveShadow = true;
  E.world.add(grass, flowers);
}

/** Landing stages, and arched bridges where the ground is high on both sides. */
function addDocks(m) {
  for (const [x, z, w, h] of parse(m.dock)) {
    let top = 0.9;
    for (let a = -4; a <= w + 4; a += 2) for (let b = -4; b <= h + 4; b += 2) top = Math.max(top, hAt(x + a, z + b));
    top = Math.min(top, m.guild ? 9 : 5.2) + 0.15;
    const d = new T.Group();
    d.position.set(wx(x + w / 2), 0, wz(z + h / 2));
    E.world.add(d);
    if (top > 4 && hAt(x + w / 2, z + h / 2) < 2) {
      const along = w >= h,
        L = (along ? w : h) + 8,
        n = 14;
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n,
          y = top + 2.2 * Math.sin(Math.PI * f),
          o = -L / 2 + f * L,
          pl = box(along ? L / n - 0.15 : 6, 0.35, along ? 6 : L / n - 0.15, k % 2 ? "#9b7a52" : "#a8865c", along ? o : 0, y, along ? 0 : o);
        pl.rotation[along ? "z" : "x"] = (along ? 1 : -1) * Math.cos(Math.PI * f) * 0.45;
        d.add(pl);
        if (k % 3 === 0) for (const sg of [-1, 1]) d.add(box(0.4, 1.6, 0.4, "#6d4f33", along ? o : sg * 3, y + 0.8, along ? sg * 3 : o));
      }
      for (const sg of [-1, 1]) d.add(box(along ? L : 0.25, 0.25, along ? 0.25 : L, "#7a5534", along ? 0 : sg * 3, top + 2.4, along ? sg * 3 : 0));
      continue;
    }
    for (let k = 0; k < 5; k++) d.add(box(w / 5 - 0.25, 0.35, h, k % 2 ? "#9b7a52" : "#a8865c", -w / 2 + w / 10 + (k * w) / 5, top, 0));
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ])
      d.add(box(0.6, top + 4.6, 0.6, "#6d4f33", a * (w / 2 - 0.4), top / 2 - 2.3, b * (h / 2 - 0.4)));
  }
}

/** The fallen tree one can walk over. */
function addLog([[ax, az], [bx, bz]]) {
  const A = new T.Vector3(wx(ax), 0, wz(az)),
    B = new T.Vector3(wx(bx), 0, wz(bz)),
    len = A.distanceTo(B) + 10,
    lg = new T.Group();
  lg.position.copy(A).add(B).multiplyScalar(0.5);
  lg.position.y = Math.max(hAt(ax, az), hAt(bx, bz)) + 0.6;
  lg.rotation.y = Math.atan2(-(B.z - A.z), B.x - A.x);
  const tr = mesh(gCyl(1.9, 2.3, len, 9), mat("#7a5a3a"));
  tr.rotation.z = Math.PI / 2;
  lg.add(tr);
  const moss = mesh(gCyl(1.95, 2.35, len * 0.8, 9), mat("#5f7f2e"));
  moss.rotation.z = Math.PI / 2;
  moss.position.y = 0.35;
  moss.scale.set(1, 0.55, 1);
  lg.add(moss);
  for (const sg of [-1, 1]) lg.add(mesh(gCyl(2.4, 2.6, 0.6, 9), mat("#b08a5a"), (sg * len) / 2, 0, 0).rotateZ(Math.PI / 2));
  E.world.add(lg);
}

function poiModel(p) {
  const g = new T.Group();
  g.position.set(wx(p.x), Math.max(hAt(p.x, p.z), 0.6), wz(p.z));
  if (p.n === "FASTTRAVEL_POINT_ISLAND") {
    g.add(box(0.4, 4, 0.4, "#6d4f33", 0, 2, 0), box(2.6, 1, 0.2, "#c9a46a", 0.9, 3.4, 0), box(2.2, 0.9, 0.2, "#c9a46a", -0.7, 2.4, 0));
    return g;
  }
  if (p.n === "FARMING_MERCHANT") {
    g.add(box(9, 0.5, 6, "#b08a5c", 0, 0.25, 0));
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ])
      g.add(box(0.45, 5, 0.45, "#7a5534", a * 4.1, 2.7, b * 2.6));
    for (let k = 0; k < 6; k++) g.add(box(1.5, 0.3, 6.8, k % 2 ? "#f4efe6" : "#d9463b", -3.75 + k * 1.5, 5.3 + (k % 2) * 0.05, 0));
    g.add(box(7, 1.6, 1.4, "#8a6440", 0, 1.3, 1.8));
    for (const [a, c] of [
      [-2.4, "#f97316"],
      [0, "#facc15"],
      [2.4, "#84cc16"]
    ])
      g.add(box(1.8, 0.9, 1.1, "#9c7448", a, 2.5, 1.8), ball(0.55, c, a, 3.1, 1.8));
    g.add(box(0.25, 7, 0.25, "#5a3d22", 4.6, 3.5, 2.6), box(0.12, 2.6, 1.8, "#d9a63a", 4.6, 5.6, 1.6));
  } else if (p.n === "BANK_ISLAND") {
    g.add(box(10, 0.5, 8, "#a49b8c", 0, 0.25, 0), box(9, 0.2, 7, "#bdb4a3", 0, 0.55, 0));
    for (const [x, z, ry] of [
      [-2.8, -0.6, 0.3],
      [2.8, -0.2, -0.2],
      [0, 2, 0]
    ]) {
      const c = chest();
      c.position.set(x, 0.6, z);
      c.rotation.y = ry;
      c.scale.setScalar(1.25);
      g.add(c);
    }
    for (let k = 0; k < 9; k++) g.add(mesh(gCyl(0.38, 0.38, 0.14, 10), mat("#f2c14e", { emissive: "#5a4108" }), rnd(-1, 1), 0.72 + k * 0.1, rnd(-1.6, -0.6)));
    const fl = new T.Group();
    fl.position.set(-4.4, 7, 3.2);
    fl.add(box(0.08, 2.4, 2.6, "#2f6fb0", 0, -0.4, 1.3), box(0.1, 0.6, 0.6, "#f2c14e", 0.05, -0.2, 1.3));
    g.add(box(0.3, 8, 0.3, "#4a3a2a", -4.4, 4, 3.2), fl);
    FLAGS.push(fl);
    E.bank = g;
    E.pile = new T.Group();
    g.add(E.pile);
  } else return null;
  const hit = p.n === "BANK_ISLAND" ? hitBox(16, 11, 16, 4, { poi: p.n }) : hitBox(12, 9, 12, 4, { poi: p.n });
  g.add(hit);
  POIPICK.push(hit);
  g.userData.poi = p.n;
  return g;
}

export function hAt(x, z) {
  /* map coords */
  const px = x - E.field.x0,
    py = E.field.z1 - z;
  if (px < 0 || py < 0 || px > E.field.W - 1.001 || py > E.field.Hh - 1.001) return -4.5;
  const ix = px | 0,
    iy = py | 0,
    fx = px - ix,
    fy = py - iy,
    i = iy * E.field.W + ix,
    a = E.field.h;
  return lerp(lerp(a[i], a[i + 1], fx), lerp(a[i + E.field.W], a[i + E.field.W + 1], fx), fy);
}

export function hop(r, dt) {
  const u = r.userData;
  if (u.wait > 0) {
    u.wait -= dt;
    r.position.y = hW(r.position.x, r.position.z);
    return;
  }
  const dx = u.tx - r.position.x,
    dz = u.tz - r.position.z,
    d = Math.hypot(dx, dz);
  if (d < 0.3) {
    for (let tr = 0; tr < 12; tr++) {
      const X = u.home[0] + rnd(-14, 14),
        Z = u.home[1] + rnd(-14, 14);
      if (hW(X, Z) > 0.3 && Math.abs(hW(X, Z) - hW(r.position.x, r.position.z)) < 3) {
        u.tx = X;
        u.tz = Z;
        break;
      }
    }
    u.wait = Math.random() < 0.4 ? rnd(1.5, 5) : rnd(0.1, 0.6);
    return;
  }
  const sp = 5.5 * dt,
    k = Math.min(1, sp / d);
  r.position.x += dx * k;
  r.position.z += dz * k;
  r.rotation.y = Math.atan2(dx, dz);
  u.ph += dt * 9;
  r.position.y = hW(r.position.x, r.position.z) + Math.abs(Math.sin(u.ph)) * 0.9;
}

/** Whether a point of the map lies on the stone quay. */
function onQuay({ quay: Q }, x, z) {
  let c = false;
  for (let i = 0, j = Q.length - 1; i < Q.length; j = i++)
    if (Q[i][1] > z !== Q[j][1] > z && x < ((Q[j][0] - Q[i][0]) * (z - Q[i][1])) / (Q[j][1] - Q[i][1]) + Q[i][0]) c = !c;
  return c;
}

/** Hull of the galleon in map units, from its middle: stern, bow, half its width with the sails. */
const HULL = { stern: -11, bow: 15, side: 4.6 };
/** Where the galleon lies: along the quay as in the blueprint, moved out until all of it floats beside the stone. */
function berth(m) {
  const [x, z] = m.ship,
    len = Math.hypot(m.shipDir[0] - x, m.shipDir[1] - z),
    [ux, uz] = [(m.shipDir[0] - x) / len, (m.shipDir[1] - z) / len],
    docks = parse(m.dock),
    mid = [0, 1].map((k) => m.quay.reduce((a, p) => a + p[k], 0) / m.quay.length),
    out = (x - mid[0]) * -uz + (z - mid[1]) * ux > 0 ? 1 : -1,
    [nx, nz] = [-uz * out, ux * out],
    wet = (px, pz) => !onQuay(m, px, pz) && hAt(px, pz) < -1.4 && !docks.some(([a, b, w, h]) => px > a && px < a + w && pz > b && pz < b + h),
    floats = (d) => {
      for (let l = HULL.stern; l <= HULL.bow; l += 2)
        for (const s of [-HULL.side, 0, HULL.side]) if (!wet(x + nx * (d + s) + ux * l, z + nz * (d + s) + uz * l)) return false;
      return true;
    };
  let d = 0;
  while (d < 60 && !floats(d)) d += 0.5;
  return { x: x + nx * d, z: z + nz * d, angle: Math.atan2(uz, ux) };
}

function harbour(m) {
  const yQ = m.quayY,
    pts = m.quay.map(([x, z]) => new T.Vector2(wx(x), z - E.field.cz)),
    sh = new T.Shape(pts);
  const q = mesh(new T.ExtrudeGeometry(sh, { depth: yQ + 5, bevelEnabled: false }).rotateX(-Math.PI / 2), mat("#a3968a"), 0, -5, 0);
  E.world.add(q);
  /* low stone walls with chain railings along the water side */
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k],
      b = pts[(k + 1) % pts.length],
      ma = [(a.x + b.x) / 2, -(a.y + b.y) / 2];
    if (hW(ma[0], ma[1]) > 3) continue;
    const len = a.distanceTo(b),
      n = Math.max(1, Math.round(len / 5));
    for (let j = 0; j <= n; j++) {
      const x = lerp(a.x, b.x, j / n),
        z = -lerp(a.y, b.y, j / n);
      E.world.add(box(0.9, 1.6, 0.9, "#8f8275", x, yQ + 0.8, z));
    }
    const ch = box(len, 0.18, 0.18, "#3b4a8a", (a.x + b.x) / 2, yQ + 1.1, -(a.y + b.y) / 2);
    ch.rotation.y = Math.atan2(a.y - b.y, b.x - a.x) * -1;
    ch.rotation.y = -Math.atan2(-(b.y - a.y), b.x - a.x);
    E.world.add(ch);
  }
  /* lighthouse */
  if (m.tower) {
    let [tx, tz] = m.tower;
    const t = new T.Group(),
      Q = m.quay,
      qx = Q.reduce((a, p) => a + p[0], 0) / Q.length,
      qz = Q.reduce((a, p) => a + p[1], 0) / Q.length;
    /* the tower always stands on the quay or on land, with its whole foot */
    const firm = (x, z) =>
      [
        [0, 0],
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4]
      ].every(([a, b]) => onQuay(m, x + a, z + b) || hAt(x + a, z + b) > 0.5);
    if (!onQuay(m, tx, tz) && hAt(tx, tz) < 0.5)
      for (let k = 0; k <= 40 && !firm(tx, tz); k++) {
        tx = lerp(m.tower[0], qx, k / 40);
        tz = lerp(m.tower[1], qz, k / 40);
      }
    t.position.set(wx(tx), yQ, wz(tz));
    t.add(mesh(gCyl(3, 3.6, 14, 12), mat("#9d9488"), 0, 7, 0));
    for (const y of [4.5, 9.5]) t.add(mesh(gCyl(3.25, 3.3, 0.6, 12), mat("#7d7468"), 0, y, 0));
    t.add(mesh(gCyl(3.9, 3.9, 0.8, 12), mat("#7d7468"), 0, 14.4, 0));
    const lamp = mesh(gCyl(2.1, 2.1, 3, 10), mat("#ffe7a8", { emissive: "#ffb43c" }), 0, 16.3, 0);
    t.add(lamp);
    t.add(mesh(gCone(3.2, 3.6, 12), mat("#5a4c63"), 0, 19.6, 0));
    const lg = new T.Sprite(glowMat());
    lg.scale.set(22, 22, 1);
    lg.position.y = 16.3;
    t.add(lg);
    LANT.push(lg);
    E.world.add(t);
  }
  /* galleon along the quay, rowboats */
  if (m.ship) {
    const { x: sx, z: sz, angle } = berth(m),
      gl = galleon();
    gl.position.set(wx(sx), 0, wz(sz));
    gl.rotation.y = angle;
    gl.scale.setScalar(0.82);
    E.world.add(gl);
    BOATS.push(gl);
    let nb = 0;
    for (let a = 0; a < 6.3 && nb < 3; a += 0.9) {
      const x = sx + Math.cos(a) * 24,
        z = sz + Math.sin(a) * 24;
      if (hAt(x, z) < -2.5) {
        const rb = rowboat();
        rb.position.set(wx(x), 0, wz(z));
        rb.rotation.y = a * 2;
        E.world.add(rb);
        BOATS.push(rb);
        nb++;
      }
    }
  }
  /* stairs up from the quay (blueprint: from A at the bottom to B at the top) */
  for (const [ax, az, bx, bz, sw] of m.stairs2 || []) {
    const n = 12,
      L = Math.hypot(bx - ax, bz - az),
      ang = Math.atan2(-(bz - az), bx - ax);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n,
        X = wx(lerp(ax, bx, f)),
        Z = wz(lerp(az, bz, f)),
        st = box(L / n + 0.05, 0.45, sw, k % 2 ? "#a59a8c" : "#9c9184", X, hW(X, Z) + 0.05, Z);
      st.rotation.y = ang;
      E.world.add(st);
    }
    for (const sg of [-1, 1]) {
      const ox = Math.sin(ang) * (sw / 2 + 0.3) * sg,
        oz = Math.cos(ang) * (sw / 2 + 0.3) * sg;
      for (let k = 0; k <= 4; k++) {
        const f = k / 4,
          X = wx(lerp(ax, bx, f)) + ox,
          Z = wz(lerp(az, bz, f)) + oz;
        E.world.add(box(0.7, 1.3, 0.7, "#8f8275", X, hW(X, Z) + 0.6, Z));
      }
    }
    const kk = kiosk(),
      X = wx(bx + ((bx - ax) / L) * 5 + 4),
      Z = wz(bz + ((bz - az) / L) * 5);
    kk.position.set(X, hW(X, Z), Z);
    kk.rotation.y = ang;
    E.world.add(kk);
  }
  /* stairs up from the quay, a notice kiosk at the top */
  for (const [x, z, w, h] of m.stairs || []) {
    for (let k = 0; k < 7; k++) {
      const f = k / 7,
        X = wx(x + w * f),
        Z = wz(z + h * f);
      E.world.add(box(5, 0.5, 1.6, "#9c9184", X, hW(X, Z) + 0.1, Z).rotateY(-Math.PI / 4));
    }
    const kk = kiosk();
    const X = wx(x + w + 4),
      Z = wz(z + h + 4);
    kk.position.set(X, hW(X, Z), Z);
    kk.rotation.y = Math.PI / 4;
    E.world.add(kk);
  }
  /* 1-3 rabbits hop around the open ground */
  {
    const F = (m.field || [])[0],
      homes = [];
    if (F) {
      const [x, z, w, h] = F;
      homes.push([wx(x + w * 0.5), wz(z + h * 0.5)], [wx(x + w * 0.3), wz(z + h * 0.75)]);
    }
    const c = islandFocus();
    homes.push([c.x + 6, c.z - 4]);
    const nR = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < nR; k++) {
      const [hx, hz] = homes[k % homes.length];
      let X = hx,
        Z = hz;
      for (let tr = 0; tr < 30 && hW(X, Z) < 0.3; tr++) {
        X = hx + rnd(-12, 12);
        Z = hz + rnd(-12, 12);
      }
      if (hW(X, Z) < 0.3) continue;
      const r = rabbit();
      r.position.set(X, hW(X, Z), Z);
      r.userData = { home: [X, Z], tx: X, tz: Z, wait: rnd(0, 2), ph: 0 };
      E.world.add(r);
      RABBITS.push(r);
    }
  }
  /* training ground on the sandy field */
  for (const [x, z, w, h] of m.field || []) {
    for (let k = 0; k < 5; k++) {
      const X = wx(x + w * (0.2 + 0.15 * k)),
        Z = wz(z + h * 0.8 - k * 1.5),
        d = dummy();
      d.position.set(X, hW(X, Z), Z);
      d.rotation.y = rnd(-0.4, 0.4);
      E.world.add(d);
    }
    const X = wx(x + w * 0.15),
      Z = wz(z + h * 0.3),
      lp = new T.Group();
    lp.position.set(X, hW(X, Z), Z);
    lp.add(box(0.35, 3.4, 0.35, "#4a3a2a", 0, 1.7, 0));
    lp.add(ball(0.6, mat("#b8ff9a", { emissive: "#3cff6a" }), 0, 3.7, 0, 1));
    const bd = new T.Group(),
      BX = wx(x + w * 0.5),
      BZ = wz(z + h * 0.15);
    bd.position.set(BX, hW(BX, BZ), BZ);
    bd.rotation.y = Math.PI / 4;
    for (const sx of [-2, 2]) bd.add(box(0.4, 4.6, 0.4, "#6b4628", sx, 2.3, 0));
    bd.add(box(4.8, 3, 0.3, "#8a6440", 0, 3, 0));
    const rf = prism(5.6, 1.2, 1.4, "#b4533c");
    rf.position.y = 4.6;
    bd.add(rf);
    for (const [px, py, c] of [
      [-1.3, 3.5, "#efe6d2"],
      [0.2, 3.3, "#f3e3b0"],
      [1.4, 3.6, "#efe6d2"],
      [-0.6, 2.3, "#e8d9c0"],
      [1, 2.3, "#f3e3b0"]
    ])
      bd.add(box(0.9, 1, 0.06, c, px, py, 0.2));
    const bh = new T.Mesh(gBox(7, 7, 5), HIT);
    bh.visible = false;
    bh.position.y = 3;
    bh.userData = { poi: "BOARD" };
    bd.add(bh);
    POIPICK.push(bh);

    /* training ground: target, weapon rack, campfire with benches, banners */
    const at = (fx, fz) => {
      const X = wx(x + w * fx),
        Z = wz(z + h * fz);
      return [X, hW(X, Z), Z];
    };
    {
      const [X, Y, Z] = at(0.85, 0.25),
        tg = new T.Group();
      tg.position.set(X, Y, Z);
      tg.rotation.y = -Math.PI / 4;
      for (const sx of [-0.9, 0.9]) tg.add(box(0.25, 3.2, 0.25, "#6b4628", sx, 1.6, -0.3));
      [
        ["#f1e6c8", 1.6],
        ["#c0392b", 1.2],
        ["#f1e6c8", 0.8],
        ["#e8b53a", 0.4]
      ].forEach(([c, r], k) => {
        const d = mesh(gCyl(r, r, 0.2, 18), mat(c), 0, 2.6, k * 0.04);
        d.rotation.x = Math.PI / 2;
        tg.add(d);
      });
      E.world.add(tg);
    }
    {
      const [X, Y, Z] = at(0.08, 0.7),
        rk = new T.Group();
      rk.position.set(X, Y, Z);
      rk.rotation.y = Math.PI / 4;
      rk.add(box(3.4, 0.25, 0.3, "#6b4628", 0, 2.2, 0));
      rk.add(box(3.4, 0.25, 0.3, "#6b4628", 0, 0.9, 0));
      for (const sx of [-1.6, 1.6]) rk.add(box(0.3, 2.6, 0.3, "#5a3a22", sx, 1.3, 0));
      for (const [sx, c] of [
        [-1, "#b9c2cc"],
        [-0.3, "#8a5a34"],
        [0.4, "#b9c2cc"],
        [1.1, "#8a5a34"]
      ])
        rk.add(box(0.16, 2.6, 0.16, c, sx, 1.5, 0.25));
      E.world.add(rk);
    }
    {
      const [X, Y, Z] = at(0.62, 0.55),
        cf = new T.Group();
      cf.position.set(X, Y, Z);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * 6.28;
        cf.add(ball(0.32, mat("#8d8478"), Math.cos(a) * 0.95, 0.2, Math.sin(a) * 0.95));
      }
      for (let k = 0; k < 3; k++) {
        const lg = mesh(gCyl(0.16, 0.16, 1.6, 5), mat("#5a3a22"), 0, 0.35, 0);
        lg.rotation.set(Math.PI / 2, k * 1.05, 0);
        cf.add(lg);
      }
      cf.add(mesh(gCone(0.55, 1.2, 6), mat("#ffb347", { emissive: "#ff7a1a" }), 0, 0.9, 0));
      const fg = new T.Sprite(glowMat());
      fg.material.color.set("#ff9a3d");
      fg.scale.set(6, 6, 1);
      fg.position.y = 1.2;
      cf.add(fg);
      LANT.push(fg);
      for (const a of [0, 2.1, 4.2]) {
        const bn = box(2.6, 0.35, 0.7, "#7a5534", Math.cos(a) * 2.6, 0.45, Math.sin(a) * 2.6);
        bn.rotation.y = -a + Math.PI / 2;
        cf.add(bn);
      }
      E.world.add(cf);
    }
    for (const [fx, fz, c] of [
      [0.02, 0.05, "#2f8f6a"],
      [0.98, 0.05, "#c9a227"]
    ]) {
      const [X, Y, Z] = at(fx, fz);
      const fl = new T.Group();
      fl.position.set(X, Y, Z);
      fl.add(box(0.22, 7, 0.22, "#5a3a22", 0, 3.5, 0));
      const cl = box(0.08, 2.8, 1.8, c, 0, 5.4, 0.95);
      fl.add(cl);
      FLAGS.push(cl);
      E.world.add(fl);
    }
    bd.userData.poi = "BOARD";
    E.world.add(bd);
    const gg = new T.Sprite(glowMat());
    gg.material.color.set("#6dff8a");
    gg.scale.set(8, 8, 1);
    gg.position.y = 3.7;
    lp.add(gg);
    LANT.push(gg);
    E.world.add(lp);
  }
}

function addSky() {
  const clouds = new T.Group();
  clouds.name = "clouds";
  for (let i = 0; i < 7; i++) {
    const c = new T.Group(),
      n = 3 + ((Math.random() * 3) | 0),
      cm = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // the sky has painted ones, these cast the shadows
    for (let k = 0; k < n; k++) {
      const s = rnd(4.5, 8);
      const b = ball(s, cm, k * s * 0.9 - n * 3, rnd(-1, 2), rnd(-4, 4), 1);
      b.scale.y = 0.6;
      c.add(b);
    }
    c.position.set(rnd(-420, 420), rnd(145, 170), rnd(-260, 260));
    c.userData.v = rnd(2.5, 5);
    clouds.add(c);
    c.traverse((o) => {
      if (o.isMesh) CLOUDS.push(o);
    });
  }
  E.world.add(clouds);
  const birds = new T.Group();
  birds.name = "birds";
  for (let i = 0; i < 7; i++) {
    const b = new T.Group(),
      wm = mat("#f5f5f5");
    b.add(box(0.6, 0.5, 2, wm, 0, 0, 0));
    const l = box(3, 0.12, 1, wm, -1.6, 0, 0),
      r = box(3, 0.12, 1, wm, 1.6, 0, 0);
    l.geometry = r.geometry = gBox(3, 0.12, 1);
    const lp = new T.Group(),
      rp = new T.Group();
    l.position.x = -1.5;
    r.position.x = 1.5;
    lp.add(l);
    rp.add(r);
    b.add(lp, rp);
    b.userData = { lp, rp, r: rnd(60, 170), h: rnd(32, 58), sp: rnd(0.08, 0.16) * (Math.random() < 0.5 ? -1 : 1), a: rnd(0, 6.3), ph: rnd(0, 6) };
    b.traverse((o) => (o.castShadow = false));
    birds.add(b);
  }
  E.world.add(birds);
  if (!E.stars) {
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const a = rnd(0, 6.283),
        e = rnd(-0.1, 1.45),
        r = 1900;
      sp[i * 3] = Math.cos(a) * Math.cos(e) * r;
      sp[i * 3 + 1] = Math.sin(e) * r;
      sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const sg = new T.BufferGeometry();
    sg.setAttribute("position", new T.BufferAttribute(sp, 3));
    E.stars = new T.Points(
      sg,
      new T.PointsMaterial({ color: "#ffffff", size: 2.2, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false, opacity: 0 })
    );
    E.scene.add(E.stars);
  }
}

export function freeSpot(from, need = 7) {
  const m = mapOf();
  const okAt = (X, Z) => {
    const x = mx(X),
      z = mz(Z);
    if (E.taken.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + need + 2)) return false;
    if (m.poi.some((p) => Math.hypot(x - p.x, z - p.z) < 13 + need)) return false;
    const h0 = hW(X, Z);
    if (h0 < 0.8) return false;
    for (let q = 0; q < 8; q++) {
      const b = (q / 8) * 6.283,
        h = hW(X + Math.cos(b) * need, Z + Math.sin(b) * need);
      if (h < 0.6 || Math.abs(h - h0) > 1.6) return false;
    }
    return true;
  };
  for (let r = 8; r < 160; r += 3)
    for (let a = 0; a < 6.283; a += 6 / r) {
      const X = from.x + Math.cos(a) * r,
        Z = from.z + Math.sin(a) * r;
      if (okAt(X, Z)) return new T.Vector3(X, hW(X, Z), Z);
    }
  return null;
}

export function clearTrees(p, r) {
  const M = new T.Matrix4(),
    V = new T.Vector3(),
    Z = new T.Matrix4().makeScale(0, 0, 0);
  for (const im of [E.crowns, E.trunks]) {
    if (!im) continue;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, M);
      V.setFromMatrixPosition(M);
      if (Math.hypot(V.x - p.x, V.z - p.z) < r) im.setMatrixAt(i, Z);
    }
    im.instanceMatrix.needsUpdate = true;
  }
}
