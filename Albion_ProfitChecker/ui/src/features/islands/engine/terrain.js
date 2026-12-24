// The painted ground of an island, made from the picture of ground types in its map file.
import { loadImg } from "./base.js";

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
function blurRows(from, w, h) {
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

/** Paints the ground of a map, `scale` pixels per map unit. */
export async function paintTerrain(m, scale) {
  const [w, h] = m.raster.grid;
  const types = await loadImg(m.raster.cls);
  const small = canvasOf(w, h);
  const g = small.getContext("2d", { willReadFrequently: true });
  g.drawImage(types, 0, 0);
  const image = g.getImageData(0, 0, w, h);
  const px = image.data;
  let near = Float32Array.from({ length: w * h }, (_, i) => (px[i * 4] > 8 ? 1 : 0));
  for (let pass = 0; pass < 2; pass++) near = blurRows(blurRows(near, w, h), h, w);
  const [grass, forest, sand, path, plaza, rock] = groundColors(m.biome);
  const ground = [null, sand, grass, forest, path, sand, "#a3978a", rock, plaza, "#9a8c80", "#86594a", "#8a6a45"].map((c) => c && rgb(c));
  for (let i = 0; i < w * h; i++) {
    const land = ground[Math.round(px[i * 4] / 16)];
    const noise = (((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5;
    const shore = Math.min(1, near[i] * 2.2);
    for (let j = 0; j < 3; j++) px[i * 4 + j] = (land ? land[j] : SEA[j] + (SHALLOW[j] - SEA[j]) * shore) * (1 + (land ? 0.07 : 0.02) * noise);
    px[i * 4 + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  if (scale === 1) return small;
  const big = canvasOf(w * scale, h * scale);
  const b = big.getContext("2d");
  b.imageSmoothingQuality = "high";
  b.drawImage(small, 0, 0, big.width, big.height);
  // a little grain, so that large plain areas do not look flat
  b.globalAlpha = 0.06;
  for (let i = 0; i < 9000; i++) {
    b.fillStyle = i % 2 ? "#000" : "#fff";
    b.fillRect(Math.random() * big.width, Math.random() * big.height, 2, 2);
  }
  return big;
}
