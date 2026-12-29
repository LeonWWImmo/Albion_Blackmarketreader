// The drawing of the landscape look: each deal is a piece of its city's country (trees, crags, snowy peaks,
// mushrooms, mesas, towers), as high as the silver it brings a day, from cheap on the left to dear on the
// right. Everything here is SVG as text, made of numbers and our own colours only.
import { CITIES, short, type City, type Deal } from "../deals";
import { cutOut } from "@shared/looks/kit";

type Palette = { sky: [string, string, string]; sun: string; far: string; mid: string; light: string; dark: string; cap: string; ground: string; ink: string };
const colours = (...[a, b, c, sun, far, mid, light, dark, cap, ground, ink]: string[]): Palette => ({ sky: [a, b, c], sun, far, mid, light, dark, cap, ground, ink });
const PALETTES: Record<City, Palette> = {
  Lymhurst: colours("#8fcfb8", "#cfe8c0", "#f6f1c6", "#fffbe0", "#a3cda6", "#74b189", "#3f9159", "#28704a", "#5fae62", "#12382a", "#0f3526"),
  Martlock: colours("#2b67ab", "#6eabd9", "#dcecea", "#fff6d8", "#93bbd9", "#6a9cc8", "#4279b0", "#2d5a8b", "#86b87a", "#13304f", "#ffffff"),
  "Fort Sterling": colours("#86a9cc", "#c3d6e6", "#eef3f5", "#ffffff", "#bccddd", "#97aec6", "#708ca9", "#4f6b89", "#ffffff", "#20354b", "#182c42"),
  Thetford: colours("#341d58", "#92529f", "#f3a792", "#ffe0b8", "#93609f", "#6c4189", "#b659c4", "#8a389c", "#ecd9c6", "#23123a", "#ffffff"),
  Bridgewatch: colours("#e9804a", "#f8b262", "#fde0a0", "#fff1c4", "#eba663", "#d57c40", "#c05c30", "#933f23", "#e79352", "#451b13", "#3a140c"),
  Caerleon: colours("#100916", "#3b1528", "#a13c3f", "#ffcf9a", "#571f33", "#3a1424", "#6b2a38", "#451924", "#cf3f38", "#16090f", "#ffffff")
};
/** All cities at once stand under Martlock's sky. */
export const paletteOf = (city: City | null) => PALETTES[city ?? "Martlock"];

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Point = [number, number];
const poly = (points: Point[], fill: string, more = "") => `<path d="M${points.map((point) => point.map((value) => value.toFixed(1)).join(" ")).join("L")}Z" fill="${fill}"${more}/>`;

