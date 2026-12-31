// The map of the guild islands for the Islands tool, made from the game's own level files (ao-data/ao-bin-dumps):
//   node scripts/guild-map.mjs      writes src/features/islands/maps/guild.json and guild-index.json
// The six cities have the same island in other colours, so there is one map; only the trees of each are its own.
// Only needed again when the game changes its guild islands. Needs sharp (it is here for the item pictures).
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const FROM = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/templates";
const LEVELS = ["a", "b", "c", "d", "e", "f"];
const LANDS = { FOREST: ["FR", "GREEN"], STEPPE: ["ST", "GREEN"], HIGHLAND: ["HL", "GREEN"], SWAMP: ["SW", "GREEN"], MOUNTAIN: ["MN", "GREEN"], CAERLEON: ["HL", "DEAD"] };
/** The part of the level that is drawn: x0, z0, x1, z1. */
const BOX = [20, -345, 370, 5];
/** Heights in the level and on our map: the cliffs are 36 high in the game, ours a third of it, so that the island stays the subject. */
const LOW = -6;
const RANGE = 22;
const UP = [[-28, -4.6], [4, 4.6], [6, 5.2], [8, 9], [10, 10.6], [12, 12.6]];
/** Ground types as in the pictures of the other maps (engine/terrain.js). */
const G = { grass: 2, forest: 3, path: 4, stone: 6, plot: 10, rock: 7, plaza: 8 };

