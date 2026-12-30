// Guide clip scenes (record-guide-demos.mjs): the guild tools, one clip per guide (the overview and
// each tab), in the three steps of its guide; still(n, what, width) takes the picture of step n. Real guilds through the dev server (Albion's killboard): the week's top guild for the
// fight tabs, and for activity and the Discord report a guild that is marked on the live site, so the
// fame gained per member is real (its guild data comes from blackmarketreader.com, read only).
// What needs a signed-in player (mark, regear ticks, bank log, splits, webhook) runs on the made-up
// session of demoContext, with the guild API's answers for it given here: nothing is saved anywhere.
import { dailyReport, helloMessage } from "../../../api/_lib/guildDiscord.js";
import { BASE, biggestFight, button, caption, glide, hideEmbed, reportReady, say, scrollTo, showEmbed, tidy, typeInto } from "../demoKit.mjs";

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

const wait = (p, ms) => p.waitForTimeout(ms);
const guildUrl = (g, tab) => `${BASE}/guild/${g.region}/${g.slug}/${tab}`;
/** Opens a tab of a guild's page and waits for what the clip starts with. */
async function openTab(p, g, tab, ready, nth = 0) {
  await p.goto(guildUrl(g, tab), { waitUntil: "domcontentloaded" });
  await p.locator(ready).nth(nth).waitFor({ timeout: 120000 });
  await tidy(p);
  await wait(p, 1500);
}

