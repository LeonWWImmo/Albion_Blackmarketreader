import fs from "node:fs/promises";
import path from "node:path";
import { islandsAsleep } from "../api/_lib/islandsOpen.js";
import { applyPageMeta, escText } from "../api/_lib/pageMeta.js";

/**
 * Post-build SEO prerender.
 *
 * A Vite SPA serves one index.html for every route, so crawlers see the homepage
 * title + a homepage canonical on every URL — which makes Google consolidate all
 * tool pages into the homepage. This script generates a dedicated dist/<route>/index.html
 * per route with the correct per-route <title>, description, canonical, OG/Twitter tags,
 * SoftwareApplication + BreadcrumbList JSON-LD, and crawler-visible <noscript> content.
 *
 * vercel.json serves these static files directly (filesystem precedence) and falls back
 * to the SPA shell (app.html, app-prices.html, app-guild.html) for the app's other pages. Any other
 * address gets 404.html: the same app, answered with a 404 (scripts/seo.test.mjs keeps the list complete).
 *
 * Run automatically after `vite build` (see package.json build script).
 */

const SITE = "https://blackmarketreader.com";
const OG_IMAGE = `${SITE}/picture/bm-crafter-table.png`;
const distDir = path.join(process.cwd(), "dist");

/**
 * The long-form explainer shown under each tool. Same file the ToolContent React
 * component renders, so the no-JavaScript HTML matches what a visitor sees.
 */
const toolContent = JSON.parse(
  await fs.readFile(path.join(process.cwd(), "src", "shared", "content", "toolContent.json"), "utf8")
);
const contentFile = async (name) => JSON.parse(await fs.readFile(path.join(process.cwd(), "src", "shared", "content", name), "utf8"));
/** the words the guides explain, and what is said when in their clips */
const guideWords = await contentFile("guideWords.json");
const guideClips = await contentFile("guideClips.json");

/** Premium is visible (src/shared/premium/visible.ts): its tools and guides get their pages then too. */
const premiumSwitch = /export const PREMIUM_OPEN = (true|false)\b/.exec(
  await fs.readFile(path.join(process.cwd(), "src", "shared", "premium", "visible.ts"), "utf8")
);
// moved once without this file: the premium pages were then left out in silence
if (!premiumSwitch) throw new Error("PREMIUM_OPEN is no longer in src/shared/premium/visible.ts");
const PREMIUM_OPEN = premiumSwitch[1] === "true";

/** Tool pages with their own share image; the rest use OG_IMAGE. Guides use their tool's. */
const TOOL_OG_IMAGE = {
  "gold-tracker": `${SITE}/picture/gold-tracker-preview.png`,
  "loot-split": `${SITE}/picture/loot-split-preview.png`,
  prices: `${SITE}/picture/price-checker-preview.png`,
};

const TOOL_LINKS = [
  { href: "/dashboard", label: "Blackmarket Flipper" },
  { href: "/bm-crafter", label: "Black Market Crafter" },
  { href: "/crafting-calculator", label: "Crafting Calculator" },
  { href: "/refining-calculator", label: "Refining Calculator" },
  { href: "/food-potion-crafter", label: "Food & Potion Crafter" },
  { href: "/gold-tracker", label: "Gold Tracker" },
  { href: "/loot-split", label: "Loot Split" },
  { href: "/prices", label: "Price Checker" },
  { href: "/guild", label: "Guild Tools" },
  ...(PREMIUM_OPEN
    ? [
        { href: "/city-flipper", label: "City Flipper (Premium)" },
        { href: "/enchant-flipper", label: "Enchant Flipper (Premium)" },
        { href: "/city-crafter", label: "City Crafter (Premium)" },
        { href: "/focus-planner", label: "Focus Planner (Premium)" },
        { href: "/premium", label: "Premium" },
      ]
    : []),
];

/**
 * Items the Price Checker page links to in its no-JavaScript HTML. Crawlers that do not run
 * JavaScript (most AI crawlers) find the 3,700 item pages only through these links and the
 * sitemap; these are the items players look up most. Ids missing from the index are skipped.
 */