async function tilesOf(land, level) {
  const [short, folder] = LANDS[land];
  const res = await fetch(`${FROM}/${folder}/ISLAND-GUILD-${land}-0001${level}_ISL_${short}_T1_NON.template.xml`);
  if (!res.ok) throw new Error(`${land} ${level}: ${res.status}`);
  return [...(await res.text()).matchAll(/<tile name="([^"]+)" pos="([^"]+)"([^>]*)>/g)].map(([, name, pos, rest]) => {
    const [x, y, z] = pos.split(" ").map(Number);
    return { name: name.replace(/^[A-Z]+_(GREEN|DEAD)_/, ""), x, y, z, turn: +(/ roty="(\d+)/.exec(rest)?.[1] ?? 0) };
  });
}

// ---- where one can build

const key = (x, z) => `${x},${z}`;
/** The spots in the order the levels bring them: { farm, small, opens }. */
function plotsOf(levels) {
  const farm = [];
  const small = [];
  const known = new Set();
  const opens = { farm: [], small: [] };
  for (const tiles of levels) {
    const here = tiles.filter((t) => /^CONSTRUCTION/.test(t.name) && t.y < 12);
    const left = new Set(here.filter((t) => !/10END/.test(t.name)).map((t) => key(t.x, t.z)).filter((k) => !known.has(k)));
    for (const t of here.filter((x) => /10END/.test(x.name))) if (!known.has(key(t.x, t.z))) small.push([t.x, t.z]), known.add(key(t.x, t.z));
    while (left.size) {
      // a spot is two tiles wide and deep: from the top left one on
      const [x, z] = [...left].map((k) => k.split(",").map(Number)).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      for (const [a, b] of [[0, 0], [10, 0], [0, -10], [10, -10]]) {
        if (!left.delete(key(x + a, z + b))) throw new Error(`no whole spot at ${x} ${z}`);
        known.add(key(x + a, z + b));
      }
      farm.push([x + 5, z - 5]);
    }
    opens.farm.push(farm.length);
    opens.small.push(small.length);
  }
  return { farm, small, opens };
}

// ---- the ground

/** How much ground a tile covers, [width, depth] before it is turned; null for what is no ground. */
function sizeOf(name) {
  if (/WATER|Fishing|VEG_|_TREE|BUSH|FX_|LIGHT|NOCOL_NORAMP|DEBRIS|PLUG|EXTENSION|RAILING|PATCH_|BANNER|DECO|SPIKES|PILLAR|BEACH|BG$|OBJ_NOMAP|DOCKS_LOWER|DOCKS_RAIL/.test(name)) return null;
  if (/20x20|_LARGE$|_LARGE_NOCOL$/.test(name)) return [20, 20];
  if (/STRAIGHT_20M/.test(name)) return [10, 20];
  if (/30x30/.test(name)) return [30, 30];
  if (/10x5/.test(name)) return [10, 5];
  if (/^(GROUND|CONSTRUCTION|PLATEAU_WALL|PLATEAU_4M|ROAD_STREET|BUILD_GROUND|DOCKS_UPPER|ISLAND_GUILD_WALL)|STAIRS/.test(name)) return [10, 10];
  return null;
}
const level = (y) => {
  const i = Math.max(1, UP.findIndex(([at]) => at >= y));
  const [[a, A], [b, B]] = [UP[i - 1], UP[i]];
  return A + ((Math.min(y, 12) - a) / (b - a)) * (B - A);
};
const W = BOX[2] - BOX[0];
const H = BOX[3] - BOX[1];
const at = (x, z) => Math.round(BOX[3] - z) * W + Math.round(x - BOX[0]);

function groundOf(tiles, plots) {
  const h = new Float32Array(W * H).fill(level(-28));
  const type = new Uint8Array(W * H);
  const fill = (x0, z0, w, d, put) => {
    for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (x >= BOX[0] && x < BOX[2] && z > BOX[1] && z <= BOX[3]) put(at(x, z), x, z);
  };
  const top = tiles.filter((t) => t.y >= 4 && t.y <= 12 && sizeOf(t.name));
  for (const t of top.sort((a, b) => a.y - b.y)) {
    let [w, d] = sizeOf(t.name);
    if (t.turn % 180) [w, d] = [d, w];
    const diagonal = /DIAGONAL|CORNER_A(_LARGE)?(_NOCOL)?$|CORNER_BALCONY/.test(t.name) && /PLATEAU_WALL/.test(t.name) && !/INNER/.test(t.name);
    fill(t.x - w / 2, t.z - d / 2, w, d, (i, x, z) => {
      const [u, v] = [((x + 0.5 - t.x) / w) * 2, ((z + 0.5 - t.z) / d) * 2];
      if (diagonal && OUT.has(t) && u * OUT.get(t)[0] + v * OUT.get(t)[1] > 0.25) return;
      h[i] = level(t.y);
      type[i] = /ROAD_STREET|STAIRS|4M_RAMP/.test(t.name) ? G.path : /DOCKS|GUILD_WALL/.test(t.name) ? G.stone : t.y < 7 ? G.plaza : t.y === 10 ? 1 : G.grass;
    });
  }
  // small gaps between the tiles close
  for (let pass = 0; pass < 14; pass++) {
    const was = h.slice();
    const kind = type.slice();
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (kind[i]) continue;
        const near = [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1].filter((k) => kind[k]);
        if (near.length < 5) continue;
        const low = near.map((k) => was[k]).filter((v) => v < 10);
        h[i] = low.length ? Math.max(...low) : was[near[0]];
        type[i] = G.grass;
      }
  }
  // the ways up to the court of the hall
  for (const [x, z, w, d] of [[215, -103, 20, 13], [196, -147, 9, 24], [245, -147, 9, 24]]) fill(x, z, w, d, (i) => ((h[i] = Math.max(h[i], 10.8)), (type[i] = G.path)));
  coast(h, type, plots);
  for (const [x, z] of plots.farm) fill(x - 9, z - 9, 18, 18, (i) => (type[i] = G.plot));
  for (const [x, z] of plots.small) fill(x - 4, z - 4, 8, 8, (i) => (type[i] = G.plot));
  return { h, type };
}
/** Smooth noise, -1 to 1. */
function wave(x, y, size, seed) {
  const dot = (i, j) => {
    const n = Math.sin(i * 127.1 + j * 311.7 + seed) * 43758.5453;
    return (n - Math.floor(n)) * 2 - 1;
  };
  const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
  const [u, v] = [x / size - i, y / size - j].map((t) => t * t * (3 - 2 * t));
  return (dot(i, j) * (1 - u) + dot(i + 1, j) * u) * (1 - v) + (dot(i, j + 1) * (1 - u) + dot(i + 1, j + 1) * u) * v;
}
function blur(from, r) {
  const pass = (a, across) => {
    const out = new Float32Array(a.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let [sum, n] = [0, 0];
        for (let k = -r; k <= r; k++) {
          const [X, Y] = across ? [x + k, y] : [x, y + k];
          if (X >= 0 && Y >= 0 && X < W && Y < H) (sum += a[Y * W + X]), n++;
        }
        out[y * W + x] = sum / n;
      }
    return out;
  };
  return pass(pass(from, true), false);
}
/** The level is built from square tiles: its coast gets round, bits that hang in the air go, rocks and sand lie at the foot of the cliffs. */
function coast(h, type, plots) {
  const seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (!type[s] || seen[s]) continue;
    const part = [s];
    seen[s] = 1;
    for (let q = 0; q < part.length; q++) for (const k of [part[q] - 1, part[q] + 1, part[q] - W, part[q] + W]) if (type[k] && !seen[k]) (seen[k] = 1), part.push(k);
    if (part.length < 1500) for (const i of part) (type[i] = 0), (h[i] = LOWEST);
  }
  // the arm of the sea the hanging bridge crosses: the tiles of its cliffs nearly close it
  const arm = (x, y) => {
    const [X, Z] = [BOX[0] + x, BOX[3] - y];
    return X > 243 && X < 330 && Math.abs(Z + 213 + (X - 260) * 0.06 + wave(x, y, 9, 3) * 1.6) < 7.5 + Math.max(0, X - 275) * 0.25;
  };
  for (let i = 0; i < W * H; i++) if (arm(i % W, (i / W) | 0)) (type[i] = 0), (h[i] = LOWEST);
  // a spot never hangs over the water
  const firm = new Uint8Array(W * H);
  for (const [list, r] of [[plots.farm, 13], [plots.small, 8]])
    for (const [X, Z] of list) for (let z = Z - r; z <= Z + r; z++) for (let x = X - r; x <= X + r; x++) firm[at(x, z)] = 1;
  const keep = (t) => t === G.path || t === G.plaza || t === G.stone || t === 1;
  const near = blur(blur(Float32Array.from(type, (t) => (t ? 1 : 0)), 5), 5);
  const wide = blur(Float32Array.from(type, (t) => (t ? 1 : 0)), 11);
  const top = blur(Float32Array.from(h, (v, i) => (type[i] ? v : 0)), 4);
  const part = blur(Float32Array.from(type, (t) => (t ? 1 : 0)), 4);
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [i % W, (i / W) | 0];
    if (arm(x, y)) continue;
    const rough = wave(x, y, 13, 1) * 0.12 + wave(x, y, 5, 7) * 0.05;
    if (firm[i]) {
      if (!type[i]) (type[i] = G.grass), (h[i] = 9);
      continue;
    }
    if (type[i] && !keep(type[i]) && near[i] + rough < 0.42) (type[i] = 0), (h[i] = LOWEST);
    else if (!type[i] && near[i] + rough > 0.52 && part[i] > 0.02) (type[i] = G.grass), (h[i] = Math.min(13, Math.max(9, top[i] / part[i])));
    if (!type[i] && wide[i] > 0.1 && wide[i] + rough * 1.6 > 0.24) (type[i] = rough > 0.02 ? G.rock : 1), (h[i] = 0.5 + rough * 6);
  }
  const soft = blur(h, 1);
  for (let i = 0; i < W * H; i++) h[i] = soft[i];
}
const LOWEST = -4.6;
const OUT = new Map();
/** Which way the corners of the cliffs look: away from the ground next to them. */
function findOut(tiles) {
  const land = new Set();
  const solid = tiles.filter((t) => t.y >= 7 && t.y <= 12 && sizeOf(t.name));
  for (const t of solid) {
    const [w, d] = sizeOf(t.name);
    if (/DIAGONAL|CORNER/.test(t.name)) continue;
    for (let x = t.x - w / 2 + 5; x < t.x + w / 2; x += 10) for (let z = t.z - d / 2 + 5; z < t.z + d / 2; z += 10) land.add(key(Math.round(x / 5), Math.round(z / 5)));
  }
  const some = (x, z) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => land.has(key(Math.round(x / 5) + a, Math.round(z / 5) + b))));
  for (const t of solid.filter((x) => /DIAGONAL|CORNER/.test(x.name))) {
    const r = sizeOf(t.name)[0] / 2 + 5;
    let [ox, oz] = [0, 0];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!some(t.x + a * r, t.z + b * r)) (ox += a), (oz += b);
    OUT.set(t, [ox, oz]);
  }
}

