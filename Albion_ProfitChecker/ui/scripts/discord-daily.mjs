// Daily Discord post per server (EU, US, Asia): today's crafting bonus, the gold price with its buy
// signal, the best Black Market crafts with the bonus and the weekly event, in one message that
// pings the region role. Runs once a day from .github/workflows/discord-daily.yml.
//
// The game rolls the new bonus at the server's daily reset (regions.js resetHour: 10:00 UTC for
// Europe and America, 23:00 UTC for Asia), but AODP only publishes it once players have reported
// it. So the job starts once and waits here: every POLL_MINUTES it checks the regions that are
// still missing, posts each one as soon as its new bonus is in and stops when all are done.
// DEADLINE_HOURS after the reset it posts what it has (gold, "bonus not reported yet").
//
// The site's own maths is reused (festivities, gold stats, BM crafter rows) through Vite's SSR
// loader, so the numbers match what the tools show. The message shows them as three pictures
// (scripts/daily-card.mjs, rendered with Playwright) with link buttons; if the pictures cannot be
// made it posts the text layout (buildMessage) instead. The job needs the Playwright browser.
//
//   node scripts/discord-daily.mjs            post for Europe and America (needs DISCORD_WEBHOOK_EU / _US)
//   node scripts/discord-daily.mjs --dry-run  print the messages and save the pictures to the temp
//                                             folder (bmr-daily-preview), post nothing, do not wait
//   --region eu|us|asia|both                  only that server (both: Europe and America); Asia runs
//                                             on its own after its 23:00 UTC reset (DISCORD_WEBHOOK_ASIA;
//                                             without it Asia is skipped, see dailyTargets)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { dailyTargets, lastDailyReset, nextDailyReset } from "../api/_lib/discordData.js";
import { craftsHtml, goldHtml, renderPictures, silver, todayHtml } from "./daily-card.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://blackmarketreader.com";
const USER_AGENT = "BlackmarketReader/1.0 (+https://blackmarketreader.com)";
const POLL_MINUTES = 30;
const DEADLINE_HOURS = 6;
const TOP_CRAFTS = 3;
// BM Crafter defaults, as a new visitor sees them.
const BM_SETTINGS = { craftCity: "Lymhurst", returnRatePercent: 15.25, usageFeePer100: 1500, minSold: 1, premium: true };

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const onlyRegion = args.includes("--region") ? args[args.indexOf("--region") + 1] : null;

// the servers of this run, with their webhook and role (env); fails on an unknown --region
const plan = dailyTargets(onlyRegion, process.env);
const REGIONS = Object.fromEntries(plan.targets.map((t) => [t.id, t]));

// deriveRows imports the shared barrel, which also pulls in the site's UI (router, auth). Point it
// at the two plain modules it actually uses instead.
const SHARED_SHIM = "\0discord-shared";
const sharedShim = {
  name: "discord-shared-shim",
  enforce: "pre",
  resolveId: (source, importer) => (source === "../../../shared" && importer?.includes("bm-crafter") ? SHARED_SHIM : null),
  load: (id) =>
    id === SHARED_SHIM ? 'export * from "/src/shared/albion/festivities.ts"; export * from "/src/shared/journals/useJournals.ts";' : null
};
const vite = await createServer({
  root: ROOT,
  logLevel: "error",
  configFile: false,
  plugins: [sharedShim],
  // the site's alias (vite.config.ts is not loaded here)
  resolve: { alias: { "@shared": path.join(ROOT, "src/shared") } },
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom"
});
const load = (file) => vite.ssrLoadModule(file);
const fest = await load("/src/shared/albion/festivities.ts");
const gold = await load("/src/features/gold-tracker/goldStats.ts");
const fmt = await load("/src/features/gold-tracker/format.ts");
const bmData = await load("/src/features/bm-crafter/data/normalizers.ts");
const bmRows = await load("/src/features/bm-crafter/hooks/deriveRows.ts");
const bmDomain = await load("/src/features/bm-crafter/domain/calculations.ts");
const marketTax = await load("/src/shared/albion/marketTax.ts");

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

