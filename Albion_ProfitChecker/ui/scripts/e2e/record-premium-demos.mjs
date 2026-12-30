// Records the media of the /premium page and the landing's Premium block: for every feature a
// picture and a walk-through clip of the real tool (src/pages/PremiumPage.tsx, MEDIA), with a title
// over each step, the part it is about lit up, and for alerts and the guild report the real Discord
// message the site sends drawn at the end. Locally only, against `npx vite --port 5199`:
// - the premium tools get a made-up session (it never reaches Supabase: the calls that would check
//   it are answered here) and the live snapshot from the dev server's cache
//   (node_modules/.cache/bmr-market-eu.json: open /city-crafter once on the dev server to make it);
// - the guild clip uses the public guild pages (the real killboard through the dev server).
//   node scripts/e2e/record-premium-demos.mjs [key ...]      (keys: market enchant alerts guild craft city focus)
// GUILD_REGION=us / PICK=<n> when Albion's killboard for Europe is down or the top guild had no fights.
// writes public/picture/premium/<key>.webp and public/video/premium/<key>.mp4 + <key>.webp (needs ffmpeg).
import { chromium } from "@playwright/test";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { zvzReport } from "../../api/_lib/guildDiscord.js";
import { alertMessage } from "../../api/_lib/priceAlerts.js";
import { BASE, biggestFight, bringUp, button, caption, demoContext, encodeClip, ffmpeg, glide, park, reportReady, ring, scrollBy, showEmbed, TMP, tidy } from "./demoKit.mjs";

const PICS = "public/picture/premium";
const CLIPS = "public/video/premium";

/**
 * Each feature: where it opens, what must be there before the clip starts, then what the clip shows:
 * about 25 seconds that walk through what the tool does, with a title for each step.
 */