/** One deal in its country: x its middle, b the ground, w and h its size. */
function piece(city: City, x: number, b: number, w: number, h: number, seed: number): string {
  const { light, dark, cap } = PALETTES[city];
  const next = random(seed * 97 + 13);
  const t = b - h;
  if (city === "Lymhurst") {
    let out = `<rect x="${x - w * 0.07}" y="${b - h * 0.2}" width="${w * 0.14}" height="${h * 0.2}" fill="#5b4330"/>`;
    for (let i = 0; i < 4; i += 1) {
      const low = b - h * 0.12 - ((h * 0.88 * i) / 4) * 0.86;
      const high = Math.max(t, low - h * 0.4);
      const k = w * (0.56 - 0.105 * i);
      const span = low - high;
      const half = (side: number) => `M${x} ${high}C${x + side * k * 0.3} ${high + span * 0.55} ${x + side * k * 0.62} ${low - span * 0.16} ${x + side * k} ${low}Q${x + side * k * 0.5} ${low + h * 0.035} ${x} ${low + h * 0.02}Z`;
      out += `<path d="${half(-1)}" fill="${i % 2 ? light : cap}"/><path d="${half(1)}" fill="${dark}"/>`;
    }
    return out;
  }
  if (city === "Martlock") {
    const k = w * 0.5;
    const left: Point[] = [[x - k * 1.05, b], [x - k * 0.92, b - h * 0.32], [x - k * 0.76, b - h * 0.36], [x - k * 0.66, b - h * 0.7], [x - k * 0.52, b - h * 0.73], [x - k * 0.42, t]];
    const right: Point[] = [[x + k * 0.42, t + h * 0.02], [x + k * 0.5, b - h * 0.62], [x + k * 0.72, b - h * 0.58], [x + k * 0.8, b - h * 0.26], [x + k * 0.98, b - h * 0.22], [x + k * 1.1, b]];
    const m = x + k * (0.02 + next() * 0.12);
    return (
      poly([...left, ...right], light) +
      poly([[m, t], [m + k * 0.1, b - h * 0.6], [m - k * 0.06, b - h * 0.34], [m + k * 0.12, b], ...right.slice().reverse()], dark) +
      poly([[x - k * 0.44, t], [x - k * 0.3, t - 9], [x + k * 0.32, t - 8], [x + k * 0.44, t + h * 0.02], [x + k * 0.2, t + 8], [x - k * 0.12, t + 4]], cap) +
      poly([[x - k * 0.92, b - h * 0.32], [x - k * 0.76, b - h * 0.36], [x - k * 0.62, b - h * 0.355], [x - k * 0.7, b - h * 0.31]], cap) +
      poly([[x + k * 0.5, b - h * 0.62], [x + k * 0.72, b - h * 0.58], [x + k * 0.72, b - h * 0.555], [x + k * 0.52, b - h * 0.585]], cap) +
      (seed % 3 === 1
        ? `<path d="M${x - k * 0.72} ${b - h * 0.335}q${-k * 0.04} ${h * 0.1} ${-k * 0.06} ${h * 0.34}h${k * 0.2}q${-k * 0.02} ${-h * 0.2} ${-k * 0.05} ${-h * 0.34}Z" fill="#e4f3f9" opacity=".9"/>`
        : poly([[x - k * 0.42, t + h * 0.2], [x - k * 0.12, t + h * 0.27], [x - k * 0.2, t + h * 0.42], [x - k * 0.5, t + h * 0.36]], "#5b8fc2"))
    );
  }
  if (city === "Fort Sterling") {
    const k = w * 0.62;
    const s = 0.36;
    return (
      poly([[x - k, b], [x - k * 0.45, b - h * 0.52], [x - k * 0.3, b - h * 0.6], [x, t], [x + k * 0.34, b - h * 0.56], [x + k * 0.5, b - h * 0.5], [x + k, b]], light) +
      poly([[x, t], [x + k * 0.34, b - h * 0.56], [x + k * 0.5, b - h * 0.5], [x + k, b], [x + k * 0.2, b], [x + k * 0.02, b - h * 0.3], [x + k * 0.12, b - h * 0.52]], dark) +
      poly([[x, t], [x - k * 0.238, t + h * s * 0.88], [x - k * 0.16, t + h * s * 0.72], [x - k * 0.06, t + h * s * 1.12], [x + k * 0.06, t + h * s * 0.76], [x + k * 0.14, t + h * s], [x + k * 0.28, t + h * s * 0.94]], cap) +
      poly([[x, t], [x + k * 0.05, t + h * s * 0.7], [x + k * 0.14, t + h * s], [x + k * 0.28, t + h * s * 0.94]], "#c9d8e6")
    );
  }
  if (city === "Thetford") {
    const k = w * 0.56;
    const c = Math.min(h * 0.5, k * 0.95);
    const y = t + c;
    const spot = (px: number, py: number, rx: number, ry: number) => `<ellipse cx="${x + k * px}" cy="${t + c * py}" rx="${k * rx}" ry="${c * ry}" fill="#f3cdf2"/>`;
    return `<path d="M${x - w * 0.09} ${y - 6}Q${x - w * 0.05} ${(y + b) / 2} ${x - w * 0.15} ${b}H${x + w * 0.15}Q${x + w * 0.06} ${(y + b) / 2} ${x + w * 0.1} ${y - 6}Z" fill="${cap}"/><path d="M${x + w * 0.01} ${y - 6}Q${x + w * 0.02} ${(y + b) / 2} ${x + w * 0.03} ${b}H${x + w * 0.15}Q${x + w * 0.06} ${(y + b) / 2} ${x + w * 0.1} ${y - 6}Z" fill="#b99bb0"/><path d="M${x - k} ${y}C${x - k * 0.95} ${t + c * 0.1} ${x - k * 0.4} ${t} ${x} ${t}S${x + k * 0.95} ${t + c * 0.1} ${x + k} ${y}Q${x} ${y + c * 0.26} ${x - k} ${y}Z" fill="${light}"/><path d="M${x + k * 0.1} ${t + 1}C${x + k * 0.6} ${t + c * 0.06} ${x + k * 0.97} ${t + c * 0.3} ${x + k} ${y}Q${x + k * 0.6} ${y + c * 0.13} ${x + k * 0.2} ${y + c * 0.12}C${x + k * 0.5} ${t + c * 0.7} ${x + k * 0.4} ${t + c * 0.25} ${x + k * 0.1} ${t + 1}Z" fill="${dark}"/>${spot(-0.45, 0.48, 0.13, 0.1)}${spot(-0.08, 0.72, 0.17, 0.1)}${spot(-0.12, 0.26, 0.1, 0.07)}`;
  }
  if (city === "Bridgewatch") {
    const k = w * 0.5;
    const shape: Point[] = [[x - k * 1.1, b], [x - k * 0.86, b - h * 0.2], [x - k * 0.7, b - h * 0.24], [x - k * 0.62, t + 6], [x - k * 0.5, t], [x + k * 0.54, t], [x + k * 0.64, t + 8], [x + k * 0.72, b - h * 0.24], [x + k * 0.9, b - h * 0.18], [x + k * 1.15, b]];
    const band = (from: number, thick: number) => poly([[x - k * (0.64 + from * 0.08), t + h * from], [x + k * (0.65 + from * 0.08), t + h * from + 3], [x + k * (0.65 + from * 0.08), t + h * (from + thick) + 3], [x - k * (0.64 + from * 0.08), t + h * (from + thick)]], cap, ' opacity=".75"');
    return (
      poly(shape, light) + band(0.14, 0.05) + band(0.36, 0.035) + band(0.6, 0.06) +
      poly([[x + k * 0.16, t], ...shape.slice(5), [x + k * 0.3, b], [x + k * 0.24, b - h * 0.5], [x + k * 0.32, b - h * 0.74]], dark) +
      poly([[x - k * 0.62, t + 6], [x - k * 0.5, t], [x + k * 0.54, t], [x + k * 0.64, t + 8], [x + k * 0.2, t + 7]], "#f6c078")
    );
  }
  const k = w * 0.33;
  const roof = Math.min(h * 0.36, w * 0.72);
  const y = t + roof;
  let out = `<rect x="${x - k}" y="${y}" width="${2 * k}" height="${h - roof}" fill="${light}"/><rect x="${x + k * 0.2}" y="${y}" width="${0.8 * k}" height="${h - roof}" fill="${dark}"/>`;
  for (let i = 0; i < 4; i += 1) {
    const wy = y + (h - roof) * (0.12 + i * 0.2);
    if (wy < b - 26) out += `<path d="M${x - k * 0.42 - 4} ${wy + 17}V${wy + 5}a5 5 0 0 1 10 0V${wy + 17}Z" fill="${next() < 0.75 ? "#ffc56b" : "#2b0f18"}"/>`;
  }
  return out + poly([[x - k * 1.35, y + 4], [x, t], [x + k * 1.35, y + 4]], cap) + poly([[x + k * 0.1, t + roof * 0.07], [x + k * 1.35, y + 4], [x + k * 0.25, y + 4]], "#94262a");
}