const picture = async (px) => `data:image/png;base64,${(await sharp(Buffer.from(px), { raw: { width: W, height: H, channels: 1 } }).png({ compressionLevel: 9, palette: true }).toBuffer()).toString("base64")}`;

// ---- plants and what stands around

const round = (n) => Math.round(n * 2) / 2;
const join = (list) => [...new Set(list.map((t) => t.join()))].join(";");
function plantsOf(tiles, onLand) {
  const top = tiles.filter((t) => t.y >= 7 && onLand(t.x, t.z));
  const tree = top.filter((t) => /T1_TREE|FILL_TREE_(GIANT|MAMMOTH_[A-Z])/.test(t.name)).map((t) => [round(t.x), round(t.z), /GIANT|MAMMOTH/.test(t.name) ? 6.4 : 5.2]);
  // the wood of the game's map stands at the foot of the cliffs; a few of its bushes grow big here
  const blend = top.filter((t) => /VEG_BLEND_(B|A)$/.test(t.name)).map((t) => [round(t.x), round(t.z), 4.6]);
  const bush = top.filter((t) => /BUSH|VEG_BLEND_SMALL/.test(t.name)).map((t) => [round(t.x), round(t.z), 1.8]);
  const rock = top.filter((t) => /T1_ROCK|ROCK_SPIKES/.test(t.name)).map((t) => [round(t.x), round(t.z), 3]);
  return { tree: join([...tree, ...blend]), bush: join(bush), rock: join(rock) };
}

