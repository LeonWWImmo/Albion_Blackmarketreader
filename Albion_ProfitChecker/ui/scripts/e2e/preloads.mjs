// Whether the pages' HTML asks for the right things (vite.pageHeads.ts): nothing in vain, nothing twice, and every
// daily file a page loads first is in its list. Needs a built site served like Vercel does it, or a deployment:
//   E2E_BASE=https://... E2E_CHANNEL=chrome node scripts/e2e/preloads.mjs
import { chromium } from "@playwright/test";
import { enter } from "./site.mjs";

const BASE = process.env.E2E_BASE ?? "http://localhost:4173";
const PATHS = (process.env.PATHS ?? "/,/dashboard,/bm-crafter,/crafting-calculator,/refining-calculator,/food-potion-crafter,/gold-tracker,/loot-split,/prices,/prices/adepts-bag,/guild,/city-flipper,/enchant-flipper,/city-crafter,/focus-planner,/premium,/community,/login,/legal,/guides,/guides/albion-online-loot-split").split(",");

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
let bad = 0;
const queue = [...PATHS];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let path; (path = queue.shift()); ) {
      const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
      await context.addInitScript(() => localStorage.setItem("region", "eu"));
      await enter(context, BASE);
      const page = await context.newPage();
      const found = [];
      const asked = new Map();
      page.on("request", (request) => asked.set(request.url(), (asked.get(request.url()) ?? 0) + 1));
      page.on("console", (message) => /preload/i.test(message.text()) && found.push(message.text().slice(0, 170)));
      page.on("pageerror", (error) => found.push(`error: ${error.message}`));
      // only a deployment sends our rules (vercel.json): what they block shows there
      page.on("console", (line) => /Content Security Policy/.test(line.text()) && found.push(`blocked: ${line.text().slice(0, 60)}`));
      await page.goto(BASE + path, { waitUntil: "load" });
      await page.waitForTimeout(4500); // Chrome names an unused preload 3 s after the load
      const own = await page.evaluate(() => [...document.querySelectorAll('link[rel="preload"], link[rel="modulepreload"], script[src]')].map((one) => one.href || one.src));
      for (const [url, times] of asked) if (times > 1 && /\/(assets|data)\/|\.json|\/api\//.test(url)) found.push(`${times} times: ${url}`);
      const late = [...asked.keys()].filter((url) => /\/assets\/.*\.js$/.test(url) && !own.includes(url)).map((url) => url.split("/").pop());
      if (found.length) bad += 1;
      console.log(`${found.length ? "BAD " : "ok  "}${path}${late.length ? `  (later: ${late.join(", ")})` : ""}`);
      found.forEach((line) => console.log(`      ${line}`));
      await context.close();
    }
  })
);
await browser.close();
process.exit(bad ? 1 : 0);
