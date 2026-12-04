// Records the media of the /premium page: for every feature a picture and a short clip of the real
// tool (src/pages/PremiumPage.tsx, MEDIA). Locally only, against `npx vite --port 5199`:
// - the premium tools get a made-up session (it never reaches Supabase: the calls that would check
//   it are answered here) and the live snapshot from the dev server's cache
//   (node_modules/.cache/bmr-market-eu.json: open /city-crafter once on the dev server to make it);
// - the guild clip uses the public guild pages (the real killboard through the dev server).
//   node scripts/e2e/record-premium-demos.mjs [key ...]      (keys: market enchant alerts guild craft city focus)
// GUILD_REGION=us / PICK=<n> when Albion's killboard for Europe is down or the top guild had no fights.
// writes public/picture/premium/<key>.webp and public/video/premium/<key>.mp4 + <key>.jpg (needs ffmpeg).
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { LIVE_LOCATIONS } from "../../api/_lib/marketLive.js";

const BASE = (process.env.E2E_BASE || "http://localhost:5199").replace(/\/$/, "");
const VP = { width: 1600, height: 900 };
const TMP = ".demo-rec";
const PICS = "public/picture/premium";
const CLIPS = "public/video/premium";

const row = JSON.parse(readFileSync("node_modules/.cache/bmr-market-eu.json", "utf8"));
const SNAP = JSON.stringify({ region: "eu", locations: LIVE_LOCATIONS, ...row });

const USER = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "demo@example.com",
  aud: "authenticated",
  role: "authenticated",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: { region: "eu" }
};
const exp = Math.floor(Date.now() / 1000) + 6 * 3600;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const SESSION = JSON.stringify({
  access_token: `${b64({ alg: "HS256" })}.${b64({ sub: USER.id, exp, role: "authenticated" })}.demo`,
  refresh_token: "demo",
  token_type: "bearer",
  expires_in: 6 * 3600,
  expires_at: exp,
  user: USER
});

const alert = (id, itemId, itemName, slug, side, price, fired) => ({
  id, region: "eu", itemId, itemName, path: `/prices/${slug}`, quality: 1, market: side === "above" ? "Black Market" : "ANY",
  side, price, armed: !fired, firedAt: fired ? new Date(Date.now() - 4 * 60000).toISOString() : null, firedPrice: fired
});
const ALERTS = [
  alert("a1", "T4_BAG", "Adept's Bag", "adepts-bag", "below", 2200, null),
  alert("a2", "T8_MAIN_RAPIER_MORGANA", "Elder's Bloodletter", "elders-bloodletter", "above", 1300000, 1310000),
  alert("a3", "T6_2H_BOW", "Master's Bow", "masters-bow", "below", 41000, null)
];

