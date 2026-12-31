// The pictures of the tools on the homepage: every tool as it really looks, light and dark, for a desktop and for a phone.
// Locally only, against the dev server (E2E_BASE, default localhost:5199); premium tools on demoKit's made-up session with
// the cached live snapshot.
//   E2E_CHANNEL=chrome node scripts/e2e/home-shots.mjs [key ...]
// writes public/picture/home/tools/<key>-<light|dark>.avif and, for phones, <key>-<light|dark>-p.avif
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { BASE, demoContext } from "./demoKit.mjs";

const OUT = "public/picture/home/tools";
/** beside the rail and under the header; `w` the width of the desktop window: a picture is all of it, 5:3 */
const LEFT = 58;
const TOP = 66;
const PHONE = { width: 390, height: 330 };
const notNow = async (p) => p.getByText("Not now").first().click({ timeout: 4000 }).catch(() => {});

/**
 * `ready`: what has to be there. `phone`: where a phone's picture starts: px from the top, or a selector (its upper edge).
 * `act`: what to do first.
 */
const SHOTS = {
  dashboard: { path: "/dashboard", ready: ".dt-row", w: 1360, phone: ".dt-row" },
  prices: { path: "/prices/adepts-bag", ready: ".pc-seg", w: 1120, phone: ".pt, .pc-hang, .pl" },
  "gold-tracker": { path: "/gold-tracker", ready: ".gt-price", w: 1120, phone: 62 },
  "bm-crafter": { path: "/bm-crafter", ready: ".bm-clickable-row", w: 1400, phone: ".bm-clickable-row" },
  "crafting-calculator": { path: "/crafting-calculator", ready: ".cm-cell", w: 1366, phone: ".cm-map" },
  "refining-calculator": { path: "/refining-calculator", ready: ".high-density-row", w: 1120, phone: 112, act: (p, phone) => phone || p.getByRole("button", { name: "Collapse refining controls" }).click() },
  "food-potion-crafter": { path: "/food-potion-crafter", ready: ".sh-tag", w: 1120, phone: ".sh" },
  guild: { path: "/guild/eu/the-trix", ready: ".gd-head", w: 1120, phone: ".gd-stats" },
  "loot-split": {
    path: "/loot-split", ready: ".ls-drop", w: 1120, phone: ".ls-hero, .ls-cut",
    act: async (p) => {
      await p.getByText("Try an example").first().click();
      await p.waitForTimeout(900);
      await p.getByRole("button", { name: /split it/i }).first().click();
    }
  },
  islands: { path: "/islands?preview=1", ready: "#islands canvas", w: 1240, phone: 62, act: async (p) => { await notNow(p); await p.getByText("Fill with test").first().click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(2500); } },
  "city-flipper": { path: "/city-flipper", premium: true, ready: ".jy-tag", w: 1360, phone: 112 },
  "enchant-flipper": { path: "/enchant-flipper", premium: true, ready: ".cf-status", w: 1360, phone: 170 },
  "city-crafter": { path: "/city-crafter", premium: true, ready: ".cc-seg", w: 1240, phone: 112 },
  "focus-planner": { path: "/focus-planner", premium: true, ready: ".cc-seg", w: 1240, phone: 66 }
};

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
mkdirSync(OUT, { recursive: true });

async function shoot(key, theme, phone) {
  const shot = SHOTS[key];
  const options = phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: shot.w, height: 900 }, deviceScaleFactor: 1.4 };
  const ctx = await demoContext(browser, { premium: Boolean(shot.premium), theme, cursor: false, options });
  const p = await ctx.newPage();
  p.setDefaultTimeout(40000);
  try {
    await p.goto(BASE + shot.path, { waitUntil: "domcontentloaded" });
    await p.locator(shot.ready).first().waitFor({ state: "attached" });
    await p.waitForTimeout(3500); // prices, pictures and numbers that roll to their value
    if (shot.act) await shot.act(p, phone), await p.waitForTimeout(1500);
    await p.addStyleTag({ content: ".resp-filters-fab,.gd-welcome,.gd-note,#demo9,.tool-foot{display:none!important}*{scrollbar-width:none!important}" });
    if (phone && typeof shot.phone === "string") await p.locator(shot.phone).first().evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 76, behavior: "instant" }));
    await p.waitForTimeout(700); // pictures that load once they are in view
    const clip = phone ? { x: 0, y: typeof shot.phone === "string" ? 70 : shot.phone, ...PHONE } : { x: LEFT, y: TOP, width: shot.w - LEFT, height: Math.round((shot.w - LEFT) * 0.6) };
    const png = await p.screenshot({ clip });
    const file = `${OUT}/${key}-${theme}${phone ? "-p" : ""}.avif`;
    const { size } = await sharp(png).resize({ width: phone ? 720 : 1300, withoutEnlargement: true }).avif({ quality: 50, effort: 5, tune: "ssim" }).toFile(file);
    console.log(file, Math.round(size / 1024), "KB");
  } catch (error) {
    console.error(`${key} ${theme}${phone ? " phone" : ""}: ${String(error.message).split("\n")[0]}`);
    process.exitCode = 1;
  }
  await ctx.close();
}

const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS);
const jobs = keys.flatMap((key) => ["dark", "light"].flatMap((theme) => [[key, theme, false], [key, theme, true]]));
await Promise.all([1, 2, 3, 4].map(async () => { for (let job; (job = jobs.shift()); ) await shoot(...job); }));
await browser.close();
