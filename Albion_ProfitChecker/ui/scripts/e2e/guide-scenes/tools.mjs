// Guide clip scenes of the free tools (record-guide-demos.mjs): each walks through the tool the way
// its guide explains it (src/shared/content/toolContent.json), a title per step. Signed out, real data.
import { BASE, button, caption, glide, ring, scrollBy, scrollTo, tidy, typeInto } from "../demoKit.mjs";

/** A step that may not fit today's data: logged, and the take goes on. */
async function soft(label, fn) {
  try {
    await fn();
  } catch (err) {
    console.error(`  skip ${label}: ${String(err instanceof Error ? err.message : err).split("\n")[0]}`);
  }
}
const wait = (p, ms) => p.waitForTimeout(ms);
const hover = (p, locator, fx) => glide(p, locator, { click: false, fx });

/** ring() for a part taller than the view (a long table): the ring stays inside the view. */
async function ringView(p, locator, ms = 2400) {
  await locator.evaluate((el, ms) => {
    const r = el.getBoundingClientRect();
    const top = Math.max(r.top, 12);
    const bottom = Math.min(r.bottom, innerHeight - 12);
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed", left: `${r.left - 8}px`, top: `${top - 8}px`, width: `${r.width + 16}px`, height: `${bottom - top + 16}px`,
      border: "2px solid #f2cd78", borderRadius: "16px", boxShadow: "0 0 0 9999px rgba(0,0,0,.38), 0 0 34px rgba(242,205,120,.55)",
      zIndex: "2147483645", pointerEvents: "none", opacity: "0", transition: "opacity 300ms ease"
    });
    document.documentElement.appendChild(box);
    requestAnimationFrame(() => (box.style.opacity = "1"));
    setTimeout(() => (box.style.opacity = "0"), ms - 300);
    setTimeout(() => box.remove(), ms);
  }, ms);
}

/** Picks a value in a <select>: the cursor goes there first, so the viewer sees what changed. */
async function choose(p, select, value) {
  await hover(p, select);
  await select.selectOption(value);
}

/** The Crafting Calculator's picker: opens it, types `query`, takes the first hit. */
async function pickItem(p, query) {
  await glide(p, p.locator(".cc-item-pick").first());
  await p.locator(".cc-picker-search").first().waitFor();
  await wait(p, 400);
  await typeInto(p, p.locator(".cc-picker-search").first(), query, 120);
  await wait(p, 700);
  await glide(p, p.locator(".cc-picker-item").first());
  await wait(p, 900);
}
/** A row of the Crafting Calculator's table by its tier.enchant, e.g. "T6.0". */
const calcRow = (p, uid) => p.locator("tr.sub-row", { has: p.locator("td.cc-cell-uid", { hasText: new RegExp(`^${uid.replace(".", "\\.")}`) }) }).first();
/** The Crafting Calculator's craft city and sell city. */
const craftCity = (p) => p.locator("select.detail-input").nth(0);
const sellCity = (p) => p.locator("select.detail-input").nth(1);
const returnRate = (p) => p.locator(".focus-stat").first();