export const GUILD_SCENES = {
  guild: {
    premium: true,
    async open(p) {
      await setup(p, { signedIn: true, tracked: true });
      await p.goto(`${BASE}/guild`, { waitUntil: "domcontentloaded" });
      await p.locator(".gd-search input").first().waitFor({ timeout: 60000 });
      await p.locator(".bn-row li").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1200);
      return async (still) => {
        await caption(p, "Type in the name of your guild", "And pick your server", 1);
        await wait(p, 700);
        await typeInto(p, p.locator(".gd-search input").first(), TRACKED.search, 160);
        const hit = p.locator(".gd-hit", { hasText: TRACKED.name }).first();
        await hit.waitFor({ timeout: 30000 });
        await wait(p, 1000);
        await still(1, p.locator(".gd-search").first());
        await caption(p, "Click it", "", 1);
        await glide(p, hit);
        await guildReady(p);
        await tidy(p);
        await wait(p, 1300);
        const star = p.getByRole("button", { name: "☆ Mark", exact: true });
        await caption(p, "Mark it", "Now the site watches it every day (you need to be signed in)", 2);
        await still(2, star);
        await glide(p, star);
        await p.getByRole("button", { name: "★ Marked", exact: true }).waitFor({ timeout: 15000 });
        await wait(p, 1800);
        await say(p, 3, "The first page: how your guild is doing", "Who plays, who went quiet, the last fights", p.locator(".gd-stats").first(), 3000);
        const tabs = [
          ["Activity", "Who plays?"],
          ["Killboard", "Who killed whom?"],
          ["Battles", "How did the fight go?"],
          ["Attendance", "Who comes along?"],
          ["Regear", "Who gets new gear?"],
          ["Bank log", "Who took what out?"],
          ["Discord", "The news every morning"]
        ];
        await still(3, p.locator(".gd-tab").first().locator("xpath=.."), 1000);
        for (const [label, title] of tabs) {
          await caption(p, title, label, 3);
          await glide(p, p.locator(".gd-tab", { hasText: label }).first(), { click: false });
          await wait(p, 1100);
        }
      };
    }
  },

  "guild-activity": {
    async open(p) {
      await setup(p, { tracked: true });
      await openTab(p, TRACKED, "activity", ".gd-members .gd-member");
      return async (still) => {
        const stats = p.locator(".gd-stats").first();
        await say(p, 1, "How many still play?", "Quiet: gone 3 to 13 days. Inactive: 14 days or more", stats, 3200);
        await still(1, stats, 1000);
        await scrollTo(p, p.locator(".gd-members").first(), 90, 1000);
        await caption(p, "Show only who stopped", "Click Inactive", 2);
        await glide(p, chip(p, "Inactive"));
        await wait(p, 1600);
        const copy = p.getByRole("button", { name: /Copy inactive list/ }).first();
        await still(2, copy, 1000);
        await caption(p, "Copy the names", "Ready to paste into Discord", 2);
        await glide(p, copy);
        await wait(p, 1800);
        await caption(p, "Click a member", "What they do and when they last fought", 3);
        await glide(p, chip(p, "All"));
        await wait(p, 600);
        await glide(p, p.locator(".gd-members .gd-row-button").first());
        await wait(p, 800);
        const open = p.locator(".gd-member.is-open").first();
        await scrollTo(p, open, 130, 900);
        await say(p, 3, "Fighting, gathering, crafting", "Where the fame comes from", open.locator(".gd-details").first(), 3400);
        await still(3, open, 1000);
      };
    }
  },

  "guild-killboard": {
    async open(p) {
      const g = await topGuild();
      await setup(p);
      await openTab(p, g, "killboard", ".gd-kill");
      return async (still) => {
        const stats = p.locator(".gd-stats").first();
        await say(p, 1, "Won or lost?", "Kills and deaths, and the silver behind them", stats, 3000);
        await still(1, stats, 1000);
        await scrollTo(p, p.locator(".gd-kills").first(), 230, 1000);
        await caption(p, "Show the big ones first", "Click Most valuable", 2);
        await glide(p, chip(p, "Most valuable"));
        await wait(p, 1500);
        const kill = p.locator(".gd-kill").first();
        await say(p, 2, "Green: yours won. Red: yours died", "In the middle: what it was worth", kill, 2800);
        await still(2, kill, 1000);
        await caption(p, "Click a line", "", 3);
        await glide(p, p.locator(".gd-kill-row").first());
        await wait(p, 900);
        await scrollTo(p, kill, 120, 900);
        await say(p, 3, "What both were wearing", "Every piece with its value, and who helped", p.locator(".gd-kill-detail").first(), 3800);
        await still(3, p.locator(".gd-kill-detail").first(), 1000);
      };
    }
  },

  "guild-battles": {
    async open(p) {
      const g = await topGuild();
      await setup(p);
      await openTab(p, g, "battles", ".gd-battles .gd-row-link");
      // the report loads once before the clip (Albion's killboard takes a while): the clip opens it at once
      await (await biggestFight(p)).click();
      await reportReady(p);
      await p.goBack();
      await p.locator(".gd-battles .gd-row-link").first().waitFor({ timeout: 60000 });
      await p.evaluate(() => scrollTo(0, 0));
      await tidy(p);
      await wait(p, 1500);
      return async (still) => {
        await scrollTo(p, p.locator(".gd-battles").first(), 170, 900);
        await caption(p, "Only the big fights?", "Click 20+ players", 1);
        await glide(p, chip(p, "20+ players"));
        await wait(p, 1500);
        const fight = await biggestFight(p);
        await say(p, 1, "Click the one you want", "", fight, 2000);
        await still(1, fight, 1000);
        await glide(p, fight);
        await reportReady(p);
        await tidy(p);
        await wait(p, 900);
        const sides = p.locator(".gd-fought").first();
        await scrollTo(p, sides, 90, 1000);
        await say(p, 2, "Who fought whom", "Guilds of one alliance stand together, yours is marked", sides, 3400);
        await still(2, sides, 1000);
        const best = p.locator(".gd-best").first();
        if (await best.count()) {
          await scrollTo(p, best, 160, 1000);
          await say(p, 3, "The best players", "Kills, damage and healing, both sides", best, 3200);
          await still(3, best, 1000);
        }
        await scrollTo(p, p.locator(".gd-players").first(), 90, 1100);
        await say(p, 3, "And everybody else", "Click a heading to sort", p.locator(".gd-players").first(), 2600);
      };
    }
  },

  "guild-attendance": {
    async open(p) {
      const g = await topGuild();
      await setup(p);
      await openTab(p, g, "attendance", ".gd-attendance .gd-row", 2);
      return async (still) => {
        const stats = p.locator(".gd-stats").first();
        await say(p, 1, "How many come along?", "Fights, members who were in some, members in none", stats, 3000);
        await still(1, stats, 1000);
        await caption(p, "Which fights count?", "Pick the days, then how big the fight must be", 2);
        await glide(p, chip(p, "24 hours"));
        await wait(p, 1200);
        await glide(p, chip(p, "7 days"));
        await wait(p, 900);
        const size = p.locator("select[aria-label='Count fights with']").first();
        await glide(p, size, { click: false });
        await size.selectOption("20");
        await wait(p, 1500);
        await still(2, size, 900);
        const copy = p.getByRole("button", { name: /Copy who was in none/ }).first();
        await caption(p, "Copy who never came", "One click, then paste it to your officers", 3);
        await glide(p, copy);
        await wait(p, 1700);
        await still(3, copy, 900);
        const list = p.locator(".gd-attendance").last();
        await scrollTo(p, list, 90, 1100);
        await say(p, 3, "Everybody in one list", "In how many fights, and how many percent that is", list, 3400);
      };
    }
  },

  "guild-regear": {
    premium: true,
    async open(p) {
      const g = await topGuild();
      await setup(p, { signedIn: true });
      await openTab(p, g, "regear", ".gd-fight-chip");
      await p.locator(".gd-regear .gd-row-click").first().waitFor({ timeout: 120000 });
      // the fight with the most deaths (the longest list) loads once before the clip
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
      await wait(p, 1500);
      return async (still) => {
        const picker = p.locator(".gd-fight-pick").first();
        await scrollTo(p, picker, 200, 900);
        await caption(p, "Which fight was it?", "20+ players shows the big ones", 1);
        await glide(p, chip(p, "20+ players"));
        await wait(p, 1000);
        await glide(p, await most());
        await p.locator(".gd-regear .gd-row-click").first().waitFor({ timeout: 120000 });
        await wait(p, 1500);
        await still(1, picker, 1000);
        await scrollTo(p, p.locator(".gd-regear").first(), 90, 1000);
        await say(p, 2, "Everybody who died", "And what their gear was worth", p.locator(".gd-regear").first(), 3000);
        await caption(p, "Click a line", "Every piece of the gear", 2);
        await glide(p, p.locator(".gd-regear .gd-row-click").first(), { fx: 0.5 });
        await wait(p, 2600);
        await glide(p, p.locator(".gd-regear .gd-row-click").first(), { fx: 0.5 });
        await wait(p, 500);
        await caption(p, "Paid? Tick the box", "So nobody is paid twice", 2);
        for (const i of [0, 1, 2]) {
          await glide(p, p.locator(".gd-regear-paid input").nth(i), { fx: 0.5 });
          await wait(p, 450);
        }
        await still(2, p.locator(".gd-regear").first(), 1000);
        const shop = p.locator(".gd-shopping").first();
        await scrollTo(p, shop, 90, 1300);
        await say(p, 3, "Your shopping list", "Everything that is still missing, added up", shop, 3400);
        await still(3, shop, 1000);
      };
    }
  },

  "guild-bank": {
    premium: true,
    async open(p) {
      const g = await topGuild();
      await setup(p, { signedIn: true });
      await openTab(p, g, "bank", ".gd-bank-paste textarea");
      return async (still) => {
        const paste = p.locator(".gd-bank-paste").first();
        await scrollTo(p, paste, 200, 900);
        await say(p, 1, "Copy the log in the game", "Guild chest, Log, Copy. Then paste it here", paste, 3000);
        const box = p.locator(".gd-bank-paste textarea").first();
        await glide(p, box);
        await box.fill(chestLog());
        await wait(p, 900);
        await still(1, paste, 900);
        await glide(p, button(p, "Add log"));
        await p.locator(".gd-bank .gd-row-button").first().waitFor({ timeout: 30000 });
        await wait(p, 1300);
        await scrollTo(p, p.locator(".gd-stats").first(), 90, 900);
        await say(p, 1, "Who put in, who took out", "For every player, in silver", p.locator(".gd-stats").first(), 2600);
        await scrollTo(p, p.locator(".gd-split-new").first(), 90, 1200);
        await say(p, 2, "Share the loot of a run", "The site found the runs. Tick yours", p.locator(".gd-split-runs").first(), 2600);
        const runs = p.locator(".gd-split-run");
        if ((await runs.count()) > 1) await glide(p, runs.nth(1));
        await wait(p, 1000);
        await still(2, p.locator(".gd-split-runs").first(), 1000);
        await caption(p, "What does the guild keep?", "Here 10%", 2);
        await scrollTo(p, p.locator(".gd-split-sum").first(), 380, 1000);
        await glide(p, p.locator(".gd-split-cut input").first());
        await p.keyboard.press("Control+A");
        await p.keyboard.type("10", { delay: 220 });
        await wait(p, 1500);
        await caption(p, "Save it", "", 2);
        await glide(p, p.locator(".gd-split-save button").first());
        await p.locator(".gd-splits .gd-row-button").first().waitFor({ timeout: 20000 });
        await wait(p, 700);
        if (!(await p.locator(".gd-split-pay").count())) await glide(p, p.locator(".gd-splits .gd-row-button").first());
        await scrollTo(p, p.locator(".gd-splits").first(), 90, 1000);
        await caption(p, "Handed over? Tick it", "You always see who still gets silver", 3);
        for (const i of [0, 1, 2]) {
          await glide(p, p.locator(".gd-split-pay input[type=checkbox]").nth(i), { fx: 0.5 });
          await wait(p, 450);
        }
        await still(3, p.locator(".gd-splits").first(), 1000);
        await wait(p, 2200);
      };
    }
  },

  "guild-discord": {
    premium: true,
    async open(p) {
      await setup(p, { signedIn: true, tracked: true });
      const data = await (await fetch(`${LIVE}/api/guild/guild?region=${TRACKED.region}&slug=${TRACKED.slug}`)).json();
      await p.goto(guildUrl(TRACKED, "discord"), { waitUntil: "domcontentloaded" });
      await guildReady(p);
      const star = p.getByRole("button", { name: "☆ Mark", exact: true });
      await star.waitFor({ timeout: 30000 });
      await tidy(p);
      await wait(p, 1200);
      return async (still) => {
        await caption(p, "Mark your guild first", "The news will be about this guild", 1);
        await wait(p, 900);
        await still(1, star);
        await glide(p, star);
        const input = p.locator(".gd-discord-input").first();
        await input.waitFor({ timeout: 15000 });
        await wait(p, 1200);
        const how = p.locator(".gd-discord").nth(1);
        await say(p, 2, "Now make an address in Discord", "Server settings, Integrations, Webhooks, New, Copy URL", how, 4200);
        await still(2, how, 1000);
        await caption(p, "Paste it and press Connect", "", 3);
        // pasted, as it comes from Discord (made up: the answer to Connect is given here)
        await glide(p, input);
        await input.fill("https://discord.com/api/webhooks/1234567890123456789/this-is-only-an-example");
        await wait(p, 900);
        await still(3, input, 900);
        await glide(p, button(p, "Connect"));
        await wait(p, 1500);
        await caption(p, "This comes right away", "So you know it works", 3);
        await showEmbed(p, helloMessage(data.guild).embeds[0], { width: 520 });
        await wait(p, 3000);
        await hideEmbed(p);
        await caption(p, "And this every morning", "Joined, left, fights, top fame", 3);
        const now = new Date();
        const since = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
        const report = dailyReport(data, since, now).embeds[0];
        // showEmbed draws "#" and "###" headings; Discord's "##" sits between them
        await showEmbed(p, { ...report, description: report.description.replace(/^## /gm, "### ") });
        await wait(p, 4600);
      };
    }
  }
};
