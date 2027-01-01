// The picture under a link in Discord, WhatsApp or X (og:image): the tool's name, what it does, and how it looks.
// Made of the homepage's pictures (home-shots.mjs: run that first for a tool whose look changed) on the dev server.
//   node scripts/e2e/share-shots.mjs [key ...]   writes public/picture/share/<key>.jpg, 1200 x 630
// A chat keeps the picture of a link for a while: a new file name shows at once, the same one only later.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import sharp from "sharp";

const BASE = process.env.E2E_BASE ?? "http://localhost:5199";
const OUT = "public/picture/share";
const content = JSON.parse(readFileSync("src/shared/content/toolContent.json", "utf8"));
const TOOLS = ["dashboard", "bm-crafter", "crafting-calculator", "refining-calculator", "food-potion-crafter", "gold-tracker", "loot-split", "prices", "guild", "city-flipper", "enchant-flipper", "city-crafter", "focus-planner"];
const CARDS = {
  home: { title: "Albion Online. <em>Profit always.</em>", text: "Free tools for the Black Market, crafting and your guild", map: true },
  ...Object.fromEntries(TOOLS.map((key) => [key, { title: content[key].guide.toolLabel, text: content[key].quick.want, picture: key }])),
  premium: { title: "<em>Premium</em>", text: "See the market before everyone else", picture: "city-flipper" }
};

// names of its own (sh-): the page's styles know .site, .words and the like
const style = `
  .sh-card { all: initial; position: fixed; inset: 0; z-index: 9999; overflow: hidden; background: #14120f; font-family: var(--t-font); }
  .sh-card.is-premium { background: radial-gradient(70% 90% at 0% 0%, #3a2c12, #14120f 75%); }
  .sh-card * { all: unset; display: block; box-sizing: border-box; font-family: var(--t-font); }
  .sh-card .sh-words { position: absolute; left: 54px; top: 50px; bottom: 54px; width: 410px; display: flex; flex-direction: column; color: #f6efe2; }
  .sh-card .sh-site { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 600; letter-spacing: -0.02em; white-space: nowrap; }
  .sh-card .sh-site img { width: 46px; height: 46px; object-fit: contain; }
  .sh-card .sh-title { margin: auto 0 22px; font-size: 68px; line-height: 0.98; font-weight: 700; letter-spacing: -0.045em; }
  .sh-card em { padding-bottom: 0.1em; background: linear-gradient(180deg, #f7dc93, #e2ae48 60%, #c98f2c); -webkit-background-clip: text; color: transparent; }
  .sh-card .sh-text { margin-bottom: auto; font-size: 32px; line-height: 1.2; letter-spacing: -0.015em; color: #d3cab9; }
  .sh-card .sh-shot { position: absolute; left: 496px; top: 76px; height: 600px; border-radius: 18px 0 0 0; box-shadow: 0 0 0 2px #3a352c, 0 30px 80px #000; }
  .sh-card .sh-map { position: absolute; right: -120px; top: 4px; height: 640px; }
  .sh-home .sh-title { font-size: 92px; }
  .sh-home .sh-words { width: 620px; }
  .sh-home .sh-text { width: 380px; }
`;

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.addInitScript(() => localStorage.setItem("bmr-theme", "dark"));
await page.goto(`${BASE}/legal`, { waitUntil: "load" });
await page.addStyleTag({ content: style });
mkdirSync(OUT, { recursive: true });
for (const key of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CARDS)) {
  const card = CARDS[key];
  const premium = content[key]?.guide.premium || key === "premium";
  await page.evaluate(async ({ card, key, premium }) => {
    document.querySelector(".sh-card")?.remove();
    const picture = card.map ? `<img class="sh-map" src="/picture/home/albion-night.avif">` : `<img class="sh-shot" src="/picture/home/tools/${card.picture}-dark.avif">`;
    document.body.insertAdjacentHTML("beforeend", `<div class="sh-card sh-${key}${premium ? " is-premium" : ""}">${picture}<div class="sh-words"><div class="sh-site"><img src="/picture/rail-logo.webp">Blackmarket Reader</div><div class="sh-title">${card.title}</div><div class="sh-text">${card.text}</div></div></div>`);
    await Promise.all([...document.querySelectorAll(".sh-card img")].map((img) => img.decode()));
    await document.fonts.ready;
  }, { card, key, premium });
  const file = `${OUT}/${key}.jpg`;
  const { size } = await sharp(await page.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile(file);
  console.log(file, Math.round(size / 1024), "KB");
}
await browser.close();