/** A range of hills behind the deals. */
function hills(city: City, width: number, b: number, h: number, fill: string, seed: number, n: number): string {
  const next = random(seed);
  const points: Point[] = Array.from({ length: n + 1 }, (_, i) => [-60 + ((width + 120) * i) / n, b - h * (0.35 + next() * 0.65) * (i % 2 ? 1 : 0.45)]);
  const ends = (inner: Point[]): Point[] => [[-90, b + 20], ...inner, [width + 90, b + 20]];
  if (city === "Bridgewatch" || city === "Martlock") return poly(ends(points.flatMap(([x, y]): Point[] => [[x - (width / n) * 0.26, y], [x + (width / n) * 0.26, y]])), fill);
  if (city === "Lymhurst" || city === "Thetford") return `<path d="M-90 ${b + 20}${points.map(([x, y]) => `Q${x - width / n / 2} ${y - 10} ${x} ${y + h * 0.14}`).join("")}V${b + 20}Z" fill="${fill}"/>`;
  return poly(ends(points), fill);
}

/** The deals that stand in the landscape, cheapest first, and the price at every point of the slider. */
export type Scene = {
  svg: string;
  list: Deal[];
  priceAt: (part: number) => number;
  partOf: (deal: Deal) => number;
};
const potOf = (deal: Deal) => deal.gain * deal.sold;

