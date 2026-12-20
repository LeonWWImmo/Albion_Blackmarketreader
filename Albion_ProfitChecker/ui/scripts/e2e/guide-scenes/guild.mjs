// Guide clip scenes (record-guide-demos.mjs): the guild tools, one clip per guide (the overview and
// each tab). Real guilds through the dev server (Albion's killboard): the week's top guild for the
// fight tabs, and for activity and the Discord report a guild that is marked on the live site, so the
// fame gained per member is real (its guild data comes from blackmarketreader.com, read only).
// What needs a signed-in player (mark, regear ticks, bank log, splits, webhook) runs on the made-up
// session of demoContext, with the guild API's answers for it given here: nothing is saved anywhere.
import { dailyReport, helloMessage } from "../../../api/_lib/guildDiscord.js";
import { BASE, biggestFight, button, caption, glide, hideEmbed, reportReady, ring, scrollBy, scrollTo, showEmbed, tidy, typeInto } from "../demoKit.mjs";

const REGION = process.env.GUILD_REGION || "eu";
const LIVE = "https://blackmarketreader.com";
/** A guild marked on the live site (daily snapshots since 2026-11-17): its activity has fame gained. */
const TRACKED = { region: "eu", slug: "rank-one", name: "Rank One", search: "rank one" };

/** The week's top guild (PICK=<n> for another one): the fight tabs need one with fights. */
async function topGuild() {
  const top = await (await fetch(`${BASE}/api/guild/top?region=${REGION}&range=week`)).json();
  const g = top.guilds[Number(process.env.PICK || 0)];
  return { id: g.id, region: REGION, slug: g.slug, name: g.name };
}

const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

/**
 * The page as a guest (no premium preview: Guild Pro stays hidden in the guides), or signed in on the
 * made-up session with the guild API's signed-in answers kept in memory. `tracked`: the marked guild's
 * data from the live site. Returns the state.
 */
async function setup(p, { signedIn = false, tracked = false } = {}) {
  await p.addInitScript(() => localStorage.removeItem("bmr-premium-preview"));
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  if (tracked) {
    await p.route(new RegExp(`/api/guild/guild\\?.*slug=${TRACKED.slug}`), async (r) => {
      const url = new URL(r.request().url());
      r.fulfill({ response: await r.fetch({ url: `${LIVE}${url.pathname}${url.search}` }) });
    });
  }
  const state = { mine: [], regear: [], paid: [], bank: [], splits: [], hook: null, markable: { slug: TRACKED.slug, name: TRACKED.name } };
  if (!signedIn) return state;
  const body = (r) => JSON.parse(r.request().postData() || "{}");
  const api = (name, answer) => p.route(new RegExp(`/api/guild/${name}(\\?|$)`), (r) => r.fulfill(json(answer(r))));
  await api("mine", () => ({ guilds: state.mine }));
  await api("mark", (r) => {
    const { region, id } = body(r);
    const g = { ...state.markable, region, id, main: true };
    state.mine.push(g);
    return { guild: g };
  });
  await api("unmark", (r) => {
    state.mine = state.mine.filter((g) => g.id !== body(r).id);
    return { unmarked: true };
  });
  await api("regear-fights", () => ({ fights: state.regear }));
  await api("regear-mark", (r) => {
    const { fight, marked: on } = body(r);
    state.regear = state.regear.filter((f) => f.id !== fight.id);
    if (on) state.regear.push({ ...fight, markedAt: new Date().toISOString() });
    return { marked: on };
  });
  await api("regear-paid", () => ({ events: state.paid }));
  await api("regear-pay", (r) => {
    const { event, paid } = body(r);
    state.paid = paid ? [...state.paid, event] : state.paid.filter((e) => e !== event);
    return { paid };
  });
  await api("bank", () => ({ rows: state.bank }));
  await api("bank-save", (r) => {
    state.bank = body(r).rows;
    return { count: state.bank.length };
  });
  await api("splits", () => ({ splits: state.splits }));
  await api("split-save", (r) => {
    const { id, name, data } = body(r);
    const now = new Date().toISOString();
    const old = state.splits.find((s) => s.id === id);
    const split = { id: id ?? `s${state.splits.length + 1}`, name, createdAt: old?.createdAt ?? now, updatedAt: now, data };
    state.splits = [split, ...state.splits.filter((s) => s.id !== split.id)];
    return { split };
  });
  await api("hook", () => ({ hook: state.hook }));
  await api("hook-save", () => {
    state.hook = { name: "guild-report", lastSentOn: null, zvz: false };
    return { hook: state.hook };
  });
  return state;
}