const levels = await Promise.all(LEVELS.map((l) => tilesOf("FOREST", l)));
const plots = plotsOf(levels);
const full = levels.at(-1);
findOut(full);
const { h, type } = groundOf(full, plots);
const bytes = Uint8Array.from(h, (v) => Math.round(((v - LOW) / RANGE) * 255));
const onLand = (x, z) => type[at(x, z)] > 0;
const land = [];
for (let z = BOX[1]; z < BOX[3]; z += 10) for (let x = BOX[0]; x < BOX[2]; x += 10) if (onLand(x + 5, z + 5)) land.push(`${x},${z},10,10`);
const plants = Object.fromEntries(await Promise.all(Object.keys(LANDS).map(async (l) => [l, plantsOf(await tilesOf(l, "f"), onLand)])));

const map = {
  rot: 45,
  // the harbour with its lighthouse and the big ship, the hanging bridge to the southern part
  dock: "256,-222,8,18",
  tower: [201, -224],
  ship: [226, -238],
  shipDir: [246, -238],
  quay: [[193, -206], [193, -221], [198, -229], [240, -229], [246, -222], [246, -206]],
  raster: { low: LOW, range: RANGE, height: await picture(bytes), cls: await picture(type.map((t) => t * 16)), grid: [W, H] }, land: land.join(";"), plants, box: BOX };
const index = {
  opens: plots.opens,
  plots: { farm: plots.farm, small: plots.small },
  // the walled court of the hall, the training ground and what else has its place in the game
  hall: { x: 225, z: -135, w: 40 },
  arena: { x: 120, z: -145, w: 48, d: 58 },
  emblems: [[225, -205], [225, -85]],
  // the middle of what the camera shows at first, and how much farther away than on a player's island
  focus: [226, -180],
  far: 1.06,
  poi: [
    { n: "FASTTRAVEL_POINT_ISLAND", x: 218, z: -208 },
    { n: "GUILD_HALL", x: 225, z: -135 },
    { n: "BANK_ISLAND", x: 240, z: -194 },
    { n: "GUILD_MARKET", x: 211, z: -192 },
    { n: "GUILD_ARENA", x: 120, z: -145 },
    { n: "GUILD_HARBOUR", x: 217, z: -221 }
  ],
  quayY: 5.4
};
const here = new URL("../src/features/islands/maps/", import.meta.url);
writeFileSync(new URL("guild.json", here), JSON.stringify(map));
writeFileSync(new URL("guild-index.json", here), JSON.stringify(index));
console.log(`spots by level: ${plots.opens.farm.join(", ")} and ${plots.opens.small.join(", ")} small; ${land.length} pieces of land, map ${Math.round(JSON.stringify(map).length / 1024)} KB`);