export function makeScene(deals: Deal[], city: City | null, width: number, height: number, foot: number, phone: boolean): Scene {
  const look = paletteOf(city);
  const country = city ?? "Martlock";
  const seedOf = CITIES.indexOf(country);
  // the best deal of every price range, each kind of item once
  const slots = phone ? 5 : width < 1100 ? 7 : 9;
  const real = deals.filter((deal) => !deal.suspect && deal.gain > 0).sort((a, b) => a.buy - b.buy);
  const low = Math.max(300, (real[0]?.buy ?? 1000) * 0.8);
  const high = Math.max(low * 2, (real[real.length - 1]?.buy ?? 1e6) * 1.15);
  const range = (deal: Deal) => Math.min(slots - 1, Math.max(0, Math.floor((Math.log(deal.buy / low) / Math.log(high / low)) * slots)));
  const kinds = new Set<string>();
  const list: Deal[] = [];
  const best = [...real].sort((a, b) => potOf(b) - potOf(a));
  for (let i = 0; i < slots; i += 1) {
    const hit = best.find((deal) => range(deal) === i && !kinds.has(deal.name));
    if (!hit) continue;
    kinds.add(hit.name);
    list.push(hit);
  }
  list.sort((a, b) => a.buy - b.buy);
  const at = (i: number) => (i + 0.5) / list.length;
  // the deals stand at even distances; between two of them the slider runs evenly from price to price
  const stops: Point[] = [[0, low], ...list.map((deal, i): Point => [at(i), deal.buy]), [1, high]];
  const priceAt = (part: number) => {
    let i = 1;
    while (i < stops.length - 1 && part > stops[i][0]) i += 1;
    const [[a, from], [b, to]] = [stops[i - 1], stops[i]];
    return part >= 1 ? Infinity : from * (to / from) ** ((part - a) / (b - a));
  };

  const base = height - foot + 6;
  const side = phone ? 20 : 44;
  const most = Math.max(1, ...list.map(potOf));
  const wide = (width - 2 * side) / slots;
  const next = random(seedOf * 31 + 5);
  const [skyTop, skyMid, skyLow] = look.sky;
  let svg = `<defs><linearGradient id="ld-sky-${seedOf}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${skyTop}"/><stop offset=".5" stop-color="${skyMid}"/><stop offset=".84" stop-color="${skyLow}"/></linearGradient><radialGradient id="ld-sun-${seedOf}"><stop stop-color="${look.sun}" stop-opacity=".75"/><stop offset="1" stop-color="${look.sun}" stop-opacity="0"/></radialGradient></defs><rect width="${width}" height="${height}" fill="url(#ld-sky-${seedOf})"/>`;
  if (city === "Caerleon") for (let i = 0; i < 70; i += 1) svg += `<circle cx="${next() * width}" cy="${next() * height * 0.5}" r="${0.6 + next() * 1.1}" fill="#fff" opacity="${0.3 + next() * 0.6}"/>`;
  const [sx, sy, sr] = phone ? [width * 0.8, height * 0.3, 26] : [width * 0.37, height * 0.19, 42];
  svg += `<g data-move="6"><circle cx="${sx}" cy="${sy}" r="${sr * 5}" fill="url(#ld-sun-${seedOf})"/><circle cx="${sx}" cy="${sy}" r="${sr}" fill="${look.sun}"/></g>`;
  svg += `<g data-move="10">${hills(country, width, base, height * 0.32, look.far, seedOf * 7 + 3, phone ? 7 : 13)}</g><g data-move="16">${hills(country, width, base, height * 0.2, look.mid, seedOf * 11 + 8, phone ? 9 : 19)}</g><g data-move="26">`;
  const w = wide * (phone ? 1.12 : 0.98);
  const icon = Math.min(phone ? 58 : 92, wide * 0.92);
  // the figures above left and right keep their sky
  const room = (x: number) => (phone ? base - 560 : base - (x < 460 || x > width - 380 ? 400 : 260)) - icon;
  list.forEach((deal, i) => {
    const x = side + (width - 2 * side) * at(i);
    const h = Math.max(phone ? 54 : 74, Math.min(room(x), (phone ? 54 : 74) + (height * 0.38 - 74) * Math.sqrt(potOf(deal) / most)));
    const y = base - h;
    const sink = deal.city === "Thetford" || deal.city === "Bridgewatch" || deal.city === "Martlock" ? 4 : -6;
    svg += `<g class="pk" data-i="${i}" style="--w:${i * 50}ms"><g class="pk-grow">${piece(deal.city, x, base + 8, w, h, i + 1)}</g><g class="pk-item"><image href="${cutOut(deal.id)}" x="${x - icon / 2}" y="${y - icon * 0.98 + sink}" width="${icon}" height="${icon}" preserveAspectRatio="xMidYMax meet"/><text x="${x}" y="${y - icon - 8 + sink}" text-anchor="middle">+${short(deal.gain)}</text></g></g>`;
  });
  svg += `</g><path d="M0 ${base + 4}Q${width * 0.2} ${base - 20} ${width * 0.45} ${base - 3}T${width} ${base - 10}V${height}H0Z" fill="${look.ground}"/>`;
  return { svg, list, priceAt, partOf: (deal) => { const i = list.indexOf(deal); return i < 0 ? 0 : at(i); } };
}