const POPULAR_ITEMS = [
  "T4_BAG", "T6_BAG", "T8_BAG", "T4_CAPE", "T4_MOUNT_HORSE", "T5_MOUNT_ARMORED_HORSE", "T4_MOUNT_OX", "T7_MOUNT_OX",
  "T8_MOUNT_MAMMOTH_TRANSPORT", "T6_FARM_HORSE_BABY", "T4_POTION_HEAL", "T6_POTION_HEAL", "T6_MEAL_SANDWICH", "T7_MEAL_OMELETTE",
  "T8_MEAL_STEW", "T4_SKILLBOOK_STANDARD", "T4_ORE", "T4_WOOD", "T4_HIDE", "T4_FIBER", "T4_ROCK", "T4_METALBAR", "T4_PLANKS",
  "T4_LEATHER", "T4_CLOTH", "T4_STONEBLOCK", "T4_ESSENCE", "T5_ALCHEMY_RARE_PANTHER", "T4_RUNE", "T4_SOUL", "T4_RELIC",
  "T4_SHARD_AVALONIAN", "T4_ARTEFACT_2H_CROSSBOWLARGE_MORGANA", "T4_2H_CROSSBOW", "T8_2H_CROSSBOW", "T4_MAIN_SWORD",
  "T4_2H_CLAYMORE", "T4_2H_BOW", "T4_2H_HAMMER", "T4_MAIN_SPEAR", "T4_MAIN_FIRESTAFF", "T4_MAIN_NATURESTAFF",
  "T4_2H_HOLYSTAFF", "T4_OFF_SHIELD", "T4_HEAD_PLATE_SET1", "T4_ARMOR_LEATHER_SET1", "T4_SHOES_CLOTH_SET1",
];
const itemIndex = new Map(
  JSON.parse(await fs.readFile(path.join(process.cwd(), "public", "data", "items-index.json"), "utf8")).map((row) => [row[0], row])
);

/** Links to the popular item pages, for the Price Checker route. */
function popularItemsHtml() {
  const items = POPULAR_ITEMS.map((id) => itemIndex.get(id))
    .filter(Boolean)
    .map(([, name, slug]) => `          <li><a href="/prices/${slug}">${escText(name)} price</a></li>`)
    .join("\n");
  return `        <h2>Popular item prices</h2>\n        <ul>\n${items}\n        </ul>`;
}