/** Ready: the guild's card and tabs are on the page. */
const guildReady = (p) => p.locator(".gd-head").first().waitFor({ timeout: 90000 });

/** A made-up chest log: two loot runs yesterday evening and a few things taken out after. */
function chestLog() {
  const day = new Date(Date.now() - 86400000);
  const date = `${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCDate()).padStart(2, "0")}/${day.getUTCFullYear()}`;
  const rows = [
    // run 1: a Mists group, 18:02 to 18:24
    ["18:02", "Ann", "Expert's Crossbow", 1, 2, 2],
    ["18:05", "Bo", "Adept's Bag", 0, 1, 4],
    ["18:09", "Cy", "Expert's Cleric Robe", 0, 2, 2],
    ["18:14", "Dee", "Master's Mercenary Jacket", 0, 1, 1],
    ["18:18", "Eli", "Expert's Hunter Hood", 1, 1, 3],
    ["18:24", "Ann", "Adept's Soldier Boots", 0, 1, 5],
    // run 2: a ZvZ loot pile, 21:10 to 21:31, and two players taking something out right after
    ["21:10", "Bo", "Expert's Great Axe", 1, 2, 2],
    ["21:14", "Fyn", "Expert's Fire Staff", 0, 1, 2],
    ["21:19", "Cy", "Master's Knight Helmet", 0, 1, 1],
    ["21:25", "Gus", "Expert's Bloodletter", 0, 2, 1],
    ["21:31", "Fyn", "Adept's Bag", 1, 1, 3],
    ["21:40", "Dee", "Adept's Bag", 0, 1, -2],
    ["21:44", "Eli", "Expert's Fire Staff", 0, 1, -1]
  ];
  return [`"Date"\t"Player"\t"Item"\t"Enchantment"\t"Quality"\t"Amount"`]
    .concat(rows.map(([t, who, item, ench, q, n]) => `"${date} ${t}:00"\t"${who}"\t"${item}"\t"${ench}"\t"${q}"\t"${n}"`))
    .join("\n");
}

const chip = (p, text) => p.locator(".gd-chip", { hasText: text }).first();

