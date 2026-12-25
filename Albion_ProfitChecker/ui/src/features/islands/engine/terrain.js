// The painted ground of an island, made from the picture of ground types in its map file.
import { loadImg, parse } from "./base.js";

/** Per biome: grass, forest floor, sand, path, plaza, rock, treetops. */
const COLORS = {
  FOREST: ["#6f8a33", "#566f2a", "#d1b285", "#c2a47c", "#b9a182", "#8d7a62", "#7f9c3e"],
  STEPPE: ["#a39a55", "#87823f", "#e2c995", "#d4b885", "#c9b08a", "#9a8566", "#b0a660"],
  HIGHLAND: ["#7c9150", "#5f7a40", "#d3bf92", "#c8b088", "#bfa98a", "#8e7c66", "#8aa05a"],
  SWAMP: ["#5f7d50", "#475f3c", "#c6b685", "#b9a67c", "#b0a084", "#7f705c", "#6b8a58"],
  MOUNTAIN: ["#a9b6b9", "#7f938c", "#ddd8c8", "#d0c8b4", "#c4bcaa", "#958d7e", "#8fa49a"],
  CAERLEON: ["#8b7559", "#6d5a44", "#c8ad85", "#bca37f", "#b9a182", "#8d7a62", "#9a8466"],
  MISTS: ["#5f8b88", "#4a706d", "#c3bfae", "#b8b2a0", "#b4ac98", "#857d6c", "#6d9a96"]
};
export const groundColors = (biome) => COLORS[biome] ?? COLORS.FOREST;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const SEA = rgb("#3291b4");
const SHALLOW = rgb("#62b9d0");
const SPREAD = 6;

/** One pass of a box blur along the rows; the result is turned, so two passes blur both ways. */
export function blurRows(from, w, h) {
  const to = new Float32Array(from.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    let n = 0;
    for (let x = -SPREAD; x < w; x++) {
      if (x + SPREAD < w) {
        sum += from[y * w + x + SPREAD];
        n++;
      }
      if (x > SPREAD) {
        sum -= from[y * w + x - SPREAD - 1];
        n--;
      }
      if (x >= 0) to[x * h + y] = sum / n;
    }
  }
  return to;
}

function canvasOf(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Ground types as in the map's picture. */
export const GRASS = 2;
export const FOREST = 3;

/** The ground type of every map unit, row by row. */
export async function groundTypes(m) {
  const [w, h] = m.raster.grid;
  const g = canvasOf(w, h).getContext("2d", { willReadFrequently: true });
  g.drawImage(await loadImg(m.raster.cls), 0, 0);
  const px = g.getImageData(0, 0, w, h).data;
  return Uint8Array.from({ length: w * h }, (_, i) => Math.round(px[i * 4] / 16));
}

const spot = (x, y) => (((Math.imul(x, 374761393) + Math.imul(y, 668265263)) ^ (x * y + 1274126177)) >>> 0) / 4294967296;
/** Soft patches, 0 to 1, about `size` units wide. */
function patches(x, y, size) {
  const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
  const [fx, fy] = [x / size - i, y / size - j].map((f) => f * f * (3 - 2 * f));
  const row = (k) => spot(i, k) + (spot(i + 1, k) - spot(i, k)) * fx;
  return row(j) + (row(j + 1) - row(j)) * fy;
}

/** Paints the ground of a map from its ground types, `scale` pixels per map unit. */
export function paintTerrain(m, types, scale) {
  const [w, h] = m.raster.grid;
  const small = canvasOf(w, h);
  const g = small.getContext("2d");
  const image = g.createImageData(w, h);
  const px = image.data;
  let near = Float32Array.from(types, (t) => (t ? 1 : 0));
  for (let pass = 0; pass < 2; pass++) near = blurRows(blurRows(near, w, h), h, w);
  const [grass, forest, sand, path, plaza, rock] = groundColors(m.biome);
  const ground = [null, sand, grass, forest, path, sand, "#a3978a", rock, plaza, "#9a8c80", "#86594a", "#8a6a45"].map((c) => c && rgb(c));
  for (let i = 0; i < w * h; i++) {
    const land = ground[types[i]];
    const noise = (((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5;
    const shore = Math.min(1, near[i] * 2.2);
    const green = types[i] === GRASS || types[i] === FOREST;
    // meadows are never one green: sunny and lush patches, drier towards the shore
    const [x, y] = [i % w, (i / w) | 0];
    const lush = green ? patches(x, y, 26) * 0.6 + patches(x, y, 9) * 0.4 - 0.5 : 0;
    const dry = green ? Math.max(0, 1 - near[i]) * 0.55 : 0;
    const tint = [1 - lush * 0.42 + dry * 0.5, 1 - lush * 0.12 + dry * 0.22, 1 - lush * 0.3];
    for (let j = 0; j < 3; j++) px[i * 4 + j] = (land ? land[j] * tint[j] : SEA[j] + (SHALLOW[j] - SEA[j]) * shore) * (1 + (land ? 0.07 : 0.02) * noise);
    px[i * 4 + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  if (scale === 1) return small;
  const big = canvasOf(w * scale, h * scale);
  const b = big.getContext("2d");
  b.imageSmoothingQuality = "high";
  b.drawImage(small, 0, 0, big.width, big.height);
  // the ground is darker under trees
  for (const [x, z, r] of parse(m.tree)) {
    const [X, Y, R] = [(x - m.box[0]) * scale, (m.box[3] - z) * scale, Math.min(4.4, r) * 1.9 * scale];
    const shade = b.createRadialGradient(X, Y, 0, X, Y, R);
    shade.addColorStop(0, "rgba(16,30,14,.5)");
    shade.addColorStop(1, "rgba(16,30,14,0)");
    b.fillStyle = shade;
    b.fillRect(X - R, Y - R, 2 * R, 2 * R);
  }
  // a little grain, so that large plain areas do not look flat
  b.globalAlpha = 0.06;
  for (let i = 0; i < 9000; i++) {
    b.fillStyle = i % 2 ? "#000" : "#fff";
    b.fillRect(Math.random() * big.width, Math.random() * big.height, 2, 2);
  }
  return big;
}