const readData = (file) => JSON.parse(readFileSync(path.join(ROOT, "public", file), "utf8"));

/** The server's latest daily reset at or before `now` (10:00 UTC for Europe and America, 23:00 for Asia). */
const lastReset = (region, now) => lastDailyReset(now, REGIONS[region].resetHour);
/** When the server's post goes out with what it has, bonus or not. */
const deadlineOf = (region, now) => lastReset(region, now) + DEADLINE_HOURS * 3600 * 1000;
/**
 * The day a post is about: the calendar day (UTC) most of the game day falls on. The same as
 * `now` for Europe and America; for Asia, whose day starts at 23:00 UTC, the day after.
 */
const gameDay = (region, now) => lastReset(region, now) + 12 * 3600 * 1000;

/** Today's bonuses, or null while AODP still has yesterday's (or nothing). */
async function todaysBonuses(region, now) {
  const snapshot = await getJson(`${SITE}/api/aodp/festivities?region=${region}`);
  const bonuses = fest.activeCraftBonuses(snapshot, now).filter((bonus) => {
    const event = snapshot.events.find((e) => e.kind === 2 && e.name === bonus.name);
    return event && Date.parse(event.start) >= lastReset(region, now);
  });
  const weekly = fest.weeklyEvents(snapshot, now);
  return {
    bonuses: bonuses.length ? bonuses : null,
    weekly: weekly.filter((e) => e.active),
    next: weekly.filter((e) => !e.active && Date.parse(e.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0] ?? null
  };
}

async function goldSummary(region) {
  const { points } = await getJson(`${SITE}/api/aodp/gold?region=${region}`);
  if (!points?.length) return null;
  const price = points[points.length - 1][1];
  const month = gold.pointsInRange(points, 30 * gold.DAY);
  const stats = gold.rangeStats(month);
  const position = gold.pricePosition(month, price);
  const day = gold.changeOver(points, gold.DAY);
  return { price, stats, position, day, isLow: !!stats && price <= stats.low, points: month.map((p) => p[1]) };
}

function bestCrafts(region, bonuses) {
  const bundle = {
    region,
    market: bmData.normalizeMarketPayload(readData(`data/bm-crafter-${region}.json`), region),
    materials: bmData.normalizePricePayload(readData(`data/materials-${region}.json`), region),
    cityMaterials: bmData.normalizeCityMaterialsPayload(readData(`data/materials-cities-${region}.json`)),
    artefacts: bmData.normalizePricePayload(readData(`data/artefacts-${region}.json`), region),
    recipes: bmData.normalizeRecipesPayload(readData("items-categorized-crafting.json"))
  };
  return bmRows
    .deriveBmCrafterRows(bundle, {
      selectedTiers: [],
      selectedEnchants: [],
      minSold: BM_SETTINGS.minSold,
      searchTerm: "",
      returnRate: bmDomain.returnRatePercentToDecimal(BM_SETTINGS.returnRatePercent),
      sortByDailyTop: false,
      showOnlyProfitable: true,
      nonArtefactOnly: false,
      craftCity: BM_SETTINGS.craftCity,
      usageFeePer100: BM_SETTINGS.usageFeePer100,
      salesTaxRate: marketTax.salesTaxRate(BM_SETTINGS.premium),
      dailyBonus: { bonuses, onlyBonusItems: true }
    })
    .slice(0, TOP_CRAFTS);
}

const REFINING = new Set(["fiber", "wood", "rock", "ore", "hide"]);
const CONSUMABLES = new Set(["food", "potion"]);

/** The Crafting Calculator set up like the BM Crafter opens it: Black Market, its craft city, this server. */
function calculatorLink(region, itemId, tier, enchant) {
  const params = new URLSearchParams({ item: itemId, sell: "bm", craftCity: BM_SETTINGS.craftCity, region });
  if (tier) params.set("tier", String(tier));
  if (tier) params.set("enchant", String(enchant ?? 0));
  return `${SITE}/crafting-calculator?${params}`;
}

/** The tool where the player cashes in this bonus. */
function toolLink(region, bonus) {
  if (REFINING.has(bonus.category)) return `${SITE}/refining-calculator`;
  if (CONSUMABLES.has(bonus.category)) return `${SITE}/food-potion-crafter`;
  const item = fest.craftItemFor(bonus.category);
  return item ? calculatorLink(region, item) : `${SITE}/bm-crafter`;
}

const unix = (ms) => Math.floor(ms / 1000);
const tierLabel = (row) => (row.tier ? `T${row.tier}${row.enchant ? `.${row.enchant}` : ""} ` : "");
const itemImage = (itemId) => `https://render.albiononline.com/v1/item/${encodeURIComponent(itemId)}.png?size=128`;
const compact = (value) =>
  Math.abs(value) >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : Math.abs(value) >= 1e3 ? `${(value / 1e3).toFixed(1)}k` : String(Math.round(value));
const MEDALS = ["🥇", "🥈", "🥉"];
const VERDICT = {
  cheap: { icon: "🟢", text: "Good time to buy" },
  fair: { icon: "🟡", text: "Fair price" },
  expensive: { icon: "🔴", text: "Good time to sell" }
};

/** Where today's price sits between the 30-day low and high, as a 12-step bar. */
function priceBar(goldInfo) {
  const steps = 12;
  const at = Math.min(steps - 1, Math.max(0, Math.round(((goldInfo.position?.position ?? 50) / 100) * (steps - 1))));
  const marker = VERDICT[goldInfo.position?.verdict]?.icon ?? "⚪";
  return Array.from({ length: steps }, (_, i) => (i === at ? marker : "▬")).join("");
}

// Discord "Components V2" layout: one card (container) with headings, dividers and an item picture
// next to every bonus and craft. Webhooks may send it because they belong to the bot.
const V2 = 1 << 15;
const text = (content) => ({ type: 10, content });
const divider = (big = true) => ({ type: 14, divider: true, spacing: big ? 2 : 1 });
const space = () => ({ type: 14, divider: false, spacing: 1 });
const withPicture = (content, picture) =>
  picture ? { type: 9, components: [text(content)], accessory: { type: 11, media: { url: picture } } } : text(content);
const linkButton = (label, emoji, url) => ({ type: 2, style: 5, label, emoji: { name: emoji }, url });

/** A picture for the bonus: the category's item, or its refined resource / consumable. */
const BONUS_PICTURES = { ore: "T6_METALBAR", wood: "T6_PLANKS", fiber: "T6_CLOTH", hide: "T6_LEATHER", rock: "T6_STONEBLOCK", food: "T6_MEAL_STEW", potion: "T6_POTION_HEAL" };
const bonusItem = (bonus) => BONUS_PICTURES[bonus.category] ?? (fest.craftItemFor(bonus.category) ? `T6_${fest.craftItemFor(bonus.category)}` : null);
function bonusPicture(bonus) {
  const item = bonusItem(bonus);
  return item ? itemImage(item) : null;
}

function buildMessage(region, now, bonusInfo, goldInfo, crafts) {
  const cfg = REGIONS[region];
  const date = new Date(gameDay(region, now)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const card = [];

  card.push(text(`-# ${cfg.flag}  DAILY UPDATE · ${cfg.name.toUpperCase()}\n# ${date}`));
  card.push(divider());

  // Crafting bonus: the name opens its calculator.
  card.push(text("## ⚒️  Crafting bonus today"));
  if (bonusInfo.bonuses) {
    for (const b of bonusInfo.bonuses) {
      const rare = b.percent >= 20;
      card.push(
        withPicture(
          `### ${rare ? "🔥" : "✨"} [+${b.percent}% ${b.label}](${toolLink(region, b)})\n${rare ? "**Rare bonus!** " : ""}Every craft in this category returns more resources today.`,
          bonusPicture(b)
        )
      );
    }
    card.push(text(`-# ⏳ Next bonus <t:${unix(nextDailyReset(now, cfg.resetHour))}:R>`));
  } else {
    card.push(text(`Not reported for this server yet.\n-# Check the [Dashboard](${SITE}/dashboard) later.`));
  }

  if (goldInfo) {
    const verdict = VERDICT[goldInfo.position?.verdict];
    // Same wording as the Gold Tracker's "Buy or wait?" panel.
    const share = Math.round(goldInfo.position?.percentile ?? 0);
    const detail = {
      cheap: `cheaper than ${100 - share}% of the last 30 days`,
      expensive: `pricier than ${share}% of the last 30 days`,
      fair: `${share}% of the last 30 days were cheaper`
    }[goldInfo.position?.verdict];
    const day = goldInfo.day ? `${goldInfo.day.pct < 0 ? "📉" : "📈"} ${fmt.formatSignedPct(goldInfo.day.pct)} in 24h` : "";
    card.push(divider());
    card.push(text("## 💰  Gold price"));
    const lines = [`### ${fmt.formatSilver(goldInfo.price)} silver  ${day ? `·  ${day}` : ""}`];
    if (goldInfo.stats) lines.push("", `\`${fmt.formatSilver(goldInfo.stats.low)}\`  ${priceBar(goldInfo)}  \`${fmt.formatSilver(goldInfo.stats.high)}\``, "-# 30-day low  →  30-day high");
    if (goldInfo.isLow) lines.push("", "🚨 **GOLD ALERT: lowest price of the last 30 days!**");
    else if (verdict) lines.push("", `${verdict.icon} **${verdict.text}**, ${detail}`);
    card.push(text(lines.join("\n")));
  }

  if (bonusInfo.bonuses) {
    card.push(divider());
    card.push(text("## 🏆  Top crafts · Black Market"));
    if (crafts.length) {
      crafts.forEach((row, i) => {
        const link = calculatorLink(region, bmDomain.normalizeItemId(row.item.id), row.tier, row.enchant);
        card.push(
          withPicture(
            `### ${MEDALS[i]} [${tierLabel(row)}${row.displayName}](${link})\n**+${Math.round(row.economics.profitPct)}% profit** · ${compact(row.economics.profit)} silver per craft`,
            itemImage(row.item.id)
          )
        );
      });
      card.push(text(`-# Crafted in ${BM_SETTINGS.craftCity} · ${BM_SETTINGS.returnRatePercent}% return rate + today's bonus · sold to the Black Market after ${BM_SETTINGS.premium ? "4% Premium" : "8%"} tax`));
    } else {
      card.push(text(`No Black Market craft over 20% profit with today's bonus.\n-# [Browse all crafts in the BM Crafter](${SITE}/bm-crafter)`));
    }
  }

  if (bonusInfo.weekly.length) {
    card.push(divider());
    card.push(text("## 🎯  Event this week"));
    card.push(text(bonusInfo.weekly.map((e) => `### ${e.title}\n${e.description ? `${e.description}\n` : ""}-# Ends <t:${unix(Date.parse(e.end))}:R>`).join("\n")));
  }

  card.push(divider());
  card.push({
    type: 1,
    components: [
      linkButton("BM Crafter", "🏆", `${SITE}/bm-crafter`),
      linkButton("Calculator", "⚒️", `${SITE}/crafting-calculator`),
      linkButton("Gold Tracker", "💰", `${SITE}/gold-tracker`)
    ]
  });
  card.push(space());
  card.push(text("-# blackmarketreader.com · free Albion Online crafting tools"));

  return {
    username: "Blackmarket Reader",
    flags: V2,
    allowed_mentions: { roles: cfg.role ? [cfg.role] : [] },
    components: [
      ...(cfg.role ? [text(`<@&${cfg.role}> ${cfg.flag} your daily update is here`)] : []),
      { type: 17, accent_color: cfg.color, components: card }
    ]
  };
}

/**
 * The picture layout: the same facts as buildMessage as three pictures (scripts/daily-card.mjs),
 * each with its link buttons below it. Returns the message and the pages to render.
 */
function buildPictureMessage(region, now, bonusInfo, goldInfo, crafts) {
  const cfg = REGIONS[region];
  const card = { name: cfg.name, short: cfg.short, color: `#${cfg.color.toString(16).padStart(6, "0")}` };
  const media = (file, description) => ({ type: 12, items: [{ media: { url: `attachment://${file}` }, description }] });
  const pages = {};
  const parts = [];

  const bonuses = bonusInfo.bonuses ?? [];
  pages[`${region}-today.png`] = todayHtml({
    now: gameDay(region, now),
    region: card,
    bonuses: bonuses.map((b) => ({ percent: b.percent, label: b.label, item: bonusItem(b) })),
    event: bonusInfo.weekly[0] ?? null,
    nextEvent: bonusInfo.next
  });
  const eventText = bonusInfo.weekly[0] ? ` Event this week: ${bonusInfo.weekly[0].title}.` : "";
  parts.push(media(`${region}-today.png`, `${bonuses.length ? `Crafting bonus today: ${bonuses.map((b) => `+${b.percent}% ${b.label}`).join(", ")}.` : "Crafting bonus not reported yet."}${eventText}`));
  if (bonuses.length) parts.push({ type: 1, components: bonuses.slice(0, 5).map((b) => linkButton(`Craft ${b.label}`.slice(0, 80), "⚒️", toolLink(region, b))) });
  else parts.push(text(`-# Check the [Dashboard](${SITE}/dashboard) later for today's bonus.`));

  if (bonuses.length && crafts.length) {
    pages[`${region}-crafts.png`] = craftsHtml({
      now,
      crafts: crafts.map((row) => {
        const e = row.economics;
        return { name: row.displayName, tier: row.tier, enchant: row.enchant, item: row.item.id, cost: e.craftCost + e.stationFee, sell: e.craftCost + e.stationFee + e.salesTax + e.profit, profit: e.profit, profitPct: e.profitPct, sold: Number(row.item.sold) };
      }),
      note: `Crafted in ${BM_SETTINGS.craftCity} · ${BM_SETTINGS.returnRatePercent}% return rate + bonus · after ${BM_SETTINGS.premium ? "4% Premium" : "8%"} tax`
    });
    parts.push(media(`${region}-crafts.png`, `Top Black Market crafts: ${crafts.map((r) => `${tierLabel(r)}${r.displayName} +${Math.round(r.economics.profitPct)}%`).join(", ")}.`));
    parts.push({
      type: 1,
      components: crafts.map((row, i) => linkButton(`${tierLabel(row)}${row.displayName}`.slice(0, 80), MEDALS[i], calculatorLink(region, bmDomain.normalizeItemId(row.item.id), row.tier, row.enchant)))
    });
  } else if (bonuses.length) {
    parts.push(text(`No Black Market craft over 20% profit with today's bonus.\n-# [Browse all crafts in the BM Crafter](${SITE}/bm-crafter)`));
  }

  if (goldInfo?.stats && goldInfo.points.length > 1) {
    pages[`${region}-gold.png`] = goldHtml({
      region: card,
      gold: {
        price: goldInfo.price,
        dayPct: goldInfo.day?.pct ?? NaN,
        low: goldInfo.stats.low,
        high: goldInfo.stats.high,
        avg: goldInfo.stats.avg,
        position: goldInfo.position?.position,
        percentile: goldInfo.position?.percentile,
        verdict: goldInfo.position?.verdict,
        isLow: goldInfo.isLow,
        points: goldInfo.points
      }
    });
    parts.push(media(`${region}-gold.png`, `Gold price ${silver(goldInfo.price)} silver, 30-day low ${silver(goldInfo.stats.low)}, high ${silver(goldInfo.stats.high)}.`));
  }
  parts.push({ type: 1, components: [linkButton("Gold Tracker", "💰", `${SITE}/gold-tracker`), linkButton("All BM crafts", "🏆", `${SITE}/bm-crafter`)] });
  parts.push(text("-# blackmarketreader.com · free Albion Online crafting tools"));

  // the line above the card is what a phone notification shows
  const headline = [...bonuses.map((b) => `+${b.percent}% ${b.label}`), ...(goldInfo ? [`Gold ${silver(goldInfo.price)}`] : [])].join(" · ");
  const files = Object.keys(pages);
  return {
    pages,
    message: {
      username: "Blackmarket Reader",
      flags: V2,
      allowed_mentions: { roles: cfg.role ? [cfg.role] : [] },
      attachments: files.map((filename, id) => ({ id, filename })),
      components: [text(`${cfg.role ? `<@&${cfg.role}> ` : ""}${cfg.flag} **Daily update · ${cfg.name}**${headline ? ` · ${headline}` : ""}`), { type: 17, accent_color: cfg.color, components: parts }]
    }
  };
}

async function post(region, message, pictures = {}) {
  const url = `${REGIONS[region].webhook}?wait=true&with_components=true`;
  const names = Object.keys(pictures);
  let body;
  let headers = {};
  if (names.length) {
    body = new FormData();
    body.append("payload_json", JSON.stringify(message));
    names.forEach((name, i) => body.append(`files[${i}]`, new Blob([pictures[name]], { type: "image/png" }), name));
  } else {
    body = JSON.stringify(message);
    headers = { "Content-Type": "application/json" };
  }
  const res = await fetch(url, { method: "POST", headers, body });
  if (!res.ok) throw new Error(`Discord ${region}: HTTP ${res.status} ${await res.text()}`);
}

async function publish(region, now, bonusInfo) {
  const goldInfo = await goldSummary(region).catch((error) => (console.error(`gold ${region}:`, error.message), null));
  const crafts = bonusInfo.bonuses ? bestCrafts(region, bonusInfo.bonuses) : [];
  // the picture layout; if the pictures cannot be made, the text layout, so the post never fails for it
  let message;
  let pictures = {};
  try {
    const built = buildPictureMessage(region, now, bonusInfo, goldInfo, crafts);
    pictures = await renderPictures(built.pages);
    message = built.message;
  } catch (error) {
    console.error(`${region}: pictures failed, posting the text layout:`, error.message);
    message = buildMessage(region, now, bonusInfo, goldInfo, crafts);
    pictures = {};
  }
  if (dryRun) {
    const dir = path.join(os.tmpdir(), "bmr-daily-preview");
    mkdirSync(dir, { recursive: true });
    for (const [name, png] of Object.entries(pictures)) writeFileSync(path.join(dir, name), png);
    console.log(`--- ${region} --- pictures in ${dir}: ${Object.keys(pictures).join(", ") || "none"}\n${JSON.stringify(message, null, 2)}`);
  } else await post(region, message, pictures);
  console.log(`${region}: ${dryRun ? "printed" : "posted"} (${bonusInfo.bonuses ? "with" : "without"} bonus, ${Object.keys(pictures).length ? `${Object.keys(pictures).length} pictures` : "text layout"})`);
}

let pending = Object.keys(REGIONS);
if (!dryRun) {
  if (plan.missing.length) throw new Error(`Missing webhook secret for: ${plan.missing.join(", ")}`);
  for (const region of plan.skipped) console.log(`${region}: no DISCORD_WEBHOOK_${REGIONS[region].short} (no Discord channel yet), skipped`);
  pending = pending.filter((region) => !plan.skipped.includes(region));
}

let failed = false;
while (pending.length) {
  const now = Date.now();
  for (const region of [...pending]) {
    const deadline = now >= deadlineOf(region, now);
    try {
      const bonusInfo = await todaysBonuses(region, now);
      if (!bonusInfo.bonuses && !deadline && !dryRun) {
        console.log(`${region}: today's bonus not reported yet`);
        continue;
      }
      await publish(region, now, bonusInfo);
      pending = pending.filter((r) => r !== region);
    } catch (error) {
      console.error(`${region}:`, error.message);
      if (deadline || dryRun) {
        failed = true;
        pending = pending.filter((r) => r !== region);
      }
    }
  }
  if (pending.length) {
    // never sleep past a deadline, so the fallback post happens DEADLINE_HOURS after the reset
    const deadlineAt = Math.min(...pending.map((region) => deadlineOf(region, now)));
    const wait = Math.max(60 * 1000, Math.min(POLL_MINUTES * 60 * 1000, deadlineAt - Date.now()));
    console.log(`waiting ${Math.round(wait / 60000)} min for: ${pending.join(", ")}`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

await vite.close();
process.exit(failed ? 1 : 0);