/** Indexable routes. Home (/) keeps the as-built dist/index.html, with its title and map in it (homepage()). */
const ROUTES = [
  {
    path: "dashboard",
    title: "Blackmarket Flipper: Albion Online Black Market Scanner",
    description:
      "Blackmarket Flipper, the free Albion Online Black Market scanner and tracker: today's best flips from every city to the Black Market, with profit after tax, pieces sold a day, tiers and filters.",
    keywords: "Blackmarket Flipper, Albion Black Market scanner, Albion Online Black Market tracker, Albion Online Black Market flipper, Albion Blackmarket, Albion Black Market flipping, Albion market flipper, Albion Black Market dashboard",
    h1: "Blackmarket Flipper for Albion Online",
    intro:
      "The Blackmarket Flipper is a Black Market scanner: it finds the most profitable Albion Online Black Market flips: buy in a city, sell to the Black Market in Caerleon. Compare royal city sell prices against Black Market buy orders, filter by profit and sold-per-day, and spot flips at a glance. Market data is synced once per day for free users. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "bm-crafter",
    title: "Albion Online Black Market Crafter | Blackmarket Reader",
    description:
      "Albion Online Black Market Crafter with material costs, artefact prices, Black Market values, station fees, focus, and profit views for the most profitable crafting routes.",
    keywords: "Albion Black Market Crafter, Albion Online crafting profit, Albion black market crafting, Albion craft to black market",
    h1: "Albion Online Black Market Crafter",
    intro:
      "Find out which items are profitable to craft and sell to the Black Market in Albion Online. The Black Market Crafter compares material and artefact costs against Black Market prices with return rate, station fee, focus, and daily-potential analysis. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "crafting-calculator",
    title: "Albion Online Crafting Calculator | Blackmarket Reader",
    description:
      "Albion Online Crafting Calculator with per-city material prices, artefacts, return rate, focus specs, Black Market selling, and full profit and cost breakdowns for crafted gear.",
    keywords: "Albion Online crafting calculator, Albion craft calculator, Albion crafting profit calculator, Albion crafting cost",
    h1: "Albion Online Crafting Calculator",
    intro:
      "Plan profitable crafts in Albion Online. Enter material and artefact prices per city, set your return rate and focus, and get exact craft cost, profit, ROI, and silver-per-focus for every tier and enchantment. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "refining-calculator",
    title: "Albion Online Refining Calculator | Blackmarket Reader",
    description:
      "Albion Online Refining Calculator with raw-material city prices, refined output values, focus presets, taxes, return rate, and refining profit analysis for metal, wood, fiber, hide, and stone.",
    keywords: "Albion Online refining calculator, Albion refining profit, Albion resource refining, Albion refine calculator",
    h1: "Albion Online Refining Calculator",
    intro:
      "Calculate refining profit in Albion Online for ore, wood, fiber, hide, and stone across every tier and enchantment. Includes Albion-correct recipes, return rate presets, per-material focus specs, bonus cities, and market taxes. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "food-potion-crafter",
    title: "Albion Online Food & Potion Crafter | Blackmarket Reader",
    description:
      "Albion Online Food and Potion crafting profit calculator with ingredient costs, return rate, station fees, focus, and per-recipe profit analysis for cooking and alchemy across all tiers.",
    keywords: "Albion Online food crafter, Albion potion crafter, Albion cooking calculator, Albion alchemy calculator, Albion consumable profit",
    h1: "Albion Online Food & Potion Crafter",
    intro:
      "Calculate cooking and alchemy profit in Albion Online. Scan profitable food and potion recipes or punch in your own ingredient prices — with return rate, station fees, focus, and all tiers shown at once for each product. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "gold-tracker",
    title: "Albion Online Gold Price History, Tracker & Calculator",
    description:
      "Live Albion Online gold price for Europe, America and Asia: silver per gold, 24h and 7-day change, the gold price history of 90 days as a chart, a buy-or-wait signal and a gold to silver calculator, including what Premium costs in silver.",
    keywords: "Albion Online gold price, Albion gold price history, Albion gold, Albion gold tracker, Albion Online gold calculator, Albion gold to silver, Albion silver to gold, Albion gold chart, Albion Premium silver, Albion Online Gold Rechner",
    h1: "Albion Online Gold Price Tracker & Gold Calculator",
    ogImage: `${SITE}/picture/gold-tracker-preview.png`,
    intro:
      "Track the Albion Online gold price on the Europe, America and Asia servers. See silver per gold right now, the 24-hour and 7-day change, the gold price history of 90 days as a chart, whether gold is cheap or expensive compared with the last 30 days, the hours and weekdays when gold has been cheapest, and convert gold to silver and back with the gold calculator, including what 30 days of Premium (3,750 gold) cost in silver.",
  },
  {
    path: "loot-split",
    title: "Albion Online Loot Split Calculator | Blackmarket Reader",
    description:
      "Paste your Albion Online guild chest log and get the loot's value at live Black Market and market prices, the best way to sell each item and a fair split per player, ready for Discord.",
    keywords: "Albion Online loot split, Albion loot split calculator, Albion chest log, Albion guild loot, Albion Black Market prices",
    h1: "Albion Online Loot Split Calculator",
    ogImage: `${SITE}/picture/loot-split-preview.png`,
    intro:
      "Split guild loot in Albion Online from the chest log. Paste the log, pick the run that counts, and every item is valued at live Black Market, city buy order or sell order prices after tax. Repairs are paid back to the players who paid them, the guild takes its cut, the rest is shared by share, and the result is ready to paste into Discord with a link to the same split. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "prices",
    title: "Albion Online Price Checker: Every Item, Every City",
    description:
      "Live Albion Online market prices for every item in every city and the Black Market: the cheapest place to buy, the best place to sell, price history and how old each price is.",
    keywords: "Albion Online price checker, Albion Online prices, Albion market prices, Albion item price, Albion Black Market price",
    h1: "Albion Online Price Checker",
    ogImage: `${SITE}/picture/price-checker-preview.png`,
    intro:
      "Search any of the 3,700+ items traded in Albion Online and see its price in every royal city, Caerleon, Brecilien and the Black Market: the cheapest sell order to buy from, the best buy order to sell into straight away, whether a flip pays after tax, the price history, items sold per day and how long ago each price was seen. Works on the Europe, America and Asia (East) servers.",
  },
  {
    path: "guild",
    title: "Albion Online Guild Tools: Activity, Regear and Attendance",
    description:
      "Free Albion Online guild tools: member activity, battle reports, attendance, regear lists after a ZvZ, the guild bank log with loot splits and a daily Discord report, straight from the killboard.",
    keywords: "Albion Online guild tools, Albion guild activity, Albion inactive members, Albion regear, Albion guild management",
    h1: "Albion Online Guild Tools",
    intro:
      "Find any Albion Online guild and see every member's status: active, quiet or inactive, from Albion's own statistics and the killboard, plus its latest kills and deaths with both players' full gear. Mark a guild and a daily snapshot shows the fame each member gained per day and week, who joined and who left. Battle reports, attendance, regear lists with paid ticks, the guild bank log with loot splits and a daily Discord report are in the tabs.",
  },
  {
    path: "community",
    title: "Community | Blackmarket Reader — Albion Online Tools",
    description: "Join the Blackmarket Reader community for Albion Online crafting, refining, and Black Market trading tools, tips, and updates.",
    keywords: "Albion Online community, Blackmarket Reader community, Albion trading community",
    h1: "Blackmarket Reader Community",
    intro: "Connect with other Albion Online crafters and traders using Blackmarket Reader's free market tools.",
  },
  {
    path: "legal",
    title: "Legal | Blackmarket Reader — Albion Online Tools",
    description: "Legal information, privacy, and terms for Blackmarket Reader, a set of free Albion Online market and crafting tools.",
    keywords: "Blackmarket Reader legal, privacy, terms",
    h1: "Legal",
    intro: "Legal, privacy, and terms information for Blackmarket Reader.",
    noindex: true,
  },
  {
    path: "login",
    title: "Login | Blackmarket Reader",
    description: "Sign in to Blackmarket Reader to save your Albion Online crafting and refining presets.",
    keywords: "",
    h1: "Login",
    intro: "Sign in to save your Albion Online crafting and refining presets.",
    noindex: true,
  },
];

