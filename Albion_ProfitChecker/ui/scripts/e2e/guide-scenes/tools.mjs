// Guide clip scenes of the free tools (record-guide-demos.mjs): each walks through the tool in the three
// steps of its guide (quick.steps in src/shared/content/toolContent.json). Signed out, real data.
// still(n, what, width) takes the picture of step n.
import { BASE, button, caption, glide, say, scrollTo, tidy, typeInto } from "../demoKit.mjs";

const wait = (p, ms) => p.waitForTimeout(ms);
const hover = (p, locator, fx) => glide(p, locator, { click: false, fx });

async function openTool(p, path, ready) {
  await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await p.locator(ready).first().waitFor({ timeout: 60000 });
  await tidy(p);
  await wait(p, 2500);
}

/** Among the first ten lines of a list the one that sells the most a day (the last number in it). */
const bestSeller = (rows) =>
  rows.evaluateAll((all) => {
    const sold = all.slice(0, 10).map((tr) => (/unrealistic/i.test(tr.innerText) ? -1 : Number(tr.querySelector(".fp-cell-sold")?.textContent.replace(/\D/g, "")) || 0));
    return sold.indexOf(Math.max(...sold));
  });

/** Picks a value in a <select>: the cursor goes there first, so the viewer sees what changed. */
async function choose(p, select, value) {
  await hover(p, select);
  await select.selectOption(value);
}

/** The Crafting Calculator's craft city and sell city. */
const craftCity = (p) => p.locator("select.detail-input").nth(0);
const sellCity = (p) => p.locator("select.detail-input").nth(1);

