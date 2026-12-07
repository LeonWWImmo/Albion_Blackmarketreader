// Guide clip scenes of the premium tools (record-guide-demos.mjs): signed in with the made-up premium
// session and the cached live snapshot. Each also takes its guide's three step pictures (still(n)).
import { BASE, bringUp, button, caption, glide, ring, scrollBy, scrollTo, tidy, typeInto } from "../demoKit.mjs";

/** A button of one of the settings' segmented groups (Seg in city-crafter/kit.tsx). */
const seg = (p, group, name) => p.getByRole("group", { name: group, exact: true }).getByRole("button", { name, exact: true });

/** Opens a premium tool and waits for its list. */
async function openTool(p, path, ready = ".cc-item") {
  await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await p.locator(ready).first().waitFor({ timeout: 60000 });
  await tidy(p);
  await p.waitForTimeout(1800);
}

export const PREMIUM_SCENES = {
  "city-flipper": {
    premium: true,
    stills: true,
    async open(p) {
      await openTool(p, "/city-flipper");
      return async (still) => {
        await caption(p, "The City Flipper", "Every item in all 8 markets, from the prices of the last 30 minutes");
        await p.waitForTimeout(1600);
        await ring(p, p.locator(".cf-hero-main").first(), 2600);
        await caption(p, "What the flips pay today", "All flips added up, after tax and fees");
        await p.waitForTimeout(2600);

        await caption(p, "1 · Pick the city you buy in", "Each city shows what its flips make a day");
        for (const i of [1, 2, 3]) {
          await glide(p, p.locator(".cf-city").nth(i), { click: false });
          await p.waitForTimeout(400);
        }
        await glide(p, p.locator(".cf-city").nth(4));
        // the counter rolls to the city's total first
        await p.waitForTimeout(2600);
        await still(1);

        await scrollTo(p, p.locator(".cc-filters").first(), 80);
        await caption(p, "2 · Choose how you sell", "Instantly into the best buy order, or a sell order at the cheapest listing");
        await ring(p, p.getByRole("group", { name: "Sell in cities", exact: true }), 2200);
        await glide(p, seg(p, "Sell in cities", "Instantly"));
        await p.waitForTimeout(1600);
        await glide(p, seg(p, "Sell in cities", "Sell order"));
        await p.waitForTimeout(1200);
        await caption(p, "Your tax", "4 % with Albion premium, 8 % without");
        await glide(p, seg(p, "Tax", "4 %"));
        await p.waitForTimeout(1400);
        await caption(p, "Only black market deals?", "Sell to anywhere, the Black Market or one city");
        await glide(p, seg(p, "Sell to", "Black Market"));
        await p.waitForTimeout(1800);
        await glide(p, seg(p, "Sell to", "Anywhere"));
        await p.waitForTimeout(1000);
        await caption(p, "Hide what does not sell", "A minimum of sold per day, a tier, a price age");
        await glide(p, seg(p, "Tier", "T5"));
        await p.waitForTimeout(1400);
        await glide(p, seg(p, "Tier", "All"));
        await p.waitForTimeout(900);
        await still(2);

        await scrollTo(p, p.locator(".cc-results").first(), 80);
        await caption(p, "Read a flip", "Route, both prices with their age, profit after tax, sold per day");
        await ring(p, p.locator(".cc-item").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Sort by what really sells", "Silver a day weighs the profit by the sales");
        await glide(p, button(p, "Sold / day"));
        await p.waitForTimeout(1500);
        await glide(p, button(p, "Profit"));
        await p.waitForTimeout(1300);

        await caption(p, "3 · Open a flip", "The trip step by step, and what every market pays");
        await glide(p, p.locator(".cc-item button.cc-row").first());
        await p.waitForTimeout(1200);
        await scrollTo(p, p.locator(".cc-item").first(), 80);
        await p.waitForTimeout(1200);
        await still(3);
        await p.waitForTimeout(1600);
        await caption(p, "Buy it, carry it, sell it", "Check the price age before you go");
        await p.waitForTimeout(2400);
      };
    }
  },
  "enchant-flipper": {
    premium: true,
    stills: true,
    async open(p) {
      await openTool(p, "/enchant-flipper");
      return async (still) => {
        await caption(p, "The Enchant Flipper", "Buy gear, enchant it, sell it higher · in the same city");
        await p.waitForTimeout(1600);
        await caption(p, "1 · Find an enchant that pays", "Every gear item in every city, by silver a day");
        await ring(p, p.locator(".cc-item").first(), 2400);
        await p.waitForTimeout(2400);
        await still(1);

        await caption(p, "2 · Read the ladder", "The item's price at .0, .1, .2 and .3, and each step's cost");
        await ring(p, p.locator(".ef-ladder").first(), 2800);
        await p.waitForTimeout(2800);
        await caption(p, "Runes, souls, relics", "Rune: .0 → .1 · Soul: .1 → .2 · Relic: .2 → .3");
        await glide(p, p.locator(".ef-join.is-in").first(), { click: false });
        await p.waitForTimeout(2400);
        await still(2);
        await caption(p, "Pick another, the ladder follows");
        await glide(p, p.locator(".cc-item button.cc-row").nth(1));
        await p.waitForTimeout(1800);
        await glide(p, p.locator(".cc-item button.cc-row").nth(2));
        await p.waitForTimeout(1800);

        await scrollTo(p, p.locator(".cc-filters").first(), 80);
        await caption(p, "Where you start", "Buy at .0, .1 or .2, or let it find the best");
        await glide(p, seg(p, "Buy at", ".0"));
        await p.waitForTimeout(1500);
        await glide(p, seg(p, "Buy at", "Any"));
        await p.waitForTimeout(1000);
        await caption(p, "How you sell", "A sell order in the same quality, or instantly into a buy order");
        await glide(p, seg(p, "Sell", "Instantly"));
        await p.waitForTimeout(1500);
        await glide(p, seg(p, "Sell", "Sell order"));
        await p.waitForTimeout(1200);

        await scrollTo(p, p.locator(".cc-results").first(), 80);
        await caption(p, "3 · Buy, enchant, sell", "The item, how many materials and where, the profit");
        await glide(p, p.locator(".cc-item button.cc-row").first());
        await p.waitForTimeout(1200);
        await still(3);
        await ring(p, p.locator(".cc-item").first(), 2600);
        await p.waitForTimeout(2600);
        await caption(p, "Profit before you pay a thing", "Per item and per day, after tax and fees");
        await ring(p, p.locator(".ef-result").first(), 2400);
        await p.waitForTimeout(2600);
      };
    }
  },
  "focus-planner": {
    premium: true,
    stills: true,
    async open(p) {
      await openTool(p, "/focus-planner", ".fp-hero");
      await p.locator(".cc-item").first().waitFor({ timeout: 60000 });
      return async (still) => {
        await caption(p, "The Focus Planner", "Where today's focus earns the most silver");
        await p.waitForTimeout(1600);
        await caption(p, "1 · Type your focus", "10,000 a day with Albion premium, up to 30,000 saved");
        await typeInto(p, p.locator(".fp-focus input").first(), "20000");
        await p.waitForTimeout(1200);
        await ring(p, p.locator(".fp-hero").first(), 2400);
        await p.waitForTimeout(1200);
        await still(1);
        await caption(p, "Or pick a preset", "The plan changes at once");
        await glide(p, seg(p, "Focus presets", "30k"));
        await p.waitForTimeout(1800);
        await caption(p, "Your specs make it better", "From the Crafting Calculator: less focus per craft, better quality");
        await ring(p, p.locator(".fp-specs").first(), 2200);
        await glide(p, p.locator(".fp-specs").first(), { click: false });
        await p.waitForTimeout(2200);

        await bringUp(p, p.locator(".cc-results").first(), 80);
        await p.waitForTimeout(400);
        await caption(p, "2 · Today's plan", "Best silver per focus point first · never more than the city sells a day");
        await ring(p, p.locator(".cc-results").first(), 2800);
        await p.waitForTimeout(2800);
        await still(2);
        await caption(p, "Each line", "City, how many crafts, the focus they use, the silver they make");
        await glide(p, p.locator(".cc-item").first(), { click: false, fx: 0.3 });
        await p.waitForTimeout(1200);
        await glide(p, p.locator(".cc-item").nth(1), { click: false, fx: 0.6 });
        await p.waitForTimeout(1400);

        await caption(p, "3 · Open a craft", "Materials and where they are cheapest, focus cost, profit");
        await glide(p, p.locator(".cc-item button.cc-row").first());
        await p.waitForTimeout(1200);
        await scrollTo(p, p.locator(".cc-item").first(), 80);
        await p.waitForTimeout(1000);
        await still(3);
        await p.waitForTimeout(1400);

        await scrollTo(p, p.locator(".fp-filters").first(), 80);
        await caption(p, "Your way", "One city or all, tiers and enchants, sell order or instant");
        await glide(p, seg(p, "Sell", "Instant"));
        await p.waitForTimeout(1500);
        await glide(p, seg(p, "Sell", "Sell order"));
        await p.waitForTimeout(1200);
        await caption(p, "Craft with focus on, sell where you craft", "Plan again tomorrow: prices move");
        await p.waitForTimeout(2600);
      };
    }
  }
};
