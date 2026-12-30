// Records the clip at the top of every guide (/guides/<slug>, quick.video in toolContent.json): a
// walk-through of the real tool in the guide's three steps, a title over each and the part it is about
// framed. Locally only, against `npx vite --port 5199` (guild scenes use Albion's real killboard through
// it, premium scenes the made-up premium session and node_modules/.cache/bmr-market-eu.json).
//   node scripts/e2e/record-guide-demos.mjs [key ...]      (keys: the toolContent.json keys, see SCENES)
// E2E_CHANNEL=chrome for the installed Chrome (the City Flipper's map needs its graphics), FFMPEG=<file>
// when ffmpeg is not on the path, GUILD_REGION=us / PICK=<n> when Albion's killboard for Europe is down
// or the top guild had no fights, STILLS=1 takes the pictures instead of the clips (STILLS=0 only the
// one the clip starts with).
// writes public/video/<key>-demo.mp4 the page before it starts (-demo.webp, a corner of it for
// lists -demo-s.webp), the three step
// pictures public/picture/guides/<key>-<n>.webp (taken where the scene calls still(n, what)), and what is
// said when in the clip: src/shared/content/guideClips.json (the list beside it on the page).
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { demoContext, ffmpeg, film, park, stepPicture, take, TMP } from "./demoKit.mjs";
import { GUILD_SCENES } from "./guide-scenes/guild.mjs";
import { PREMIUM_SCENES } from "./guide-scenes/premium.mjs";
import { TOOL_SCENES } from "./guide-scenes/tools.mjs";

const CLIPS = "public/video";
const STEPS = "public/picture/guides";
const TIMES = "src/shared/content/guideClips.json";

/**
 * A scene: `open(p)` goes to the tool and waits until it is ready, then returns `run(still)`, the
 * clip itself; `premium`: with the made-up premium session.
 */
const SCENES = { ...TOOL_SCENES, ...GUILD_SCENES, ...PREMIUM_SCENES };

/** tools that start with one thing in the middle */
const MIDDLE = new Set(["prices", "loot-split", "guild"]);

async function record(browser, key) {
  const scene = SCENES[key];
  const ctx = await demoContext(browser, { premium: Boolean(scene.premium) });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  const run = await scene.open(p);
  // for the pictures nobody has to read along
  if (process.env.STILLS) {
    const wait = p.waitForTimeout.bind(p);
    p.waitForTimeout = (ms) => wait(Math.min(ms, 700));
  }
  await park(p);
  await p.waitForTimeout(300);
  // the picture before the clip plays, and a readable corner of it for lists
  if (process.env.STILLS) {
    const png = path.join(TMP, `${key}-0.png`);
    await p.addStyleTag({ content: "#demo-cursor{opacity:0!important}" });
    await p.screenshot({ path: png });
    ffmpeg("-i", png, "-vf", "scale=960:-2:flags=lanczos", "-c:v", "libwebp", "-quality", "76", path.join(CLIPS, `${key}-demo.webp`));
    ffmpeg("-i", png, "-vf", `crop=880:495:${MIDDLE.has(key) ? 230 : 58}:64,scale=480:-2`, "-c:v", "libwebp", "-quality", "74", path.join(CLIPS, `${key}-demo-s.webp`));
    if (process.env.STILLS === "0") return void (await ctx.close());
  }
  const stop = process.env.STILLS ? null : await film(p, key);
  await run(async (n, mark, width) => {
    if (stop) return;
    await stepPicture(p, path.join(STEPS, `${key}-${n}.webp`), mark, width);
    console.log(`${key}-${n}.webp`);
  });
  if (stop) {
    const mp4 = path.join(CLIPS, `${key}-demo.mp4`);
    const seconds = await stop(mp4);
    // read again now: another recorder may have written in the meantime
    const times = JSON.parse(readFileSync(TIMES, "utf8"));
    times[key] = { seconds, marks: take.marks };
    writeFileSync(TIMES, `${JSON.stringify(Object.fromEntries(Object.entries(times).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
    console.log(`${key}: ${seconds} s, ${Math.round(readFileSync(mp4).length / 1024)} KB`);
  }
  await ctx.close();
}

mkdirSync(TMP, { recursive: true });
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const unknown = keys.filter((k) => !SCENES[k]);
if (unknown.length) throw new Error(`no scene for ${unknown.join(", ")} (have: ${Object.keys(SCENES).join(" ")})`);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
for (const key of keys) {
  try {
    await record(browser, key);
  } catch (err) {
    console.error(`${key}: failed:`, err instanceof Error ? err.message.split("\n").slice(0, 4).join(" ") : err);
  }
}
await browser.close();