/** The guides index plus one route per guide, both generated from the content file. */
const GUIDE_ROUTES = [
  {
    path: "guides",
    title: "Albion Online Crafting & Market Guides | Blackmarket Reader",
    description:
      "Free Albion Online guides on crafting profit, refining, cooking and alchemy, Black Market crafting and flipping and the gold price, with the exact formulas the tools use.",
    keywords: "Albion Online guides, Albion crafting guide, Albion refining guide, Albion black market guide",
    h1: "Albion Online guides",
    intro:
      "Every tool in a short clip and three steps. The full maths, formulas and examples are one click away in each guide.",
    guidesIndex: Object.values(toolContent).map((entry) => entry.guide).filter((guide) => PREMIUM_OPEN || !guide.premium),
  },
  // a premium tool's guide only once premium is open (GuidePage hides it the same way)
  ...Object.entries(toolContent).filter(([, entry]) => PREMIUM_OPEN || !entry.guide.premium).map(([toolSlug, entry]) => ({
    path: `guides/${entry.guide.slug}`,
    ogImage: TOOL_OG_IMAGE[toolSlug],
    title: entry.guide.title,
    description: entry.guide.description,
    keywords: entry.guide.keywords,
    h1: entry.guide.h1,
    intro: entry.quick?.tagline || entry.guide.description,
    guideOf: entry,
  })),
];

/**
 * The premium pages, once premium is open. Without their own HTML a crawler would get the
 * homepage's title and canonical here. Same title and description as the page's useSeo; only
 * meta and the noscript text, never premium data (that stays behind /api/market for subscribers).
 */