const SCENES = {
  async market(p) {
    await p.goto(`${BASE}/city-flipper`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2200);
    return async () => {
      await caption(p, "Every flip in all 8 markets", "Every item, every city and the Black Market · live every 30 minutes");
      await p.waitForTimeout(1200);
      await ring(p, p.locator(".cf-hero-main").first(), 2600);
      await caption(p, "What the market pays today", "All flips added up, after tax and fees");
      await p.waitForTimeout(2600);
      await caption(p, "Start where you stand", "Each city with what its flips earn a day");
      for (const i of [1, 2, 3]) {
        await glide(p, p.locator(".cf-city").nth(i), { click: false });
        await p.waitForTimeout(450);
      }
      await glide(p, p.locator(".cf-city").nth(4));
      await p.waitForTimeout(1600);
      await bringUp(p, p.locator(".cc-results"), 80);
      await p.waitForTimeout(500);
      await caption(p, "Buy here, sell there", "Route, both prices with their age, profit after tax");
      await ring(p, p.locator(".cc-item").first(), 2400);
      await p.waitForTimeout(2400);
      await caption(p, "Sort by what really sells", "Profit, profit % or sold per day");
      await glide(p, button(p, "Sold / day"));
      await p.waitForTimeout(1500);
      await glide(p, button(p, "Profit"));
      await p.waitForTimeout(1300);
      await caption(p, "Open a flip", "The trip step by step and every market's price");
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
      await scrollBy(p, 380, 1400);
      await p.waitForTimeout(1600);
    };
  },
  async enchant(p) {
    await p.goto(`${BASE}/enchant-flipper`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2200);
    return async () => {
      await caption(p, "Climb the ladder", "Buy at .0, put runes, souls or relics in, sell it higher");
      await p.waitForTimeout(1400);
      await ring(p, p.locator(".ef-ladder").first(), 2600);
      await caption(p, "Every step priced", "The item at each level and what enchanting it costs");
      await p.waitForTimeout(2600);
      await caption(p, "Pick a flip, the ladder follows");
      await glide(p, p.locator(".cc-item button.cc-row").nth(1));
      await p.waitForTimeout(1700);
      await glide(p, p.locator(".cc-item button.cc-row").nth(3));
      await p.waitForTimeout(1700);
      await caption(p, "Runes, souls, relics", "Bought where they are cheapest, the count for each step");
      await glide(p, p.locator(".ef-join.is-in").first(), { click: false });
      await p.waitForTimeout(2400);
      await caption(p, "The profit, before you pay a thing", "Per item, and per day from what the city sells");
      await ring(p, p.locator(".ef-result").first(), 2400);
      await p.waitForTimeout(2400);
      await caption(p, "Sorted your way", "Silver a day, profit or profit %");
      await glide(p, button(p, "Profit %"));
      await p.waitForTimeout(1500);
      await glide(p, button(p, "Silver / day"));
      await p.waitForTimeout(1400);
      await scrollBy(p, 420, 1400);
      await p.waitForTimeout(1500);
    };
  },
  async alerts(p) {
    await p.goto(`${BASE}/prices/adepts-bag`, { waitUntil: "domcontentloaded" });
    await p.locator(".pa-panel form").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(1500);
    return async () => {
      await caption(p, "Every item, every market", "Prices, sales and history of any item · free");
      await p.waitForTimeout(2200);
      const panel = p.locator(".pa-panel").first();
      await scrollBy(p, await panel.evaluate((el) => el.getBoundingClientRect().top - 70), 1400);
      await caption(p, "Premium: name your price", "Any item, tier, enchant and quality · buy or sell");
      await ring(p, p.locator(".pa-panel form").first(), 2200);
      await p.waitForTimeout(2000);
      const input = p.locator(".pa-panel form input").first();
      await glide(p, input);
      await input.fill("");
      await input.pressSequentially("2100", { delay: 160 });
      await p.waitForTimeout(600);
      await caption(p, "Save it and go play", "Checked with every live snapshot, every 30 minutes");
      await glide(p, p.locator(".pa-panel button[type='submit']").first());
      await p.waitForTimeout(1600);
      await ring(p, p.locator(".pa-list").first(), 2200);
      await caption(p, "All your alerts in one place", "Up to 25, armed again when the price moves back");
      await p.waitForTimeout(2400);
      await caption(p, "Discord pings you the moment it hits", "In your own channel, with the market and the price");
      const ping = alertMessage(
        { item_id: "T4_BAG", item_name: "Adept's Bag", path: "/prices/adepts-bag", quality: 1, region: "eu", market: "ANY", side: "below", price: 2100 },
        { price: 2098, market: "Martlock", at: Date.now() - 3 * 60000 }
      );
      await showEmbed(p, ping.embeds[0], { width: 470 });
      await p.waitForTimeout(4200);
    };
  },
  async guild(p) {
    const region = process.env.GUILD_REGION || "eu";
    const top = await (await fetch(`${BASE}/api/guild/top?region=${region}&range=week`)).json();
    const slug = top.guilds[Number(process.env.PICK || 0)].slug;
    await p.goto(`${BASE}/guild/${region}/${slug}/battles`, { waitUntil: "domcontentloaded" });
    await p.locator(".gd-row-link").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(1500);
    const guild = { ...top.guilds[Number(process.env.PICK || 0)], region };
    return async () => {
      await caption(p, "Every big fight of your guild", "Straight from Albion's killboard");
      await p.waitForTimeout(1600);
      const answer = p.waitForResponse((r) => r.url().includes("/api/guild/battle?") && r.ok(), { timeout: 120000 });
      await glide(p, await biggestFight(p));
      await reportReady(p);
      const battle = await (await answer).json();
      await p.waitForTimeout(800);
      await caption(p, "The ZvZ report", "Who won, kills and deaths, fame");
      await p.waitForTimeout(2400);
      await scrollBy(p, 520, 1600);
      await caption(p, "Best players, every player", "Kills, damage, heals, item power");
      await p.waitForTimeout(2400);
      await scrollBy(p, 520, 1600);
      await p.waitForTimeout(1400);
      await caption(p, "Guild Pro: the report in your Discord", "After every big fight · MVP, regear, the enemy · this fight's real report");
      await showEmbed(p, zvzReport(guild, battle).embeds[0]);
      await p.waitForTimeout(5200);
    };
  },
  async craft(p) {
    // a craft that sells every day (bags), so the clip shows profit
    await p.goto(`${BASE}/crafting-calculator?item=BAG&tier=4&enchant=2`, { waitUntil: "domcontentloaded" });
    await p.locator(".lv-switch").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2500);
    /** Opens a calculator and turns live prices on. */
    const visit = async (path, title, sub) => {
      await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
      await p.locator(".lv-switch").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await p.waitForTimeout(900);
      await caption(p, title, sub);
      await glide(p, p.locator(".lv-seg button").nth(2));
      await ring(p, p.locator(".lv-switch").first(), 1800);
      await p.waitForTimeout(2200);
    };
    return async () => {
      await caption(p, "Live prices in every calculator", "Daily averages are yesterday · live is the last 30 minutes");
      await p.waitForTimeout(1400);
      await ring(p, p.locator(".lv-switch").first(), 2200);
      await p.waitForTimeout(1600);
      const modes = p.locator(".lv-seg button");
      await caption(p, "Live", "Every price from the market's last snapshot");
      await glide(p, modes.nth(1));
      await p.waitForTimeout(2000);
      await caption(p, "Live + fill", "Live where there is a price, the daily average where not");
      await glide(p, modes.nth(2));
      await p.waitForTimeout(2000);
      await caption(p, "Every price marked", "Green dot: live · no dot: daily");
      await glide(p, p.locator(".lv-switch").first(), { click: false });
      await p.waitForTimeout(1800);
      await visit("/bm-crafter", "BM Crafter, live", "Black Market buy orders from the last 30 minutes");
      await visit("/refining-calculator", "Refining, live", "Raw and refined prices right now");
      await visit("/food-potion-crafter", "Food & Potion, live", "All four calculators, one switch");
    };
  },
  async city(p) {
    await p.goto(`${BASE}/city-crafter`, { waitUntil: "domcontentloaded" });
    await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(2000);
    return async () => {
      await caption(p, "Craft where you sell", "No transport, nothing to lose on the road");
      await p.waitForTimeout(1400);
      await caption(p, "Every city, ranked", "The taller the gold, the more its crafts earn a day");
      for (const i of [1, 2, 5]) {
        await glide(p, p.locator(".ccb").nth(i), { click: false });
        await p.waitForTimeout(500);
      }
      await glide(p, p.locator(".ccb").nth(6));
      await p.waitForTimeout(1600);
      await caption(p, "Your settings", "Focus, journals, buy orders, instant sell");
      await bringUp(p, p.locator(".cc-filters").first(), 80);
      await p.waitForTimeout(500);
      await glide(p, button(p, "Focus"));
      await p.waitForTimeout(1500);
      await bringUp(p, p.locator(".cc-results"), 80);
      await p.waitForTimeout(500);
      await caption(p, "Every craft priced", "Cost, sell price, profit and what sells a day");
      await ring(p, p.locator(".cc-item").first(), 2200);
      await p.waitForTimeout(2200);
      await caption(p, "Open it: the shopping list", "Every material, where it is cheapest, how many");
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(3000);
      await scrollBy(p, 300, 1200);
      await p.waitForTimeout(1600);
    };
  },
  async focus(p) {
    await p.goto(`${BASE}/focus-planner`, { waitUntil: "domcontentloaded" });
    await p.locator(".fh").first().waitFor({ timeout: 60000 });
    await tidy(p);
    await p.waitForTimeout(1500);
    return async () => {
      await caption(p, "Type your focus", "Get the day's plan: what to craft, where, how many");
      await p.waitForTimeout(1200);
      const focus = p.locator(".fp-focus input").first();
      await glide(p, focus);
      await focus.fill("");
      await focus.pressSequentially("30000", { delay: 160 });
      await p.waitForTimeout(900);
      await ring(p, p.locator(".fh").first(), 2600);
      await caption(p, "Silver from today's focus", "Every craft ranked by silver per focus point");
      await p.waitForTimeout(2600);
      await bringUp(p, p.locator(".cc-results").first(), 80);
      await p.waitForTimeout(500);
      await caption(p, "Today's plan", "Never more than the city sells a day");
      await ring(p, p.locator(".cc-results").first(), 2400);
      await p.waitForTimeout(2400);
      await caption(p, "Open a craft", "Materials, focus cost and profit, with your specs");
      await glide(p, p.locator(".cc-item button.cc-row").first());
      await p.waitForTimeout(2600);
      await scrollBy(p, 420, 1400);
      await p.waitForTimeout(1600);
    };
  }
};

async function record(browser, key) {
  // the picture: the tool as it opens (the guild: its biggest fight)
  const guest = key === "guild";
  const still = await demoContext(browser, { premium: !guest });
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
  const ctx = await demoContext(browser, { video: true, premium: !guest });
  const t0 = Date.now();
  const p = await ctx.newPage();
  const run = await SCENES[key](p);
  await park(p);
  const start = (Date.now() - t0) / 1000;
  await run();
  const video = p.video();
  await ctx.close();
  const webm = await video.path();
  encodeClip(webm, start, path.join(CLIPS, `${key}.mp4`), path.join(CLIPS, `${key}.webp`));
  rmSync(webm, { force: true });
  console.log(`${key}: done (clip from ${start.toFixed(1)} s)`);
}

mkdirSync(TMP, { recursive: true });
mkdirSync(PICS, { recursive: true });
mkdirSync(CLIPS, { recursive: true });
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
for (const key of keys) {
  try {
    await record(browser, key);
  } catch (err) {
    console.error(`${key}: failed:`, err instanceof Error ? err.message.split("\n")[0] : err);
  }
}
await browser.close();
