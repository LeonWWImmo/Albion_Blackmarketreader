// Records the clip at the top of every guide (/guides/<slug>, quick.video in toolContent.json): a
// walk-through of the real tool, step by step, with a title over each step and the part it is about
// lit up, so a player sees how to use it. Same look as the /premium clips (demoKit.mjs).
// Locally only, against `npx vite --port 5199` (guild scenes use Albion's real killboard through it,
// premium scenes the made-up premium session and node_modules/.cache/bmr-market-eu.json).
//   node scripts/e2e/record-guide-demos.mjs [key ...]      (keys: the toolContent.json keys, see SCENES)
// GUILD_REGION=us / PICK=<n> when Albion's killboard for Europe is down or the top guild had no fights.
// writes public/video/<key>-demo.mp4 + <key>-demo.jpg, and for a scene with `stills` its guide's three
// step pictures public/picture/guides/<key>-<n>.jpg (800x500), taken where the scene calls still(n).
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { demoContext, encodeClip, ffmpeg, park, TMP } from "./demoKit.mjs";
import { GUILD_SCENES } from "./guide-scenes/guild.mjs";
import { PREMIUM_SCENES } from "./guide-scenes/premium.mjs";
import { TOOL_SCENES } from "./guide-scenes/tools.mjs";

const CLIPS = "public/video";
const STEPS = "public/picture/guides";

/**
 * A scene: `open(p)` goes to the tool and waits until it is ready, then returns `run(still)`, the
 * clip itself; `premium`: with the made-up premium session; `stills`: the scene makes its guide's step
 * pictures (still(n) during the run, without the title line and the cursor).
 */
const SCENES = { ...TOOL_SCENES, ...GUILD_SCENES, ...PREMIUM_SCENES };

async function record(browser, key) {
  const scene = SCENES[key];
  const ctx = await demoContext(browser, { video: true, premium: Boolean(scene.premium) });
  const t0 = Date.now();
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  const run = await scene.open(p);
  await park(p);
  const start = (Date.now() - t0) / 1000;
  const still = async (n) => {
    if (!scene.stills) return;
    const drawn = "#demo-cap,#demo-cursor,.demo-mark,.demo-ring";
    await p.evaluate((drawn) => document.querySelectorAll(drawn).forEach((el) => (el.style.visibility = "hidden")), drawn);
    // 16:10 like the other step pictures: the view and 100 px of the page below it
    const png = path.join(TMP, `${key}-${n}.png`);
    const top = await p.evaluate(() => scrollY);
    await p.screenshot({ path: png, fullPage: true, clip: { x: 0, y: top, width: 1600, height: 1000 } });
    await p.evaluate((drawn) => document.querySelectorAll(drawn).forEach((el) => (el.style.visibility = "")), drawn);
    ffmpeg("-i", png, "-vf", "scale=800:500", "-q:v", "4", path.join(STEPS, `${key}-${n}.jpg`));
  };
  await run(still);
  const video = p.video();
  await ctx.close();
  const webm = await video.path();
  encodeClip(webm, start, path.join(CLIPS, `${key}-demo.mp4`), path.join(CLIPS, `${key}-demo.jpg`));
  rmSync(webm, { force: true });
  console.log(`${key}: done (clip from ${start.toFixed(1)} s, ${((Date.now() - t0) / 1000 - start).toFixed(1)} s long)`);
}

mkdirSync(TMP, { recursive: true });
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const unknown = keys.filter((k) => !SCENES[k]);
if (unknown.length) throw new Error(`no scene for ${unknown.join(", ")} (have: ${Object.keys(SCENES).join(" ")})`);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
for (const key of keys) {
  try {
    await record(browser, key);
  } catch (err) {
    console.error(`${key}: failed:`, err instanceof Error ? err.message.split("\n")[0] : err);
  }
}
await browser.close();