const PREMIUM_OFFER = { "@type": "Offer", price: "4.99", priceCurrency: "EUR" };
const PREMIUM_OG_IMAGE = `${SITE}/picture/premium-preview.png`;
const PREMIUM_ROUTES = [
  {
    path: "premium",
    title: "Premium: Live Albion Online Market Tools | Blackmarket Reader",
    description:
      "Blackmarket Reader Premium: the City Flipper and Enchant Flipper on live prices every 30 minutes, price alerts in Discord, Guild Pro with ZvZ reports, live prices in every calculator, the City Crafter and the Focus Planner. Try it 3 days free; every free tool stays free.",
    keywords: "Blackmarket Reader Premium, Albion Online live prices, Albion Online flipper, Albion price alerts, Albion guild tools",
    h1: "Blackmarket Reader Premium",
    ogImage: PREMIUM_OG_IMAGE,
    offer: PREMIUM_OFFER,
    intro:
      "Premium adds live Albion Online prices, refreshed every 30 minutes, to Blackmarket Reader: the City Flipper, the Enchant Flipper, the City Crafter and the Focus Planner, live prices in every calculator, price alerts in Discord and Guild Pro with ZvZ reports. 4.99 a month, cancel any time. Every free tool stays free.",
  },
  {
    path: "city-flipper",
    title: "Albion Online City Flipper | Blackmarket Reader",
    description: "Live Albion Online flips between every city and the Black Market, after tax, from prices refreshed every 30 minutes.",
    keywords: "Albion Online flipping, Albion market flipper, Albion city flip, Albion Black Market flip, Albion trading",
    h1: "Albion Online City Flipper",
    ogImage: PREMIUM_OG_IMAGE,
    offer: PREMIUM_OFFER,
    intro: toolContent["city-flipper"].quick.tagline,
  },
  {
    path: "enchant-flipper",
    title: "Albion Online Enchant Flipper | Blackmarket Reader",
    description: "Live Albion Online enchant flips: buy gear, add runes, souls or relics and sell it higher, in the same city or another one, after tax.",
    keywords: "Albion Online enchanting profit, Albion enchant flip, Albion runes souls relics, Albion enchanting calculator",
    h1: "Albion Online Enchant Flipper",
    ogImage: PREMIUM_OG_IMAGE,
    offer: PREMIUM_OFFER,
    intro: toolContent["enchant-flipper"].quick.tagline,
  },
  {
    path: "city-crafter",
    title: "Albion Online City Crafter | Blackmarket Reader",
    description: "Buy, craft and sell in one Albion Online city: every craft priced live, ranked by what it earns a day.",
    keywords: "Albion Online city crafting, Albion crafting profit, Albion city bonus crafting, Albion live crafting prices",
    h1: "Albion Online City Crafter",
    ogImage: PREMIUM_OG_IMAGE,
    offer: PREMIUM_OFFER,
    intro: toolContent["city-crafter"].quick.tagline,
  },
  {
    path: "focus-planner",
    title: "Albion Online Focus Planner | Blackmarket Reader",
    description: "Spend your Albion Online focus where it pays most: every craft priced with focus and your specs, ranked by silver per focus point.",
    keywords: "Albion Online focus, Albion silver per focus, Albion focus crafting, Albion focus planner",
    h1: "Albion Online Focus Planner",
    ogImage: PREMIUM_OG_IMAGE,
    offer: PREMIUM_OFFER,
    intro: toolContent["focus-planner"].quick.tagline,
  },
];

ROUTES.push(...(PREMIUM_OPEN ? PREMIUM_ROUTES : []), ...GUIDE_ROUTES);

/**
 * The quiet guide link at the foot of a tool page (mirrors the ToolGuideLink component),
 * or "" for routes without a guide.
 */
function guideLinkHtml(route) {
  const content = toolContent[route.path];
  if (!content) return "";
  const { guide } = content;
  return `        <p><a href="/guides/${guide.slug}"><strong>${escText(guide.h1)}</strong></a> &mdash; ${escText(guide.description)}</p>`;
}