const CURSOR = () => {
  addEventListener(
    "mousemove",
    (e) => {
      let c = document.getElementById("demo-cursor");
      if (!c) {
        c = document.createElement("div");
        c.id = "demo-cursor";
        c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6-3.6 6.9z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
        Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none", filter: "drop-shadow(0 2px 3px rgba(0,0,0,.5))" });
        document.documentElement.appendChild(c);
      }
      c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`;
    },
    true
  );
};

/** A browser context, signed in (made up) with premium and the cached live snapshot; `guest`: signed out. */
async function premiumContext(browser, { video = false, guest = false } = {}) {
  const ctx = await browser.newContext({ viewport: VP, ...(video ? { recordVideo: { dir: TMP, size: VP } } : {}) });
  await ctx.addInitScript((session) => {
    localStorage.setItem("region", "eu");
    localStorage.setItem("factionChosenV1", "1");
    localStorage.setItem("bmr-premium-preview", "1");
    localStorage.setItem("gd-welcome-v1", "1");
    if (session) localStorage.setItem("sb-wmfnwvedrhvqeodzzhkm-auth-token", session);
  }, guest ? null : SESSION);
  await ctx.addInitScript(CURSOR);
  const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await ctx.route("**/auth/v1/user*", (r) => r.fulfill(json(USER)));
  await ctx.route("**/rest/v1/**", (r) => r.fulfill(json([])));
  await ctx.route("**/api/market/live*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: SNAP }));
  await ctx.route("**/api/billing/status*", (r) => r.fulfill(json({ premium: true, status: "active", renewsAt: null, endsAt: null, manage: false, open: true })));
  await ctx.route(/\/api\/market\/alert/, (r) => r.fulfill(json({ alerts: ALERTS, hook: { name: "price-alerts" }, limit: 25 })));
  return ctx;
}

let mx = 800;
let my = 450;
async function glide(p, locator, { click = true } = {}) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = box.x + Math.min(box.width / 2, 60);
  const y = box.y + box.height / 2;
  await p.mouse.move(x, y, { steps: 26 });
  mx = x;
  my = y;
  await p.waitForTimeout(250);
  if (click) await p.mouse.click(x, y);
}
async function scrollBy(p, dy, ms = 1200) {
  await p.evaluate(
    ([dy, ms]) =>
      new Promise((done) => {
        const start = scrollY;
        const t0 = performance.now();
        const step = (t) => {
          const k = Math.min(1, (t - t0) / ms);
          scrollTo(0, start + dy * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
          k < 1 ? requestAnimationFrame(step) : done();
        };
        requestAnimationFrame(step);
      }),
    [dy, ms]
  );
}
const bringUp = (p, locator, offset = 90) =>
  locator.evaluate((el, offset) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset, behavior: "instant" }), offset);

/** The battle with the most players in the list (the clip opens that report). */
async function biggestFight(p) {
  const rows = await p.locator(".gd-row-link").allInnerTexts();
  const players = rows.map((text) => Number(/(\d+) players/.exec(text)?.[1] ?? 0));
  return p.locator(".gd-row-link").nth(players.indexOf(Math.max(...players)));
}

/** Waits for a battle report; a big fight can time out at Albion's killboard at first: try again. */
async function reportReady(p) {
  for (let i = 0; i < 5; i++) {
    if (await p.getByText("Who fought", { exact: true }).first().waitFor({ timeout: 30000 }).then(() => true, () => false)) return;
    const again = p.getByRole("button", { name: "Try again" });
    if (await again.count()) await again.click();
  }
  throw new Error("the battle report did not load");
}

/** Each feature: where it opens, what must be there before the clip starts, then what the clip shows. */
const SCENES = {
  async market(p) {
    await p.goto(`${BASE}/city-flipper`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(2200);
    return async () => {
      await p.waitForTimeout(1000);
      await glide(p, p.locator(".cf-city").nth(4));
      await p.waitForTimeout(1600);
      await bringUp(p, p.locator(".cc-results"), 80);
      await p.waitForTimeout(600);
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
    };
  },
  async enchant(p) {
    await p.goto(`${BASE}/enchant-flipper`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(2200);
    return async () => {
      await p.waitForTimeout(1000);
      // a row onto the ladder, a rune's details, the next row opened
      await glide(p, p.locator(".cc-item button.cc-row").nth(1));
      await p.waitForTimeout(1800);
      await glide(p, p.locator(".ef-join.is-in").first(), { click: false });
      await p.waitForTimeout(2200);
      await glide(p, p.locator(".cc-item button.cc-row").nth(2));
      await p.waitForTimeout(2600);
    };
  },
  async alerts(p) {
    await p.goto(`${BASE}/prices/adepts-bag`, { waitUntil: "domcontentloaded" });
    await p.locator(".pa-panel form").first().waitFor({ timeout: 60000 });
    await bringUp(p, p.locator(".pa-panel"), 70);
    await p.waitForTimeout(1000);
    return async () => {
      await p.waitForTimeout(1000);
      const input = p.locator(".pa-panel input[inputmode='numeric'], .pa-panel input").first();
      await glide(p, input);
      await input.fill("");
      await input.pressSequentially("2100", { delay: 140 });
      await p.waitForTimeout(700);
      await glide(p, p.locator(".pa-panel button[type='submit']").first());
      await p.waitForTimeout(1600);
      await scrollBy(p, 300);
      await p.waitForTimeout(1800);
    };
  },
  async guild(p) {
    const region = process.env.GUILD_REGION || "eu";
    const top = await (await fetch(`${BASE}/api/guild/top?region=${region}&range=week`)).json();
    const slug = top.guilds[Number(process.env.PICK || 0)].slug;
    await p.goto(`${BASE}/guild/${region}/${slug}/battles`, { waitUntil: "domcontentloaded" });
    await p.locator(".gd-row-link").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(1500);
    return async () => {
      await p.waitForTimeout(1200);
      await glide(p, await biggestFight(p));
      await reportReady(p);
      await p.waitForTimeout(1500);
      await scrollBy(p, 520, 1600);
      await p.waitForTimeout(1500);
      await scrollBy(p, 520, 1600);
      await p.waitForTimeout(1500);
    };
  },
  async craft(p) {
    await p.goto(`${BASE}/crafting-calculator`, { waitUntil: "domcontentloaded" });
    await p.locator(".lv-switch").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(2500);
    return async () => {
      await p.waitForTimeout(1000);
      const modes = p.locator(".lv-switch button");
      await glide(p, modes.nth(1));
      await p.waitForTimeout(1800);
      await glide(p, modes.nth(2));
      await p.waitForTimeout(1800);
      await scrollBy(p, 420);
      await p.waitForTimeout(2000);
    };
  },
  async city(p) {
    await p.goto(`${BASE}/city-crafter`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(2000);
    return async () => {
      await p.waitForTimeout(1000);
      await glide(p, p.locator(".ccb").nth(4));
      await p.waitForTimeout(1500);
      await glide(p, p.locator(".ccb").nth(3));
      await p.waitForTimeout(1200);
      await bringUp(p, p.locator(".cc-results"), 80);
      await p.waitForTimeout(600);
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
    };
  },
  async focus(p) {
    await p.goto(`${BASE}/focus-planner`, { waitUntil: "domcontentloaded" });
    await p.locator(".fp-hero").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(1500);
    return async () => {
      await p.waitForTimeout(1000);
      const focus = p.locator(".fp-focus input").first();
      await glide(p, focus);
      await focus.fill("");
      await focus.pressSequentially("30000", { delay: 140 });
      await p.waitForTimeout(1500);
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
    };
  }
};

const ffmpeg = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });

async function record(browser, key) {
  // the picture: the tool as it opens (the guild: its biggest fight)
  const guest = key === "guild";
  const still = await premiumContext(browser, { guest });
  const sp = await still.newPage();
  await SCENES[key](sp);
  if (key === "guild") {
    await (await biggestFight(sp)).click();
    await reportReady(sp);
    await sp.waitForTimeout(1500);
  }
  const png = path.join(TMP, `${key}.png`);
  await sp.screenshot({ path: png });
  // full size: the page shows it zoomed
  ffmpeg("-i", png, "-c:v", "libwebp", "-quality", "80", path.join(PICS, `${key}.webp`));
  await still.close();

  // the clip: from the moment the tool is ready
  const ctx = await premiumContext(browser, { video: true, guest });
  const t0 = Date.now();
  const p = await ctx.newPage();
  const run = await SCENES[key](p);
  await p.mouse.move(mx, my);
  const start = (Date.now() - t0) / 1000;
  await run();
  const video = p.video();
  await ctx.close();
  const webm = await video.path();
  const mp4 = path.join(CLIPS, `${key}.mp4`);
  ffmpeg("-ss", start.toFixed(2), "-i", webm, "-an", "-r", "30", "-vf", "scale=1280:-2", "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4);
  ffmpeg("-ss", "0.5", "-i", mp4, "-frames:v", "1", "-q:v", "5", path.join(CLIPS, `${key}.jpg`));
  rmSync(webm, { force: true });
  console.log(`${key}: done (clip from ${start.toFixed(1)} s)`);
}

mkdirSync(TMP, { recursive: true });
mkdirSync(PICS, { recursive: true });
mkdirSync(CLIPS, { recursive: true });
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const browser = await chromium.launch();
for (const key of keys) {
  try {
    await record(browser, key);
  } catch (err) {
    console.error(`${key}: failed:`, err instanceof Error ? err.message.split("\n")[0] : err);
  }
}
await browser.close();