export const TOOL_SCENES = {
  prices: {
    async open(p) {
      await openTool(p, "/prices", ".pc-search.is-hero input");
      return async (still) => {
        const box = p.locator(".pc-search.is-hero input");
        await caption(p, "Type in a name", "“5.1 bag” means: tier 5 with one enchantment", 1);
        await wait(p, 800);
        await typeInto(p, box, "5.1 bag", 150);
        await wait(p, 1300);
        await still(1, p.locator(".pc-search.is-hero").first());
        await p.keyboard.press("Enter");
        await p.locator(".pl li").first().waitFor({ timeout: 30000 });
        await wait(p, 1500);
        const tags = p.locator(".pl").first();
        await say(p, 2, "Read the price tags", "Cheapest on the left. Below: how old the price is", tags, 3200);
        await still(2, tags);
        await say(p, 2, "The light tag is the Black Market", "That much it pays you, at once", p.locator(".pl li.is-sell").first(), 2600);
        await scrollTo(p, p.locator(".pc-stats").first(), 150, 900);
        await say(p, 2, "Is it worth reselling?", "Flip does the sum for you, tax included", p.locator(".pc-stat.is-flip").first(), 2600);
        const history = p.locator("section.pc-card", { hasText: "Price history" }).first();
        await scrollTo(p, history, 90, 1200);
        await caption(p, "Look at the days before", "Move the mouse over the lines", 3);
        const r = await history.boundingBox();
        await p.mouse.move(r.x + r.width * 0.15, r.y + r.height * 0.5, { steps: 20 });
        await p.mouse.move(r.x + r.width * 0.8, r.y + r.height * 0.5, { steps: 70 });
        await wait(p, 1200);
        await still(3, history, 1000);
        await wait(p, 1200);
      };
    }
  },

  "bm-crafter": {
    async open(p) {
      await openTool(p, "/bm-crafter", ".bm-table tbody tr.bm-clickable-row");
      return async (still) => {
        const row = (n) => p.locator(".bm-table tbody tr.bm-clickable-row").nth(n);
        const chip = (name) => p.locator("button.chip", { hasText: new RegExp(`^${name}$`) }).first();
        await say(p, 1, "Pick the city you craft in", "Open it and choose yours", p.locator(".cp").first(), 2000);
        await glide(p, p.locator(".cp-now").first());
        await wait(p, 900);
        await still(1, p.locator(".cp-list").first());
        await glide(p, p.locator(".cp-list button", { hasText: "Martlock" }).first());
        await wait(p, 1200);
        await caption(p, "Pick the tiers you can craft", "Here T5 and T6", 1);
        await glide(p, chip("T5"));
        await wait(p, 500);
        await glide(p, chip("T6"));
        await wait(p, 1600);
        await say(p, 2, "The best stands on top", "Profit: what one item brings after all costs", row(0), 2800);
        await still(2, p.locator(".bm-table").first(), 1000);
        await hover(p, row(0).locator(".bm-cell-sold, td.center").first(), 0.5);
        await say(p, 2, "Check Sold a day", "It tells you how many you can get rid of", null, 2200);
        await caption(p, "Move the mouse down the list", "The plan on the right follows", 3);
        for (const n of [1, 2, 3]) {
          await hover(p, row(n), 0.3);
          await wait(p, 900);
        }
        const plan = p.locator(".bp").first();
        await say(p, 3, "This is your plan", "Materials, their price, the cost and what is left", plan, 3400);
        await still(3, plan);
      };
    }
  },

  "crafting-calculator": {
    async open(p) {
      await openTool(p, "/crafting-calculator", "tr.sub-row");
      return async (still) => {
        await say(p, 1, "Click the picture", "Then type the name of your item", p.locator(".cm-item").first(), 2000);
        await glide(p, p.locator(".cm-item button, button.cm-item").first());
        await p.locator(".cc-picker-search").first().waitFor();
        await wait(p, 400);
        await typeInto(p, p.locator(".cc-picker-search").first(), "soldier armor", 110);
        await wait(p, 700);
        await still(1, p.locator(".cc-picker-item").first());
        await glide(p, p.locator(".cc-picker-item").first());
        await wait(p, 1300);
        await caption(p, "Where do you craft?", "Bridgewatch is the best city for plate armor", 2);
        await choose(p, craftCity(p), "Bridgewatch");
        await wait(p, 1200);
        await caption(p, "And where do you sell?", "Any city, or the Black Market", 2);
        await choose(p, sellCity(p), "Bridgewatch");
        await wait(p, 1400);
        await still(2, p.locator(".cc-grid-2", { has: p.locator("select.detail-input") }).first());
        const map = p.locator(".cm").first();
        await say(p, 3, "Green earns, red loses", "Down: the tier. Across: the enchantment", p.locator(".cm-map").first(), 3200);
        await still(3, map);
        const best = p.locator(".cm-map button");
        const n = await best.evaluateAll((all) => {
          const gain = all.map((b) => (/\+/.test(b.textContent) ? Number(b.textContent.replace(/[^\d]/g, "")) : 0));
          return gain.indexOf(Math.max(...gain.filter((g) => g < 150)));
        });
        await caption(p, "Click a green field", "The table jumps to it", 3);
        await glide(p, best.nth(Math.max(n, 0)));
        await wait(p, 2200);
        const costs = p.locator(".materials-card").first();
        await costs.scrollIntoViewIfNeeded();
        await wait(p, 500);
        await say(p, 3, "What you need for it", "Every material and what it costs", costs, 3000);
      };
    }
  },

  "refining-calculator": {
    async open(p) {
      await openTool(p, "/refining-calculator", ".sm-pot");
      return async (still) => {
        const tab = (name) => p.locator(".sm-tabs button", { hasText: name }).first();
        await caption(p, "Pick your material", "Ore, wood, fiber, hide or stone", 1);
        for (const name of ["Wood", "Fiber", "Hide"]) {
          await glide(p, tab(name));
          await wait(p, 900);
        }
        await still(1, p.locator(".sm-tabs").first(), 1280);
        const [city, profile] = [p.locator("select.rc-input", { has: p.locator("option", { hasText: "Martlock" }) }).nth(1), p.locator("select.rc-input", { has: p.locator("option[value=focus]") }).first()];
        await caption(p, "Set the city you refine in", "Martlock is the best one for hide", 2);
        await scrollTo(p, city, 330, 900);
        await choose(p, city, "Martlock");
        await wait(p, 1500);
        await still(2, city, 700);
        await caption(p, "Do you use focus?", "Then more than half of the material comes back", 2);
        await profile.scrollIntoViewIfNeeded();
        await choose(p, profile, "focus");
        await wait(p, 1800);
        await scrollTo(p, p.locator(".sm").first(), 80, 1000);
        await say(p, 3, "The fuller the pot, the better", "Below it: what one piece brings", p.locator(".sm-line").first(), 3000);
        const pots = p.locator(".sm-line li button");
        const best = await pots.evaluateAll((all) => {
          const fill = all.map((b) => parseFloat(b.querySelector(".sm-pot")?.style.getPropertyValue("--fill")) || 0);
          return fill.indexOf(Math.max(...fill));
        });
        await still(3, p.locator(".sm-line").first(), 1280);
        await caption(p, "Click the fullest one", "Its details open", 3);
        await glide(p, pots.nth(best));
        await wait(p, 1000);
        const side = p.locator(".side-card").first();
        await side.scrollIntoViewIfNeeded();
        await wait(p, 600);
        await say(p, 3, "What goes in, what is left", "All fees and taxes are in the sum", side, 3200);
      };
    }
  },

  "food-potion-crafter": {
    async open(p) {
      await openTool(p, "/food-potion-crafter", ".sh li");
      return async (still) => {
        const tab = (name) => p.locator("button", { hasText: name }).first();
        await caption(p, "Food or potions?", "Choose the scanner on top", 1);
        await glide(p, tab(/Potion Scanner/i));
        await wait(p, 1700);
        await glide(p, tab(/Cooking Scanner/i));
        await wait(p, 1300);
        const shelf = p.locator(".sh").first();
        await say(p, 1, "The best of today", "Big number: silver a day. Below: what one brings", shelf, 3200);
        await still(1, shelf, 1280);
        await caption(p, "Pick the tiers you can cook", "Here T6, and no losses", 2);
        await scrollTo(p, p.locator(".fp-filter-grid").first(), 200, 900);
        await glide(p, p.locator("button.chip", { hasText: /^T6$/ }).first());
        await wait(p, 600);
        await glide(p, p.getByText("Hide losses").first());
        await wait(p, 1300);
        await still(2, p.locator(".fp-filter-grid").first(), 1280);
        await scrollTo(p, p.locator(".fp-summary-bar").first(), 90, 1000);
        const rows = p.locator("tr.fp-clickable-row");
        const row = rows.nth(await bestSeller(rows));
        await say(p, 2, "Does it sell?", "The last column says how many go in a day", row, 2600);
        await caption(p, "Open a recipe", "Click its line", 3);
        await glide(p, row, { fx: 0.2 });
        await p.locator(".fp-workbench-inline").first().waitFor();
        await wait(p, 1200);
        await scrollTo(p, p.locator(".fp-workbench-inline").first(), 80, 1200);
        const parts = p.locator(".fp-ingredient-list").first();
        await say(p, 3, "Buy these ingredients", "You can type in your own price", parts, 3000);
        await still(3, p.locator(".fp-workbench-inline .detail-grid-12").first(), 1280);
        await say(p, 3, "And this is left for you", "After the fee and the tax", p.locator(".fp-summary-card").first(), 3000);
      };
    }
  },

  dashboard: {
    async open(p) {
      await openTool(p, "/dashboard", ".dt-row");
      return async (still) => {
        const cities = p.locator("nav.ct").first();
        await say(p, 1, "Which city are you in?", "The number: what its deals are worth a day", cities, 2800);
        await still(1, cities, 900);
        await glide(p, cities.locator("button", { hasText: "Martlock" }).first());
        await wait(p, 1600);
        await caption(p, "Only cheap items?", "Open Filters and set the most you want to pay", 2);
        await glide(p, p.locator(".fl-open-btn").first());
        await wait(p, 700);
        await typeInto(p, p.getByRole("textbox", { name: /Max cost/ }).first(), "50000", 120);
        await wait(p, 900);
        await p.keyboard.press("Escape");
        await wait(p, 900);
        // one that sells well, as the guide advises
        const rows = p.locator(".dt-row");
        const row = rows.nth(await rows.evaluateAll((all) => Math.max(1, all.findIndex((one, i) => i > 0 && parseFloat(one.innerText.split(/\n|\t/).map((t) => t.trim()).filter((t) => /^\d+(\.\d)?$/.test(t)).at(-1)) >= 5))));
        await say(p, 2, "One line is one deal", "You pay · the Black Market pays · sold a day · profit", row, 3400);
        await still(2, row, 900);
        await caption(p, "Click it", "Everything about it stands on the right", 3);
        await glide(p, row, { fx: 0.3 });
        await wait(p, 1400);
        const calc = p.locator(".ds-calc").first();
        await say(p, 3, "Type in the price you see in the game", "It says what you keep after tax", calc, 2200);
        const price = calc.locator("input").first();
        await glide(p, price);
        await p.keyboard.press("Control+A");
        const was = Number((await price.inputValue()).replace(/\D/g, "")) || 20000;
        await p.keyboard.type(String(Math.round((was * 1.1) / 100) * 100), { delay: 150 });
        await wait(p, 1800);
        await still(3, calc, 700);
        await say(p, 3, "Buy it, carry it to Caerleon, sell it", "Look out: the last road is dangerous", null, 2800);
      };
    }
  },

  "gold-tracker": {
    async open(p) {
      await openTool(p, "/gold-tracker", ".gt-price-row");
      return async (still) => {
        const stage = p.locator(".gt-stage").first();
        await say(p, 1, "So much is one gold", "In silver, right now", p.locator(".gt-quote").first(), 2600);
        await still(1, p.locator(".gt-quote").first());
        await caption(p, "Each server has its own price", "Pick yours", 1);
        await glide(p, stage.locator("button", { hasText: "America" }).first());
        await wait(p, 1300);
        await glide(p, stage.locator("button", { hasText: "Europe" }).first());
        await wait(p, 1000);
        await caption(p, "Cheap or expensive?", "Look at the last 30 days", 2);
        await glide(p, stage.locator("button", { hasText: "30D" }).first());
        await wait(p, 1200);
        const chart = await stage.locator("svg").first().boundingBox();
        await p.mouse.move(chart.x + chart.width * 0.15, chart.y + chart.height * 0.5, { steps: 20 });
        await p.mouse.move(chart.x + chart.width * 0.85, chart.y + chart.height * 0.5, { steps: 80 });
        await wait(p, 900);
        await still(2, p.locator(".gt-chart").first(), 1280);
        await scrollTo(p, p.locator(".gt-duo").first(), 150, 1280);
        await say(p, 2, "Or just read the answer", "Today against the last 30 days", p.locator(".gt-signal").first(), 2800);
        await caption(p, "What does Premium cost?", "Type 3750: that is 30 days", 3);
        await glide(p, p.locator(".gt-converter input").first());
        await p.keyboard.press("Control+A");
        await p.keyboard.type("3750", { delay: 170 });
        await wait(p, 900);
        const sum = p.locator(".gt-converter").first();
        await say(p, 3, "So much silver you need", "", sum, 2800);
        await still(3, sum);
      };
    }
  },

  "loot-split": {
    async open(p) {
      await openTool(p, "/loot-split", ".ls-drop");
      return async (still) => {
        const drop = p.locator(".ls-drop").first();
        await say(p, 1, "Paste the chest log", "In the game: chest, Log, Copy. Here: Ctrl + V", drop, 3000);
        await still(1, drop);
        await caption(p, "No log yet?", "Try the example first", 1);
        await glide(p, p.getByText("Try an example").first());
        const picker = p.locator(".ls-picker").first();
        await picker.waitFor({ timeout: 20000 });
        await wait(p, 1300);
        await say(p, 2, "Which run was it?", "Each block is one run. Take only yours", picker.locator(".ls-axis"), 2800);
        await still(2, picker);
        await glide(p, p.locator(".ls-go").first());
        await p.locator(".ls-hero").first().waitFor({ timeout: 20000 });
        await wait(p, 1400);
        await say(p, 3, "So much is the loot worth", "Priced with today's market", p.locator(".ls-hero").first(), 2600);
        const split = p.locator(".ls-split").first();
        await split.scrollIntoViewIfNeeded();
        await caption(p, "Who paid for repairs?", "They get it back first", 3);
        await typeInto(p, split.locator(".ls-repair input").first(), "50000", 120);
        await wait(p, 1000);
        await caption(p, "What does the guild keep?", "Here 10%", 3);
        // a number field: select what is there and type over it (clearing it puts the 0 back)
        await glide(p, split.locator(".ls-guild input").first());
        await p.keyboard.press("Control+A");
        await p.keyboard.type("10", { delay: 180 });
        await wait(p, 1000);
        await say(p, 3, "Everybody's share", "One click copies it for Discord", split, 3000);
        await still(3, split, 800);
        await glide(p, p.locator(".ls-discord").first());
        await wait(p, 1600);
      };
    }
  }
};