/** The full article body a guide page shows (mirrors GuidePage), including the formula cards. */
function guideHtml(entry) {
  // the quick layer the page opens with: the sentence and the three picture steps
  // once premium is open, the premium tool that does the guide's job (GuidePage shows the same note)
  const premiumNote = PREMIUM_OPEN && entry.guide?.premiumTool ? `        <p>${escText(entry.guide.premiumTool.note)}</p>\n` : "";
  const quick = entry.quick
    ? `        <p>${escText(entry.quick.tagline)}</p>\n${premiumNote}        <h2>${escText(entry.quick.want)}: in 3 steps</h2>\n        <ol>\n${entry.quick.steps
        .map((step) => `          <li><strong>${escText(step.title)}</strong>: ${escText(step.text)}</li>`)
        .join("\n")}\n        </ol>\n        <h2>An example</h2>\n        <p>${escText(entry.quick.example)}</p>\n        <h2>What the words mean</h2>\n        <dl>\n${entry.quick.words
        .map((word) => `          <dt>${escText(guideWords[word][0])}</dt>\n          <dd>${escText(guideWords[word][1])}</dd>`)
        .join("\n")}\n        </dl>\n`
    : "";
  const cards = entry.summary.cards
    .map(
      (card) =>
        `        <h2>${escText(card.label)}</h2>\n        <p><code>${escText(card.formula)}</code></p>\n        <p>${escText(card.text)}</p>`
    )
    .join("\n");

  const sections = entry.sections
    .map((section) => {
      const paragraphs = (section.paragraphs || []).map((p) => `        <p>${escText(p)}</p>`).join("\n");
      const list = section.list?.length
        ? `        <ul>\n${section.list.map((li) => `          <li>${escText(li)}</li>`).join("\n")}\n        </ul>`
        : "";
      return [`        <h2>${escText(section.heading)}</h2>`, paragraphs, list].filter(Boolean).join("\n");
    })
    .join("\n");

  const faq = entry.faq
    .map((item) => `        <dt>${escText(item.q)}</dt>\n        <dd>${escText(item.a)}</dd>`)
    .join("\n");

  return `${quick}${cards}
${sections}
        <h2>Frequently asked questions</h2>
        <dl>
${faq}
        </dl>`;
}

/** The guides index listing. */
function guidesIndexHtml(route) {
  const items = route.guidesIndex
    .map(
      (g) =>
        `        <li><a href="/guides/${g.slug}">${escText(g.h1)}</a> &mdash; ${escText(g.description)}</li>`
    )
    .join("\n");
  return `        <ul>\n${items}\n        </ul>`;
}

function noscriptContent(route) {
  const links = TOOL_LINKS.map((l) => `        <li><a href="${l.href}">${escText(l.label)}</a></li>`).join("\n");
  const body = route.guidesIndex
    ? guidesIndexHtml(route)
    : route.guideOf
      ? guideHtml(route.guideOf)
      : route.path === "prices"
        ? `${popularItemsHtml()}\n${guideLinkHtml(route)}`
        : guideLinkHtml(route);
  return `      <section style="max-width: 760px; margin: 40px auto; padding: 0 20px; font-family: system-ui, sans-serif; color: #e2e8f0">
        <h1>${escText(route.h1)}</h1>
        <p>${escText(route.intro)}</p>
${body ? `${body}\n` : ""}        <p>More Albion Online tools by Blackmarket Reader:</p>
        <ul>
${links}
        </ul>
        <p><a href="/guides">Albion Online guides</a> &mdash; the maths behind every calculator, written out in full.</p>
      </section>`;
}

/** FAQPage schema — only on guide pages, which is where the visible FAQ lives. */
function faqLd(route) {
  if (!route.guideOf?.faq?.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: route.guideOf.faq.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

/** CollectionPage schema for the guides index. */
function collectionLd(route, canonical) {
  if (!route.guidesIndex) return null;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: route.h1,
    description: route.description,
    url: canonical,
    hasPart: route.guidesIndex.map((g) => ({
      "@type": "Article",
      headline: g.h1,
      description: g.description,
      url: `${SITE}/guides/${g.slug}`,
    })),
  };
}

/** Article schema for guide pages. */
function articleLd(route, canonical) {
  if (!route.guideOf) return null;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: route.h1,
    description: route.description,
    url: canonical,
    image: route.ogImage || OG_IMAGE,
    author: { "@type": "Organization", name: "Blackmarket Reader" },
    publisher: { "@type": "Organization", name: "Blackmarket Reader" },
  };
}

/** The guide's clip, so that it can show in the video results. */
function videoLd(route) {
  const quick = route.guideOf?.quick;
  const clip = quick && guideClips[Object.keys(toolContent).find((key) => toolContent[key] === route.guideOf)];
  if (!clip) return null;
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: `${route.guideOf.guide.toolLabel}: ${quick.want}`,
    description: quick.tagline,
    thumbnailUrl: `${SITE}/${quick.poster}`,
    contentUrl: `${SITE}/${quick.video}`,
    uploadDate: "2026-12-30T00:00:00Z",
    duration: `PT${Math.round(clip.seconds)}S`,
  };
}