export const GUILD_SCENES = {
  // the overview: find a guild, what its page shows, mark it, the tabs
  guild: {
    premium: true,
    async open(p) {
      await setup(p, { signedIn: true, tracked: true });
      await p.goto(`${BASE}/guild`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-search input").first().waitFor({ timeout: 60000 });
      await p.locator(".gd-top-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await p.waitForTimeout(1200);
      return async () => {
        await caption(p, "Find your guild", "Type its name and pick the server · no account needed");
        await ring(p, p.locator(".gd-search").first(), 2000);
        await p.waitForTimeout(600);
        await typeInto(p, p.locator(".gd-search input").first(), TRACKED.search, 170);
        const hit = p.locator(".gd-hit", { hasText: TRACKED.name }).first();
        await hit.waitFor({ timeout: 30000 });
        await p.waitForTimeout(900);
        await caption(p, "Open it", "Every guild of Europe, America and Asia, with its kill fame");
        await glide(p, hit, { click: false });
        await p.waitForTimeout(900);
        await glide(p, hit);
        await guildReady(p);
        await tidy(p);
        await p.waitForTimeout(1200);
        await caption(p, "The guild at a glance", "Alliance, members, kill fame and its last daily snapshot");
        await ring(p, p.locator(".gd-head").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Who plays, who went quiet", "Active, quiet and inactive members, joins and leaves of the week");
        await ring(p, p.locator(".gd-stats").first(), 2600);
        await p.waitForTimeout(2600);
        await scrollTo(p, p.locator(".gd-grid2").first(), 200, 900);
        await caption(p, "What needs you, and the latest fights", "Each fight opens its full report");
        await ring(p, p.locator(".gd-grid2").first(), 2600);
        await p.waitForTimeout(2600);
        await scrollBy(p, -2000, 900);
        await caption(p, "Sign in and mark it", "A daily snapshot: fame gained per member, who joined and who left");
        await glide(p, p.getByRole("button", { name: "☆ Mark", exact: true }));
        await p.getByRole("button", { name: "★ Marked", exact: true }).waitFor({ timeout: 15000 });
        await ring(p, p.locator(".gd-head-actions").first(), 1800);
        await p.waitForTimeout(1900);
        const tabs = [
          ["Activity", "Activity", "Every member, the fame they gained, who went quiet"],
          ["Killboard", "Killboard", "Kills and deaths with the silver of every build"],
          ["Battles", "Battles", "Every fight of 7 days as a full report"],
          ["Attendance", "Attendance", "Who was in how many fights"],
          ["Regear", "Regear", "Every death of a fight, what it costs, who is paid"],
          ["Bank log", "Bank log", "The chest log per player, and loot splits"],
          ["Discord", "Discord report", "Every morning the guild's report in your channel"]
        ];
        for (const [label, title, sub] of tabs) {
          await caption(p, title, sub);
          await glide(p, p.locator(".gd-tab", { hasText: label }).first(), { click: false });
          await p.waitForTimeout(1500);
        }
        await caption(p, "Every tab has its own guide", "Start with Activity");
        await glide(p, p.locator(".gd-tab", { hasText: "Activity" }).first());
        await p.locator(".gd-members").first().waitFor({ timeout: 30000 });
        await tidy(p);
        await p.waitForTimeout(800);
        await scrollTo(p, p.locator(".gd-members").first(), 120, 1200);
        await p.waitForTimeout(2200);
      };
    }
  },

  "guild-activity": {
    async open(p) {
      await setup(p, { tracked: true });
      await p.goto(`${BASE}/guild/${TRACKED.region}/${TRACKED.slug}/activity`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-members .gd-member").first().waitFor({ timeout: 90000 });
      await tidy(p);
      await p.waitForTimeout(1200);
      return async () => {
        await caption(p, "Every member's status", "Active: played in 3 days · quiet: 3 to 13 days · inactive: 14 or more");
        await ring(p, p.locator(".gd-stats").first(), 2800);
        await p.waitForTimeout(2800);
        await scrollTo(p, p.locator(".gd-members").first(), 90, 1100);
        await caption(p, "Fame gained, not only totals", "7 days, 30 days and all time, from the guild's daily snapshot");
        await ring(p, p.locator(".gd-members .gd-row.is-head").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Filter the inactive ones", "Only the members who did not play for 14 days or more");
        await glide(p, chip(p, "Inactive"));
        await p.waitForTimeout(1600);
        await caption(p, "Copy the kick list", "Names and days away, ready for your officer channel");
        await glide(p, p.getByRole("button", { name: /Copy inactive list/ }).first());
        await p.waitForTimeout(1800);
        await caption(p, "Open a member", "Fame by kind, PvE by zone, gathering by resource, last fight");
        await glide(p, chip(p, "All"));
        await p.waitForTimeout(700);
        await glide(p, p.locator(".gd-members .gd-row-button").first());
        await p.waitForTimeout(700);
        await scrollTo(p, p.locator(".gd-member.is-open").first(), 140, 1000);
        await ring(p, p.locator(".gd-member.is-open .gd-details").first(), 3000);
        await p.waitForTimeout(3200);
        await caption(p, "Find anyone by name");
        await scrollTo(p, p.locator(".gd-members").first(), 90, 900);
        const name = (await p.locator(".gd-members .gd-member .gd-who").nth(3).innerText()).split("\n")[0].trim();
        await typeInto(p, p.locator(".gd-members .gd-filter").first(), name.slice(0, 5), 170);
        await p.waitForTimeout(2200);
      };
    }
  },

  "guild-killboard": {
    async open(p) {
      const g = await topGuild();
      await setup(p);
      await p.goto(`${BASE}/guild/${g.region}/${g.slug}/killboard`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-kill").first().waitFor({ timeout: 120000 });
      await tidy(p);
      await p.waitForTimeout(1500);
      return async () => {
        await caption(p, "Kills and deaths at a glance", "With the silver taken and the silver lost, from Albion's killboard");
        await ring(p, p.locator(".gd-stats").first(), 2800);
        await p.waitForTimeout(2800);
        await scrollTo(p, p.locator(".gd-kills").first(), 230, 1000);
        await caption(p, "Every kill, newest first", "Green: a kill of the guild · red: a death · the value in the middle");
        await ring(p, p.locator(".gd-kill").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Only the big ones", "By value, by area, or sorted by the most valuable");
        await glide(p, chip(p, "1m+"));
        await p.waitForTimeout(1200);
        await glide(p, chip(p, "Most valuable"));
        await p.waitForTimeout(1500);
        await caption(p, "Open a kill", "Both builds with the value of every item, the bag, every helper");
        await glide(p, p.locator(".gd-kill-row").first());
        await p.waitForTimeout(800);
        await scrollTo(p, p.locator(".gd-kill").first(), 120, 1000);
        await ring(p, p.locator(".gd-kill-detail").first(), 3200);
        await p.waitForTimeout(3200);
        await scrollBy(p, 450, 1300);
        await p.waitForTimeout(1600);
        await caption(p, "Your deaths too", "What the guild lost, and to whom");
        await scrollTo(p, p.locator(".gd-chips[aria-label='Show']").first(), 160, 900);
        await glide(p, chip(p, "Deaths"));
        await p.waitForTimeout(800);
        await glide(p, chip(p, "Any value"));
        await p.waitForTimeout(1800);
        await ring(p, p.locator(".gd-kill").first(), 2000);
        await p.waitForTimeout(2200);
      };
    }
  },

  "guild-battles": {
    async open(p) {
      const g = await topGuild();
      await setup(p);
      await p.goto(`${BASE}/guild/${g.region}/${g.slug}/battles`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-battles .gd-row-link").first().waitFor({ timeout: 120000 });
      // the report loads once before the clip (Albion's killboard takes a while): the clip opens it at once
      await (await biggestFight(p)).click();
      await reportReady(p);
      await p.goBack();
      await p.locator(".gd-battles .gd-row-link").first().waitFor({ timeout: 60000 });
      await p.evaluate(() => scrollTo(0, 0));
      await tidy(p);
      await p.waitForTimeout(1500);
      return async () => {
        await scrollTo(p, p.locator(".gd-battles").first(), 90, 900);
        await caption(p, "Every fight of 7 days", "The enemy, how many of you, kills and deaths, the result");
        await ring(p, p.locator(".gd-battles").first(), 2800);
        await p.waitForTimeout(2800);
        await caption(p, "Find the big ones", "The size chips keep the ZvZs");
        await glide(p, chip(p, "20+ players"));
        await p.waitForTimeout(1600);
        await caption(p, "Open a fight", "Its full report, right here");
        await glide(p, await biggestFight(p));
        await reportReady(p);
        await tidy(p);
        await p.waitForTimeout(800);
        await scrollTo(p, p.locator(".gd-fought").first(), 90, 1000);
        await caption(p, "Who fought", "An alliance with all its guilds is one side · yours is marked");
        await ring(p, p.locator(".gd-fought").first(), 3000);
        await p.waitForTimeout(3000);
        const best = p.locator(".gd-best").first();
        if (await best.count()) {
          await scrollTo(p, best, 160, 1000);
          await caption(p, "Best players", "Most kills, damage, assists and heal, of both sides");
          await ring(p, best, 2800);
          await p.waitForTimeout(2800);
        }
        await scrollTo(p, p.locator(".gd-players").first(), 90, 1100);
        await caption(p, "Every player", "Kills, deaths, fame, damage, heal · your guild first");
        await ring(p, p.locator(".gd-players").first(), 2400);
        await p.waitForTimeout(2400);
        await caption(p, "Every guild, sorted your way", "By damage, by heal, by kills");
        const pick = p.locator(".gd-players select[aria-label='Guild']").first();
        await glide(p, pick, { click: false });
        await pick.selectOption("all");
        await p.waitForTimeout(900);
        await glide(p, chip(p, "Damage"));
        await p.waitForTimeout(1600);
        await glide(p, chip(p, "Heal assists"));
        await p.waitForTimeout(1600);
        await scrollBy(p, -5000, 1200);
        await caption(p, "Share the report", "It has its own page: post the link in your Discord");
        await ring(p, p.locator(".gd-fight-head .gd-actions-row").first(), 2600);
        await p.waitForTimeout(2800);
      };
    }
  },

  "guild-attendance": {
    async open(p) {
      const g = await topGuild();
      await setup(p);
      await p.goto(`${BASE}/guild/${g.region}/${g.slug}/attendance`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-attendance .gd-row").nth(2).waitFor({ timeout: 120000 });
      await tidy(p);
      await p.waitForTimeout(1500);
      return async () => {
        await caption(p, "Who shows up", "Fights counted, members in them, members in none, us per fight");
        await ring(p, p.locator(".gd-stats").first(), 2800);
        await p.waitForTimeout(2800);
        await caption(p, "Pick the time", "The last 24 hours, 3 days or 7 days");
        await glide(p, chip(p, "24 hours"));
        await p.waitForTimeout(1300);
        await glide(p, chip(p, "7 days"));
        await p.waitForTimeout(1300);
        await caption(p, "Count only the ZvZs", "Fights with at least 10, 20 or 50 players");
        const size = p.locator("select[aria-label='Count fights with']").first();
        await glide(p, size, { click: false });
        await size.selectOption("50");
        await p.waitForTimeout(1200);
        await ring(p, p.locator(".gd-stats").first(), 2000);
        await p.waitForTimeout(2000);
        await caption(p, "Copy who was in none", "A list for your officers");
        await glide(p, p.getByRole("button", { name: /Copy who was in none/ }).first());
        await p.waitForTimeout(1800);
        await scrollTo(p, p.locator(".gd-attendance").last(), 90, 1100);
        await caption(p, "Every member's fights", "How many, the share of all, K/D, fame and the last one");
        await ring(p, p.locator(".gd-attendance .gd-row.is-head").last(), 2600);
        await p.waitForTimeout(2600);
        await scrollBy(p, 420, 1400);
        await p.waitForTimeout(1200);
        await caption(p, "The fights behind it", "Each with its players, kills and deaths, and its report");
        const show = p.locator(".gd-card", { has: p.locator("h2", { hasText: "The fights" }) }).locator("button").first();
        await scrollTo(p, show, 200, 1200);
        await glide(p, show);
        await p.waitForTimeout(900);
        await scrollBy(p, 300, 1000);
        await p.waitForTimeout(2000);
      };
    }
  },

  "guild-regear": {
    premium: true,
    async open(p) {
      const g = await topGuild();
      await setup(p, { signedIn: true });
      await p.goto(`${BASE}/guild/${g.region}/${g.slug}/regear`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-fight-chip").first().waitFor({ timeout: 120000 });
      await p.locator(".gd-regear .gd-row-click").first().waitFor({ timeout: 120000 });
      // the fight with the most deaths (the longest regear list) loads once before the clip, so the
      // clip opens it at once; then back to the newest
      const most = async () => {
        const deaths = (await p.locator(".gd-fight-chip").allInnerTexts()).map((t) => Number(/(\d+) deaths?/.exec(t)?.[1] ?? 0));
        return p.locator(".gd-fight-chip").nth(deaths.indexOf(Math.max(...deaths)));
      };
      await chip(p, "20+ players").click();
      await (await most()).click();
      await p.locator(".gd-regear .gd-row-click").first().waitFor({ timeout: 120000 });
      await p.locator(".gd-fight-chip").first().click();
      await p.locator(".gd-regear .gd-row-click").first().waitFor({ timeout: 120000 });
      await chip(p, "All fights").click();
      await p.evaluate(() => scrollTo(0, 0));
      await tidy(p);
      await p.waitForTimeout(1500);
      return async () => {
        await scrollTo(p, p.locator(".gd-fight-pick").first(), 200, 900);
        await caption(p, "Pick the fight", "The size chips find the ZvZs of the last 7 days");
        await glide(p, chip(p, "20+ players"));
        await p.waitForTimeout(1000);
        await ring(p, p.locator(".gd-fight-pick").first(), 2200);
        await p.waitForTimeout(1000);
        await glide(p, await most());
        await p.locator(".gd-regear .gd-row-click").first().waitFor({ timeout: 120000 });
        await p.waitForTimeout(1400);
        await caption(p, "Mark it", "It stays under ★ Marked, also after the 7 days");
        await glide(p, p.getByRole("button", { name: "☆ Mark this fight" }).first());
        await p.waitForTimeout(700);
        await ring(p, chip(p, "★ Marked"), 1800);
        await p.waitForTimeout(1800);
        await scrollTo(p, p.locator(".gd-regear").first(), 90, 1100);
        await caption(p, "The regear list", "Every death of the guild: gear, item power, killer, value");
        await ring(p, p.locator(".gd-regear").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Count the bag too", "Adds what was in the bag to the value");
        await glide(p, p.locator(".gd-regear .gd-check", { hasText: "Count the bag too" }).first());
        await p.waitForTimeout(1500);
        await caption(p, "Open a death", "Every item with its value, the bag, the fight and the killer");
        await glide(p, p.locator(".gd-regear .gd-row-click").first(), { fx: 0.5 });
        await p.waitForTimeout(800);
        await ring(p, p.locator(".gd-regear-details").first(), 3000);
        await p.waitForTimeout(3000);
        await glide(p, p.locator(".gd-regear .gd-row-click").first(), { fx: 0.5 });
        await p.waitForTimeout(600);
        await caption(p, "Tick who is paid", "Kept in your account: the open list shrinks");
        for (const i of [0, 1, 2]) {
          await glide(p, p.locator(".gd-regear-paid input").nth(i), { fx: 0.5 });
          await p.waitForTimeout(500);
        }
        await p.waitForTimeout(900);
        await caption(p, "Copy and buy", "The open list for your officers, the shopping list of every item");
        await glide(p, p.getByRole("button", { name: /Copy open list/ }).first());
        await p.waitForTimeout(1000);
        await scrollTo(p, p.locator(".gd-shopping").first(), 90, 1400);
        await ring(p, p.locator(".gd-shopping").first(), 2800);
        await p.waitForTimeout(3000);
      };
    }
  },

  "guild-bank": {
    premium: true,
    async open(p) {
      const g = await topGuild();
      await setup(p, { signedIn: true });
      await p.goto(`${BASE}/guild/${g.region}/${g.slug}/bank`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-bank-paste textarea").first().waitFor({ timeout: 90000 });
      await tidy(p);
      await p.waitForTimeout(1200);
      return async () => {
        await scrollTo(p, p.locator(".gd-bank-paste").first(), 200, 900);
        await caption(p, "Copy the chest log in the game", "Open the guild chest → Log → Copy");
        await ring(p, p.locator(".gd-bank-paste").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Paste it here", "Pasting a newer log later adds only the new rows");
        const box = p.locator(".gd-bank-paste textarea").first();
        await glide(p, box);
        await box.fill(chestLog());
        await p.waitForTimeout(900);
        await glide(p, button(p, "Add log"));
        await p.locator(".gd-bank .gd-row-button").first().waitFor({ timeout: 30000 });
        await p.waitForTimeout(1500);
        await scrollTo(p, p.locator(".gd-stats").first(), 90, 1000);
        await caption(p, "Who put in, who took out", "Per player, in silver at today's prices");
        await ring(p, p.locator(".gd-stats").first(), 2200);
        await p.waitForTimeout(2200);
        await glide(p, p.locator(".gd-bank .gd-row-button").first());
        await p.waitForTimeout(700);
        await ring(p, p.locator(".gd-bank .gd-member.is-open").first(), 2400);
        await p.waitForTimeout(2400);
        await scrollTo(p, p.locator(".gd-split-new").first(), 90, 1300);
        await caption(p, "Split a loot run", "Tick the runs: every group of deposits is one");
        await ring(p, p.locator(".gd-split-runs").first(), 2000);
        await p.waitForTimeout(1200);
        const runs = p.locator(".gd-split-run");
        if ((await runs.count()) > 1) await glide(p, runs.nth(1));
        await p.waitForTimeout(1300);
        await caption(p, "Who is in", "Everyone who put loot in · add a player who put nothing in");
        await scrollTo(p, p.locator(".gd-split-people").first(), 200, 1000);
        await ring(p, p.locator(".gd-split-people").first(), 2400);
        await p.waitForTimeout(2400);
        await caption(p, "The loot and the guild's cut", "Every item with its value · each player's share");
        await scrollTo(p, p.locator(".gd-split-sum").first(), 380, 1100);
        // a number field: select what is there and type over it (clearing it puts the 0 back)
        await glide(p, p.locator(".gd-split-cut input").first());
        await p.keyboard.press("Control+A");
        await p.keyboard.type("10", { delay: 220 });
        await p.waitForTimeout(900);
        await ring(p, p.locator(".gd-split-sum").first(), 2400);
        await p.waitForTimeout(2400);
        await caption(p, "Save it", "Kept in your account: only you see it");
        await glide(p, p.locator(".gd-split-save button").first());
        await p.locator(".gd-splits .gd-row-button").first().waitFor({ timeout: 20000 });
        await p.waitForTimeout(800);
        await caption(p, "Tick who got paid", "One box per player, Everyone paid, or copy who is not paid yet");
        if (!(await p.locator(".gd-split-pay").count())) await glide(p, p.locator(".gd-splits .gd-row-button").first());
        await scrollTo(p, p.locator(".gd-splits").first(), 90, 1100);
        for (const i of [0, 1, 2]) {
          await glide(p, p.locator(".gd-split-pay input[type=checkbox]").nth(i), { fx: 0.5 });
          await p.waitForTimeout(450);
        }
        await ring(p, p.locator(".gd-split-open").first(), 2600);
        await p.waitForTimeout(2800);
      };
    }
  },

  "guild-discord": {
    premium: true,
    async open(p) {
      await setup(p, { signedIn: true, tracked: true });
      const data = await (await fetch(`${LIVE}/api/guild/guild?region=${TRACKED.region}&slug=${TRACKED.slug}`)).json();
      await p.goto(`${BASE}/guild/${TRACKED.region}/${TRACKED.slug}/discord`, { waitUntil: "domcontentloaded" });
      await guildReady(p);
      await p.getByRole("button", { name: "☆ Mark", exact: true }).waitFor({ timeout: 30000 });
      await tidy(p);
      await p.waitForTimeout(1200);
      return async () => {
        await caption(p, "Mark your guild", "Signed in: the report is about the guild you marked");
        await ring(p, p.locator(".gd-discord").first(), 2000);
        await p.waitForTimeout(1600);
        await glide(p, p.getByRole("button", { name: "☆ Mark", exact: true }));
        await p.locator(".gd-discord-input").first().waitFor({ timeout: 15000 });
        await p.waitForTimeout(1200);
        await caption(p, "Make a webhook in Discord", "Server settings → Integrations → Webhooks → New Webhook → Copy URL");
        await ring(p, p.locator(".gd-discord").nth(1), 3400);
        await p.waitForTimeout(3400);
        await caption(p, "Paste it and press Connect", "The link stays private: the page only shows its name");
        // pasted, as it comes from Discord (made up: the answer to Connect is given here)
        await glide(p, p.locator(".gd-discord-input").first());
        await p.locator(".gd-discord-input").first().fill("https://discord.com/api/webhooks/1452209931874028554/Qe7kB2xrT9vLm4NcPz8sWdF1yHgU6aJo3iKtRb5");
        await p.waitForTimeout(900);
        await glide(p, button(p, "Connect"));
        await p.waitForTimeout(1200);
        await ring(p, p.locator(".gd-discord-body").first(), 2000);
        await p.waitForTimeout(2000);
        await caption(p, "A first message, right away", "So you see it arrived in the right channel");
        await showEmbed(p, helloMessage(data.guild).embeds[0], { width: 520 });
        await p.waitForTimeout(4200);
        await hideEmbed(p);
        await caption(p, "Then every morning: the report", "03:30 to 04:30 UTC · fights, members, joins and leaves, top fame · no pings");
        const now = new Date();
        const since = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
        const report = dailyReport(data, since, now).embeds[0];
        // showEmbed draws "#" and "###" headings; Discord's "##" sits between them
        await showEmbed(p, { ...report, description: report.description.replace(/^## /gm, "### ") });
        await p.waitForTimeout(6500);
      };
    }
  }
};