export const TOOL_SCENES = {
  prices: {
    async open(p) {
      await p.goto(`${BASE}/prices`, { waitUntil: "domcontentloaded" });
      await p.locator(".pc-search.is-hero input").waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1200);
      return async () => {
        await caption(p, "Search any item", "A name, or tier.enchant: “5.1 bag” jumps straight to Expert's Bag .1");
        await wait(p, 800);
        await typeInto(p, p.locator(".pc-search.is-hero input"), "5.1 bag", 150);
        await wait(p, 900);
        await p.keyboard.press("Enter");
        await p.locator(".pc-stat-value").first().waitFor({ timeout: 30000 });
        await wait(p, 1200);
        await caption(p, "Where to buy cheapest", "The lowest sell offer of every market, with how old it is");
        await ring(p, p.locator(".pc-stat.is-buy"), 2400);
        await hover(p, p.locator(".pc-stat.is-buy"));
        await wait(p, 2300);
        await caption(p, "Where to sell right now", "The best buy order: sold the moment you list it");
        await ring(p, p.locator(".pc-stat.is-sell"), 2400);
        await hover(p, p.locator(".pc-stat.is-sell"));
        await wait(p, 2300);
        await caption(p, "Does the flip pay?", "Buy there, sell there, after the 4% tax");
        await ring(p, p.locator(".pc-stat.is-flip"), 2600);
        await hover(p, p.locator(".pc-stat.is-flip"));
        await wait(p, 2600);
        await scrollTo(p, p.locator(".pc-table"), 160, 1300);
        await caption(p, "Every market side by side", "Buy for, sell now for, sold a day, a week of prices");
        await ring(p, p.locator(".pc-table"), 3000);
        for (const n of [1, 4, 6]) {
          await soft("table row", () => hover(p, p.locator(".pc-table tr, .pc-table [role=row]").nth(n), 0.3));
          await wait(p, 700);
        }
        await wait(p, 800);
        await scrollBy(p, -2000, 1200);
        await caption(p, "Switch tier, enchant, quality", "The whole page follows: here .2");
        await glide(p, p.locator(".pc-head button", { hasText: /^\.2$/ }).first());
        await wait(p, 1600);
        await ring(p, p.locator(".pc-stats"), 2200);
        await wait(p, 2200);
        const history = p.locator("section.pc-card", { hasText: "Price history" }).first();
        await scrollTo(p, history, 90, 1300);
        await caption(p, "A month of history", "Hover any day · tap a market to hide its line");
        await soft("chart", async () => {
          const box = await history.boundingBox();
          await p.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.5, { steps: 20 });
          await p.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.5, { steps: 70 });
        });
        await soft("market chip", () => glide(p, history.locator("button", { hasText: "Caerleon" }).first()));
        await wait(p, 900);
        await soft("7D", () => glide(p, button(p, "7D")));
        await wait(p, 1500);
        await scrollTo(p, p.locator(".pc-ladders"), 220, 1200);
        await caption(p, "What enchant and quality add", "Every step priced against the one you picked");
        await ring(p, p.locator(".pc-ladders"), 2600);
        await wait(p, 2600);
        await caption(p, "Craft it yourself?", "One click opens it in the Crafting Calculator");
        await hover(p, p.locator("a.pc-craft"), 0.5);
        await ring(p, p.locator("a.pc-craft"), 2400);
        await wait(p, 2400);
      };
    }
  },

  "bm-crafter": {
    async open(p) {
      await p.goto(`${BASE}/bm-crafter`, { waitUntil: "domcontentloaded" });
      await p.locator(".bm-table tbody tr.bm-clickable-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1500);
      return async () => {
        const row = (n) => p.locator(".bm-table tbody tr.bm-clickable-row").nth(n);
        await caption(p, "What the Black Market pays for", "Every craftable item: its Black Market price, craft cost and profit");
        await ring(p, p.locator(".bm-table"), 2600);
        await wait(p, 2600);
        await caption(p, "Pick the tiers you craft", "T4 to T8, and the enchant levels");
        await glide(p, p.locator(".bm-filters button.chip", { hasText: /^T5$/ }).first());
        await wait(p, 700);
        await glide(p, p.locator(".bm-filters button.chip", { hasText: /^T6$/ }).first());
        await wait(p, 1500);
        await caption(p, "Set your craft city", "Where you craft: its bonus decides the material you get back");
        await soft("craft city", async () => {
          const city = p.locator(".bm-filters select").first();
          await hover(p, city);
          await ring(p, city, 1800);
        });
        await wait(p, 1800);
        await caption(p, "Each item in its bonus city?", "Tick Bonus city: 24.8% of the materials come back instead of 15.3%");
        await soft("bonus city", async () => {
          await glide(p, p.locator("label.bonus-toggle").first());
          await ring(p, p.locator(".return-rate").first(), 2000);
        });
        await wait(p, 2200);
        await caption(p, "Sort by silver a day", "Profit per item × how many the Black Market buys a day");
        await soft("sort", () => glide(p, p.getByText("Sort by highest daily potential").first()));
        await wait(p, 1800);
        await caption(p, "Read a row", "Black Market price, craft cost, profit per item, sold a day");
        await ring(p, row(0), 2800);
        for (const fx of [0.35, 0.6, 0.85]) {
          await hover(p, row(0), fx);
          await wait(p, 600);
        }
        await wait(p, 600);
        await caption(p, "Right-click: the details", "Materials, station fee and tax of that craft");
        await hover(p, row(1), 0.3);
        await p.mouse.down({ button: "right" });
        await p.mouse.up({ button: "right" });
        await wait(p, 800);
        await ring(p, p.locator(".side-card").first(), 2600);
        await wait(p, 2800);
        await caption(p, "Click: open the recipe", "The row opens in the Crafting Calculator");
        await glide(p, row(1), { fx: 0.3 });
        await p.locator(".cc-item-pick").first().waitFor({ timeout: 30000 });
        await tidy(p);
        await wait(p, 1500);
        await caption(p, "The full recipe", "Return rate, materials and the profit of every tier");
        await soft("calc row", () => ring(p, p.locator("tr.sub-row.selected").first(), 2600));
        await wait(p, 2800);
      };
    }
  },

  "crafting-calculator": {
    async open(p) {
      await p.goto(`${BASE}/crafting-calculator`, { waitUntil: "domcontentloaded" });
      await p.locator(".cc-item-pick").first().waitFor({ timeout: 60000 });
      await p.locator("tr.sub-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1500);
      return async () => {
        await caption(p, "Pick an item", "Any weapon, armor, tool or bag");
        await pickItem(p, "scholar robe");
        await caption(p, "Every tier and enchant at once", "Material cost, market value, sold a day and profit per row");
        await ringView(p, p.locator(".cc-table-share").first(), 2600);
        await wait(p, 2600);
        await caption(p, "Set where you craft", "Fort Sterling: cloth armor's bonus city");
        await choose(p, craftCity(p), "Fort Sterling");
        await wait(p, 900);
        await ring(p, returnRate(p), 2200);
        await wait(p, 2200);
        await caption(p, "Set where you sell", "A royal city or the Black Market");
        await choose(p, sellCity(p), "Fort Sterling");
        await wait(p, 1800);
        await caption(p, "Turn focus on", "Focus brings back almost half of the materials");
        await glide(p, p.locator(".bonus-tile", { hasText: "Focus" }).first());
        await wait(p, 800);
        await ring(p, returnRate(p), 2400);
        await wait(p, 2400);
        await caption(p, "Green makes silver, red loses it", "Profit and gain % of each tier and enchant");
        await soft("row", async () => {
          await hover(p, calcRow(p, "T5.2"), 0.6);
          await ring(p, calcRow(p, "T5.2"), 2400);
        });
        await wait(p, 2400);
        await caption(p, "Click a row: its materials", "How many of each, the price, the total cost");
        await soft("row click", () => glide(p, calcRow(p, "T5.2"), { fx: 0.1 }));
        await wait(p, 700);
        await soft("materials", async () => {
          await p.locator(".materials-card").first().scrollIntoViewIfNeeded();
          await wait(p, 500);
          await ring(p, p.locator(".materials-card").first(), 2600);
        });
        await wait(p, 2600);
        await soft("totals", async () => {
          await p.locator(".bento-card.totals").first().scrollIntoViewIfNeeded();
          await caption(p, "Every cost counted", "Material back from the return rate, station fee, setup fee and tax");
          await ring(p, p.locator(".bento-card.totals").first(), 2600);
        });
        await wait(p, 2800);
      };
    }
  },

  "city-crafter": {
    async open(p) {
      await p.goto(`${BASE}/crafting-calculator`, { waitUntil: "domcontentloaded" });
      await p.locator(".cc-item-pick").first().waitFor({ timeout: 60000 });
      await p.locator("tr.sub-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1500);
      return async () => {
        await caption(p, "Pick an item a city is known for", "Bridgewatch gives plate armor 15 extra points");
        await wait(p, 600);
        await pickItem(p, "soldier armor");
        await caption(p, "Craft in its bonus city", "Craft city Bridgewatch: 24.8% of the materials come back");
        await choose(p, craftCity(p), "Bridgewatch");
        await wait(p, 900);
        await ring(p, returnRate(p), 2400);
        await wait(p, 2400);
        await caption(p, "Sell where you craft", "Sell city Bridgewatch: nothing to carry through danger");
        await choose(p, sellCity(p), "Bridgewatch");
        await wait(p, 900);
        await ringView(p, p.locator(".cc-table-share").first(), 2200);
        await wait(p, 2200);
        await caption(p, "Anywhere else: less comes back", "Martlock gives plate armor no bonus: 15.3%");
        await choose(p, craftCity(p), "Martlock");
        await wait(p, 900);
        await ring(p, returnRate(p), 2400);
        await wait(p, 2600);
        await caption(p, "Back to Bridgewatch", "The bonus is often the whole profit");
        await choose(p, craftCity(p), "Bridgewatch");
        await wait(p, 1600);
        await caption(p, "Focus on top", "Bonus city + focus: 47.9% of the materials come back");
        await glide(p, p.locator(".bonus-tile", { hasText: "Focus" }).first());
        await wait(p, 800);
        await ring(p, returnRate(p), 2400);
        await wait(p, 2400);
        await caption(p, "How many to craft", "Sold a day: don't craft more than the market buys");
        await soft("row", async () => {
          await hover(p, calcRow(p, "T6.0"), 0.6);
          await ring(p, calcRow(p, "T6.0"), 2600);
        });
        await wait(p, 2600);
        await caption(p, "What the materials cost", "Click the row: the materials and what they cost there");
        await soft("row click", () => glide(p, calcRow(p, "T6.0"), { fx: 0.1 }));
        await wait(p, 700);
        await soft("materials", async () => {
          await p.locator(".materials-card").first().scrollIntoViewIfNeeded();
          await wait(p, 400);
          await ring(p, p.locator(".materials-card").first(), 2600);
        });
        await wait(p, 2600);
        await caption(p, "Sell order or instant sell", "A sell order pays more but costs 2.5% setup + 4% tax");
        await soft("fees", async () => {
          const fees = p.locator(".cc-grid-2", { has: p.getByText("Market Setup Fee %") }).first();
          await fees.scrollIntoViewIfNeeded();
          await hover(p, fees);
          await ring(p, fees, 2600);
        });
        await wait(p, 2800);
      };
    }
  },

  "refining-calculator": {
    async open(p) {
      await p.goto(`${BASE}/refining-calculator`, { waitUntil: "domcontentloaded" });
      await p.locator("button.rc-tab").first().waitFor({ timeout: 60000 });
      await p.locator("tr.high-density-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1500);
      return async () => {
        await caption(p, "Pick a material", "Ore, wood, fiber, hide or stone");
        for (const tab of ["WOOD", "FIBER", "HIDE"]) {
          await glide(p, p.locator("button.rc-tab", { hasText: tab }).first());
          await wait(p, 900);
        }
        await caption(p, "Check the prices", "Raw and refined price of every tier and enchant");
        await ring(p, p.locator(".rc-price-table-wrap, .rc-price-table").first(), 2600);
        await wait(p, 2600);
        await caption(p, "Know a better price? Type it", "Your own number replaces the market's");
        await soft("price edit", async () => {
          const cell = p.locator("input.rc-table-input").nth(6);
          await glide(p, cell);
          await p.keyboard.press("Control+A");
          await p.keyboard.type("2100", { delay: 150 });
          await p.keyboard.press("Tab");
        });
        await wait(p, 1200);
        await caption(p, "Where you refine", "Each city refines one material with a bonus: hide in Martlock");
        await soft("cities", async () => {
          await choose(p, p.locator("select.rc-input").nth(1), "Martlock");
          await wait(p, 800);
          await choose(p, p.locator("select.rc-input").nth(3), "focus");
        });
        await wait(p, 1200);
        await caption(p, "The return rate", "Bonus city + focus: over half of the raw material comes back");
        await soft("return", () => ring(p, p.locator(".rc-return-card").first(), 2400));
        await wait(p, 2400);
        await scrollTo(p, p.locator(".rc-summary-bar").first(), 90, 1400);
        await caption(p, "See what pays", "Every tier: cost, return, fees, tax and profit");
        await ringView(p, p.locator(".table-wrap").first(), 2600);
        await wait(p, 2600);
        await caption(p, "Find your material", "Search the results: here leather, refined from hide");
        await soft("search", () => typeInto(p, p.locator(".rc-result-search input").first(), "leather", 140));
        await wait(p, 1300);
        await caption(p, "Click a row: the details", "Return, focus cost, profit per focus, the bonus city");
        await soft("row", () => glide(p, p.locator("tr.high-density-row:not(.rc-stack-row)").first(), { fx: 0.5 }));
        await wait(p, 600);
        await soft("insight", () => ring(p, p.locator(".side-card").first(), 2600));
        await wait(p, 2800);
        await caption(p, "Buy the lower tier or refine it?", "Standard buys it · Stacking refines it yourself, step by step");
        await glide(p, p.locator(".rc-logic-seg button", { hasText: "Stacking" }).first());
        await wait(p, 1500);
        // Only stacking rows with a self-refined step open the path modal: try a few.
        const modal = p.locator(".rc-modal");
        const stackRows = p.locator("tr.rc-stack-row");
        const tries = Math.min(await stackRows.count(), 6);
        for (let i = 0; i < tries && !(await modal.count()); i++) {
          await soft("stack row", () => glide(p, stackRows.nth(i), { fx: 0.2 }));
          await wait(p, 600);
        }
        if (await modal.count()) {
          await caption(p, "The path, step by step", "Buy the cheapest start, refine one tier at a time");
          await wait(p, 3200);
          await soft("close modal", () => glide(p, p.locator(".rc-modal-close").first()));
          await wait(p, 600);
        } else console.log("  skip path modal: no stacking row opened it");
        await glide(p, p.locator(".rc-logic-seg button", { hasText: "All" }).first());
        await wait(p, 1500);
      };
    }
  },

  "food-potion-crafter": {
    async open(p) {
      await p.goto(`${BASE}/food-potion-crafter`, { waitUntil: "domcontentloaded" });
      await p.locator("tr.fp-clickable-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1500);
      return async () => {
        await caption(p, "Food or potions", "The scanner lists every recipe with today's prices");
        await ring(p, p.locator(".fp-category-tab").first(), 1800);
        await wait(p, 1400);
        await glide(p, p.locator(".fp-category-tab", { hasText: "POTION SCANNER" }).first());
        await wait(p, 1600);
        await glide(p, p.locator(".fp-category-tab", { hasText: "COOKING SCANNER" }).first());
        await wait(p, 1400);
        await caption(p, "Pick your tier", "Only the tier you can cook, here T6");
        await glide(p, p.locator("button.chip", { hasText: /^T6$/ }).first());
        await wait(p, 1400);
        await caption(p, "Hide what loses silver", "Only recipes that make a profit stay");
        await glide(p, p.getByText("Hide losses").first());
        await wait(p, 1500);
        const rows = p.locator("tr.fp-clickable-row");
        await caption(p, "Best first", "Profit, profit %, silver per focus and how many sell a day");
        await ring(p, rows.first(), 2600);
        for (const fx of [0.5, 0.75, 0.92]) {
          await hover(p, rows.first(), fx);
          await wait(p, 600);
        }
        await wait(p, 800);
        // the row among the first ten that sells the most a day
        const best = await rows.evaluateAll((trs) => {
          // Skip rows flagged "unrealistic" and one-ingredient recipes: they make a poor example.
          const sold = trs.slice(0, 10).map((tr) => {
            const text = tr.innerText;
            const ing = Number((text.match(/(\d+)\s*ingredient/i) || [])[1] || 0);
            if (/unrealistic/i.test(text) || ing < 2) return -1;
            return Number(tr.cells[tr.cells.length - 1].innerText.replace(/[^0-9]/g, "")) || 0;
          });
          return sold.indexOf(Math.max(...sold));
        });
        await caption(p, "Check it sells", "Pick a recipe the market buys every day");
        await hover(p, rows.nth(best), 0.95);
        await ring(p, rows.nth(best), 2400);
        await wait(p, 2400);
        await caption(p, "Open it", "The crafter: every ingredient, its price, the profit of one craft");
        await glide(p, rows.nth(best), { fx: 0.15 });
        await wait(p, 1600);
        await soft("workbench", async () => {
          const bench = p.locator(".fp-workbench-inline").first();
          await scrollTo(p, bench, 80, 1300);
          await caption(p, "Every ingredient priced", "How many, the price of each, change any price you know better");
          await ring(p, p.locator(".fp-ingredient-list").first(), 2600);
          await wait(p, 2800);
          await caption(p, "The profit of one craft", "After the return rate, station fee and tax");
          await ring(p, p.locator(".fp-summary-hero").first(), 2600);
          await wait(p, 2800);
        });
      };
    }
  },

  dashboard: {
    async open(p) {
      await p.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
      await p.locator("article.card.card-box").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await soft("ok", () => p.click('button:has-text("OK")', { timeout: 2000 }));
      await wait(p, 1500);
      return async () => {
        await caption(p, "Buy cheap in a city, sell to the Black Market", "Every day the dashboard lists the deals");
        await wait(p, 1800);
        await scrollTo(p, p.locator(".chart-panel").first(), 120, 1300);
        await caption(p, "How flipping went lately", "Average profit of the deals over a week, a month, a year");
        await soft("range", () => glide(p, p.locator("button.range-btn", { hasText: "1M" }).first()));
        await wait(p, 1800);
        await caption(p, "Pick a city", "Where you buy: only its deals stay");
        await choose(p, p.locator("select.city-select").first(), "Martlock");
        await wait(p, 1800);
        await scrollTo(p, p.locator(".filters-wrap").first(), 90, 1200);
        await caption(p, "Filter what you want", "A tier, a minimum profit %, a top price you can pay");
        await glide(p, p.locator("button.tier-btn", { hasText: "Tier 5" }).first());
        await wait(p, 900);
        await typeInto(p, p.locator(".filter-field input").nth(0), "20", 160);
        await typeInto(p, p.locator(".filter-field input").nth(1), "50000", 140);
        await glide(p, p.locator(".filter-btn-primary").first());
        await wait(p, 1500);
        await caption(p, "Sort by silver", "The most silver per item first");
        await glide(p, p.locator(".filter-btn-secondary").first());
        await wait(p, 1500);
        await scrollTo(p, p.locator("article.card.card-box").first(), 110, 1200);
        const card = p.locator("article.card.card-box").first();
        await caption(p, "Buy here", "The city and what an item costs there");
        await ring(p, card, 7600);
        await hover(p, card.locator(".row").nth(1), 0.5);
        await wait(p, 2200);
        await caption(p, "Sell to the Black Market", "What the Black Market pays for it in Caerleon");
        await hover(p, card.locator(".row").nth(2), 0.5);
        await wait(p, 2400);
        await caption(p, "How many sell a day", "Carry only what the Black Market buys");
        await hover(p, card.locator(".row").nth(3), 0.5);
        await wait(p, 2600);
        await caption(p, "Few sales? Carry fewer", "Check sold a day before you buy a stack");
        await hover(p, p.locator("article.card.card-box").nth(1));
        await ring(p, p.locator("article.card.card-box").nth(1), 2600);
        await wait(p, 2800);
      };
    }
  },

  "gold-tracker": {
    async open(p) {
      await p.goto(`${BASE}/gold-tracker`, { waitUntil: "domcontentloaded" });
      await p.locator(".gt-price-row").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1500);
      return async () => {
        await caption(p, "The gold price right now", "Silver per gold, updated every hour");
        await ring(p, p.locator(".gt-quote").first(), 2600);
        await wait(p, 2600);
        await caption(p, "Every hour on the chart", "Hover it for the price at that time");
        const chart = await p.locator(".gt-stage svg").first().boundingBox();
        await p.mouse.move(chart.x + chart.width * 0.1, chart.y + chart.height * 0.5, { steps: 20 });
        await p.mouse.move(chart.x + chart.width * 0.92, chart.y + chart.height * 0.5, { steps: 80 });
        await wait(p, 500);
        await caption(p, "Look back", "24 hours up to 90 days, with low, high and average");
        await glide(p, p.locator(".gt-stage button", { hasText: "30D" }).first());
        await wait(p, 1300);
        await glide(p, p.locator(".gt-stage button", { hasText: "90D" }).first());
        await wait(p, 1000);
        await ring(p, p.locator(".gt-stage").first(), 2000);
        await wait(p, 1600);
        await caption(p, "Europe, America or Asia", "Each server has its own price");
        await glide(p, p.locator(".gt-stage button", { hasText: "America" }).first());
        await wait(p, 1500);
        await glide(p, p.locator(".gt-stage button", { hasText: "Europe" }).first());
        await wait(p, 1000);
        await scrollTo(p, p.locator(".gt-duo").first(), 120, 1200);
        await caption(p, "Buy now or wait?", "Where today's price stands against the last 30 days");
        await ring(p, p.locator(".gt-signal").first(), 2600);
        await wait(p, 2600);
        await caption(p, "Convert gold and silver", "3750 gold is 30 days of Albion premium");
        await glide(p, p.locator(".gt-converter input").first());
        await p.keyboard.press("Control+A");
        await p.keyboard.type("3750", { delay: 160 });
        await wait(p, 600);
        await ring(p, p.locator(".gt-converter").first(), 2400);
        await wait(p, 2600);
        await caption(p, "When gold is cheapest", "Market details: the best hour and weekday to buy");
        await soft("details", async () => {
          await glide(p, p.locator("summary", { hasText: "Market details" }).first());
          await wait(p, 700);
          await scrollTo(p, p.locator(".gt-fold-grid").first(), 120, 1200);
          await ring(p, p.locator(".gt-fold-grid").first(), 2800);
          await hover(p, p.locator(".gt-bar").nth(8));
          await wait(p, 900);
          await hover(p, p.locator(".gt-bar").nth(18));
        });
        await wait(p, 2200);
      };
    }
  },

  "loot-split": {
    async open(p) {
      await p.goto(`${BASE}/loot-split`, { waitUntil: "domcontentloaded" });
      await p.locator(".ls-drop").first().waitFor({ timeout: 60000 });
      await tidy(p);
      await wait(p, 1200);
      return async () => {
        await caption(p, "Paste the chest log", "In the guild chest: Log, then Copy · here: Ctrl + V");
        await hover(p, p.locator(".ls-drop").first());
        await ring(p, p.locator(".ls-drop").first(), 2600);
        await wait(p, 2600);
        await caption(p, "No log at hand? Try the example", "A real chest log of two players");
        await glide(p, p.getByText("Try an example").first());
        await p.locator(".ls-picker").first().waitFor({ timeout: 20000 });
        await wait(p, 1000);
        await caption(p, "Pick your run", "Count only the part of the log you are splitting");
        await ring(p, p.locator(".ls-picker").first(), 2400);
        await wait(p, 800);
        await soft("preset all", () => glide(p, p.locator(".ls-presets button", { hasText: "Everything" }).first()));
        await wait(p, 1200);
        await soft("preset last", () => glide(p, p.locator(".ls-presets button", { hasText: "Last run" }).first()));
        await wait(p, 1200);
        await caption(p, "Split it", "Every item priced with today's market");
        await glide(p, p.locator(".ls-go").first());
        await p.locator(".ls-hero").first().waitFor({ timeout: 20000 });
        await wait(p, 1000);
        await caption(p, "What the chest is worth", "After tax, and where each part sells");
        await ring(p, p.locator(".ls-hero").first(), 2600);
        await wait(p, 2600);
        await caption(p, "Every item valued", "Each stack with the silver it brings");
        await ring(p, p.locator(".ls-card").first(), 2400);
        for (const n of [0, 2, 4]) {
          await soft("tile", () => hover(p, p.locator(".ls-tile").nth(n)));
          await wait(p, 600);
        }
        await wait(p, 600);
        await caption(p, "Sell fast or for the most", "Fast: sold right away · Max: sell orders, more silver, you wait");
        await glide(p, p.locator(".ls-seg button", { hasText: "Max" }).first());
        await wait(p, 1600);
        await glide(p, p.locator(".ls-seg button", { hasText: "Fast" }).first());
        await wait(p, 1000);
        await caption(p, "Repairs paid back first", "Type what each player paid for repairs");
        const inputs = p.locator(".ls-split .ls-input input");
        await typeInto(p, inputs.nth(1), "50000", 140);
        await wait(p, 1300);
        await caption(p, "Then the guild's cut", "A share for the guild, the rest split by share %");
        await typeInto(p, inputs.nth(4), "10", 180);
        await wait(p, 1000);
        await ring(p, p.locator(".ls-split").first(), 2400);
        await wait(p, 2400);
        await caption(p, "Ready for Discord", "One click copies the split for your guild chat");
        await glide(p, p.locator(".ls-discord").first());
        await wait(p, 2400);
      };
    }
  }
};
