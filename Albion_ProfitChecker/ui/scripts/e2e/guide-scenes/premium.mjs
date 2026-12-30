// Guide clip scenes of the premium tools (record-guide-demos.mjs): signed in with the made-up premium
// session and the cached live snapshot, in the three steps of each guide. still(n, what, width) takes
// the picture of step n.
import { BASE, caption, glide, say, scrollBy, scrollTo, tidy, typeInto } from "../demoKit.mjs";

/** A button of one of the settings' segmented groups (Seg in city-crafter/kit.tsx). */
const seg = (p, group, name) => p.getByRole("group", { name: group, exact: true }).getByRole("button", { name, exact: true });
const wait = (p, ms) => p.waitForTimeout(ms);

/** Opens a premium tool and waits for its list. */
async function openTool(p, path, ready) {
  await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await p.locator(ready).first().waitFor({ timeout: 60000 });
  await tidy(p);
  await wait(p, 3000);
}

export const PREMIUM_SCENES = {
  "city-flipper": {
    premium: true,
    async open(p) {
      await openTool(p, "/city-flipper", ".jt-row");
      return async (still) => {
        const pick = (n) => p.locator(".jy-route .cp").nth(n);
        await say(p, 1, "Where do you buy, where do you sell?", "Two fields, that is all", p.locator(".jy-route").first(), 2400);
        await glide(p, pick(0).locator(".cp-now"));
        await wait(p, 1000);
        await still(1, pick(0).locator(".cp-list"));
        await glide(p, pick(0).locator(".cp-list button", { hasText: "Martlock" }).first());
        await wait(p, 1900);
        await caption(p, "Or click the map", "The number: what a city is worth a day", 1);
        await glide(p, p.locator("button.jy-tag").first());
        await wait(p, 2000);
        await glide(p, pick(0).locator(".cp-now"));
        await wait(p, 500);
        await glide(p, pick(0).locator(".cp-list button").first());
        await wait(p, 1500);
        const row = p.locator(".jt-row").first();
        await say(p, 2, "The best profit is on top", "Under each price: how old it is", row, 3000);
        await still(2, row, 900);
        await caption(p, "Click it for the details", "What you pay, what you get, every market", 2);
        await glide(p, row);
        await wait(p, 3000);
        await glide(p, row);
        await wait(p, 500);
        await caption(p, "Let it pack your trip", "Open My trip", 3);
        await glide(p, p.locator(".jy-tabs button", { hasText: "My trip" }).first());
        await wait(p, 1500);
        await say(p, 3, "How much silver, how many slots?", "It packs what brings the most for that", p.locator(".jy-set").first(), 2800);
        await glide(p, p.locator(".jy-set button", { hasText: /^96$/ }).first());
        await wait(p, 1500);
        await caption(p, "Tick off what you bought", "City by city", 3);
        for (const n of [0, 1]) {
          await glide(p, p.locator(".jy-tick").nth(n), { fx: 0.5 });
          await wait(p, 600);
        }
        await still(3, p.locator(".jy-set").first(), 900);
        await wait(p, 1600);
      };
    }
  },

  "enchant-flipper": {
    premium: true,
    async open(p) {
      await openTool(p, "/enchant-flipper", ".ef-ladder");
      return async (still) => {
        const row = (n) => p.locator(".cc-item button.cc-row").nth(n);
        const route = p.locator(".ef-route").first();
        await say(p, 1, "Where do you buy and sell?", "The same city: nothing to carry", route, 2600);
        await still(1, route, 760);
        await caption(p, "Click an item", "The stairs on the right follow", 2);
        await glide(p, row(1));
        await wait(p, 1600);
        await glide(p, row(0));
        await wait(p, 1400);
        const stairs = p.locator(".ef-ladder").first();
        await say(p, 2, "Each stair is one enchantment", "Between them: how many runes, souls or relics", stairs, 3600);
        await still(2, stairs, 700);
        const list = p.locator(".ef-side .cc-detail > *").first();
        await list.scrollIntoViewIfNeeded();
        await wait(p, 500);
        await say(p, 3, "This is what you buy", "And this is what is left", list, 3400);
        await still(3, list, 760);
        await say(p, 3, "Buy it, enchant it, sell it", "Enchanting never fails", null, 2400);
      };
    }
  },

  "city-crafter": {
    premium: true,
    async open(p) {
      await openTool(p, "/city-crafter", ".cc-item .cc-row");
      return async (still) => {
        const city = (name) => p.locator("button.hz-zone", { hasText: name }).first();
        await say(p, 1, "Pick your city", "Below it: what crafting there earns a day", p.locator(".hz").first(), 2600);
        await glide(p, city("Martlock"));
        await wait(p, 1800);
        await still(1, p.locator(".hz").first(), 1280);
        await glide(p, city("Lymhurst"));
        await wait(p, 1500);
        await scrollTo(p, p.locator(".cc-results-head").first(), 100, 1000);
        const row = p.locator(".cc-item button.cc-row").first();
        await say(p, 2, "Take one from the top", "Cost, selling price, profit, how many sell a day", row, 3200);
        await still(2, row, 1280);
        await caption(p, "Click it for the shopping list", "", 3);
        await glide(p, row, { fx: 0.2 });
        await wait(p, 1300);
        await scrollTo(p, p.locator(".cc-item.is-open").first(), 100, 800);
        const list = p.locator(".cc-item.is-open .cc-detail").first();
        await say(p, 3, "Left: what you buy", "Each material, how many, and where", p.locator(".cc-item.is-open .cc-shop").first(), 3000);
        await still(3, list, 1000);
        await scrollBy(p, 180, 700);
        await say(p, 3, "Right: what you keep", "After the fee and the tax", p.locator(".cc-item.is-open .cc-sum").last(), 3000);
      };
    }
  },

  "focus-planner": {
    premium: true,
    async open(p) {
      await openTool(p, "/focus-planner", ".fs-card");
      return async (still) => {
        const top = p.locator(".fh").first();
        await caption(p, "How much focus do you have?", "Type it in", 1);
        await typeInto(p, top.locator("input").first(), "20000", 160);
        await wait(p, 1500);
        await say(p, 1, "So much silver it can bring", "", p.locator(".fh-box.is-gain").first(), 2400);
        await still(1, top, 1000);
        await scrollTo(p, p.locator(".fp-sub").first(), 90, 1000);
        const card = p.locator(".fs-card").first();
        await say(p, 2, "Start with step 1", "The city, the item, and how often", card, 3200);
        await still(2, p.locator("ol.fs").first(), 1280);
        await caption(p, "Then 2, then 3", "The best use of your focus comes first", 2);
        await glide(p, p.locator(".fs-card").nth(1), { click: false, fx: 0.4 });
        await wait(p, 700);
        await glide(p, p.locator(".fs-card").nth(2), { click: false, fx: 0.4 });
        await wait(p, 1280);
        await caption(p, "Click a step", "Its materials open below", 3);
        await glide(p, card, { fx: 0.4 });
        await wait(p, 1200);
        const list = p.locator(".fs-detail").first();
        await scrollTo(p, list, 110, 900);
        await say(p, 3, "Buy this, switch on focus, craft", "Sell it in the same city", list, 3600);
        await still(3, list, 1280);
      };
    }
  }
};