function softwareAppLd(route, canonical) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: route.h1,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: canonical,
    description: route.description,
    offers: route.offer || { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@type": "Organization", name: "Blackmarket Reader" },
  };
}
function breadcrumbLd(route, canonical) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: route.h1, item: canonical },
    ],
  };
}

/** What each page needs first (vite.pageHeads.ts), as tags for its own HTML. */
const HEADS = JSON.parse(await fs.readFile(path.join(process.cwd(), "node_modules/.cache/page-heads.json"), "utf8"));

function withHead(html, key) {
  const head = HEADS[key];
  if (!head) throw new Error(`prerender: vite.pageHeads.ts does not know "${key}"`);
  // after the daily files' versions (vite.dataVersions.ts): the data is asked for by them
  const versions = /<script>window\.__data=.*?<\/script>/;
  if (!versions.test(html)) throw new Error("prerender: the daily files' versions are missing in index.html");
  return html.replace(versions, (script) => `${script}${head.script ? `\n    ${head.script}` : ""}`).replace("</head>", () => `  ${head.links}\n  </head>`);
}

/** The homepage's title and map, there before its code: src/pages/home/first.html. */
async function homepage(template) {
  const first = (await fs.readFile(path.join(process.cwd(), "src/pages/home/first.html"), "utf8")).replace(/<!--[\s\S]*?-->\s*/g, "").trim();
  const root = '<div id="root"></div>';
  if (!template.includes(root)) throw new Error("prerender: #root is missing in index.html");
  return withHead(template, "").replace(root, () => `<div id="root">${first}</div>`);
}

/** What an address without a page answers, with status 404: the app all the same, which goes to the homepage. */
function notFound(template) {
  return applyPageMeta(template, {
    title: "Page not found | Blackmarket Reader",
    description: "There is no page at this address. All Albion Online tools are on the homepage.",
    canonical: `${SITE}/`,
    image: OG_IMAGE,
    noindex: true,
    noscript: `      <p>No page at this address. <a href="/">All Albion Online tools</a>.</p>`,
  });
}

async function main() {
  const template = await fs.readFile(path.join(distDir, "index.html"), "utf8");
  let generated = 0;

  // "/" gets its own page; every address without a file of its own opens one of these (vercel.json)
  await fs.writeFile(path.join(distDir, "app.html"), template, "utf8");
  await fs.writeFile(path.join(distDir, "app-prices.html"), withHead(template, "prices/*"), "utf8");
  await fs.writeFile(path.join(distDir, "app-guild.html"), withHead(template, "guild/*"), "utf8");
  await fs.writeFile(path.join(distDir, "index.html"), await homepage(template), "utf8");
  await fs.writeFile(path.join(distDir, "404.html"), notFound(template), "utf8");

  for (const route of ROUTES) {
    const canonical = `${SITE}/${route.path}`;

    // Guides are articles, the guides index is a collection, tool pages are the app itself.
    const jsonLd = [];
    if (!route.noindex) {
      jsonLd.push(route.guideOf ? articleLd(route, canonical) : route.guidesIndex ? collectionLd(route, canonical) : softwareAppLd(route, canonical));
      jsonLd.push(breadcrumbLd(route, canonical));
      const faq = faqLd(route);
      if (faq) jsonLd.push(faq);
      jsonLd.push(videoLd(route));
    }
    const html = applyPageMeta(withHead(template, route.path.startsWith("guides/") ? "guides/*" : route.path), {
      title: route.title,
      description: route.description,
      keywords: route.keywords,
      canonical,
      image: route.ogImage || OG_IMAGE,
      noindex: route.noindex,
      noscript: noscriptContent(route),
      jsonLd: jsonLd.filter(Boolean)
    });

    const outDir = path.join(distDir, route.path);
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, "index.html"), html, "utf8");
    generated += 1;
    console.log(`prerendered /${route.path} -> ${route.path}/index.html`);
  }

  // the Windows program of Islands: not on the live site before the launch (previews keep it)
  if (islandsAsleep()) await fs.rm(path.join(distDir, "download"), { recursive: true, force: true });

  console.log(`SEO prerender complete: ${generated} routes.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
