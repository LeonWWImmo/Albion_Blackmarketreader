// Every page in Chrome on a desktop, a tablet and a phone: errors, files that do not load, empty pages, wider than the
// screen, not exactly one heading. Measures instead of pictures; a picture only when asked for.
//   E2E_BASE=https://... node scripts/e2e/pages.mjs
//   PAGES=guild,prices   only these       LOOK=light   the look (dark)       SIZES=390   only this width
//   COMPARE=https://blackmarketreader.com   also says what stands elsewhere on the first screen than there
//   SHOTS=1   all pages of a width on one picture each: .mobile-shots/sheet-<width>.jpg
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { enter, LIVE, PAGES, picked, pool, report, untold } from "./site.mjs";

const BASE = process.env.E2E_BASE ?? LIVE;
const COMPARE = process.env.COMPARE;
const SIZES = (process.env.SIZES ?? "1440,768,390").split(",").map(Number);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
const problems = [];
const moved = [];
const shots = new Map();

/** Runs in the page: what stands where on the first screen, and what the checks need. */
function measure() {
  // by kind, class and words (figures change with the market): every place one of them stands at
  const places = {};
  const walk = (el) => {
    const box = el.getBoundingClientRect();
    // kept for screen readers only: nobody sees where it is
    if (box.width <= 2 && box.height <= 2 && getComputedStyle(el).overflow === "hidden") return;
    const own = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join("").replace(/[\d.,%+−-]+/g, "").trim().slice(0, 30);
    if (box.width >= 2 && box.height >= 2 && box.top < innerHeight && box.bottom > 0) (places[`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${own}"`] ??= []).push([Math.round(box.left), Math.round(box.top)]);
    if (el.tagName !== "svg") for (const child of el.children) walk(child);
  };
  walk(document.querySelector("#root") ?? document.body);
  const width = document.documentElement.clientWidth;
  return { places, wide: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - width, headings: document.querySelectorAll("h1").length, words: document.body.innerText.split(/\s+/).filter(Boolean).length };
}

async function look(base, path, width) {
  const context = await browser.newContext({ viewport: { width, height: width > 700 ? 900 : 844 }, isMobile: width < 700, hasTouch: width < 700, reducedMotion: COMPARE ? "reduce" : "no-preference", colorScheme: process.env.LOOK === "light" ? "light" : "dark" });
  await context.addInitScript((theme) => {
    localStorage.setItem("bmr-theme", theme);
    localStorage.setItem("region", "eu");
  }, process.env.LOOK ?? "dark");
  await enter(context, base);
  const page = await context.newPage();
  const errors = new Set();
  page.on("pageerror", (error) => errors.add(`error: ${error.message.slice(0, 120)}`));
  page.on("console", (line) => /Content Security Policy/.test(line.text()) && errors.add(`blocked: ${line.text().slice(0, 100)}`));
  page.on("response", (res) => {
    const url = new URL(res.url());
    // Albion's killboard goes down by itself: what /api answers for it is not the page's fault
    if (res.status() >= 400 && url.origin === base && url.pathname !== path && !url.pathname.startsWith("/api/guild")) errors.add(`${res.status()} ${url.pathname}`);
  });
  try {
    await page.goto(base + path, { waitUntil: "load", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(400);
    return { ...(await page.evaluate(measure)), errors: [...errors], shot: process.env.SHOTS && base === BASE ? await page.screenshot() : null };
  } catch (error) {
    return { places: {}, wide: 0, headings: 1, words: 99, errors: [`does not open: ${error.message.split("\n")[0].slice(0, 120)}`] };
  } finally {
    await context.close();
  }
}

const jobs = picked(PAGES).filter((path) => !untold(BASE, path)).flatMap((path) => SIZES.map((width) => [path, width]));
await pool(jobs, Number(process.env.WORKERS ?? 12), async ([path, width]) => {
  const now = await look(BASE, path, width);
  const bad = (text) => problems.push(`${path} at ${width}: ${text}`);
  now.errors.forEach(bad);
  if (now.wide > 1) bad(`${now.wide} px wider than the screen`);
  if (now.words < 20) bad(`empty (${now.words} words)`);
  if (now.headings !== 1) bad(`${now.headings} headings (h1)`);
  if (now.shot) shots.set(`${width}${path}`, now.shot);
  if (!COMPARE) return;
  const before = await look(COMPARE, path, width);
  const near = ([x, y]) => ([a, b]) => Math.abs(a - x) <= 1 && Math.abs(b - y) <= 1;
  const only = (one, other) => Object.entries(one.places).flatMap(([name, list]) => list.filter((place) => !(other.places[name] ?? []).some(near(place))).map((place) => `${name} ${place}`));
  const here = only(now, before);
  const there = only(before, now);
  if (here.length + there.length) moved.push(`${path} at ${width}: ${here.length} here, ${there.length} there${here.length ? `; here ${here[0]}` : ""}${there.length ? `; there ${there[0]}` : ""}`);
});
await browser.close();

if (shots.size) {
  mkdirSync(".mobile-shots", { recursive: true });
  for (const width of SIZES) {
    const cell = { w: width > 700 ? 400 : 230, h: width > 700 ? 260 : 510, cols: width > 700 ? 5 : 9 };
    const list = picked(PAGES).filter((path) => shots.has(`${width}${path}`));
    const tiles = await Promise.all(list.map(async (path, n) => ({
      input: await sharp(shots.get(`${width}${path}`)).resize({ width: cell.w - 8, height: cell.h - 8, fit: "inside" }).png().toBuffer(),
      left: (n % cell.cols) * cell.w + 4,
      top: Math.floor(n / cell.cols) * cell.h + 4
    })));
    const size = { width: cell.w * Math.min(cell.cols, list.length), height: cell.h * Math.ceil(list.length / cell.cols) };
    await sharp({ create: { ...size, channels: 3, background: "#888" } }).composite(tiles).jpeg({ quality: 82 }).toFile(`.mobile-shots/sheet-${width}.jpg`);
    console.log(`.mobile-shots/sheet-${width}.jpg, row by row: ${list.join(" ")}`);
  }
}
if (COMPARE) console.log(moved.length ? `other than ${COMPARE} (no error by itself, prices change too):\n  ${moved.join("\n  ")}` : `everything stands where it does on ${COMPARE}`);
report(`pages: ${jobs.length} looked at`, problems);
