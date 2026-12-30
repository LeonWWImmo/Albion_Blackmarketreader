import { useState } from "react";
import { DemoVideo } from "@shared/ui/DemoVideo";

// The landing page's Premium block, right after the crafting tools: the premium tools as a list,
// beside it the clip of the real tool (the /premium clips, scripts/e2e/record-premium-demos.mjs).
// A clip that ends moves on to the next tool; a click picks one. The full story is on /premium.

const TOOLS = [
  { key: "market", title: "City Flipper", line: "Every flip between all 8 markets, live every 30 minutes.", path: "/city-flipper" },
  { key: "enchant", title: "Enchant Flipper", line: "Buy at .0, enchant it, sell it higher. Nothing to carry.", path: "/enchant-flipper" },
  { key: "alerts", title: "Price alerts", line: "Name your price, Discord pings you when the market hits it.", path: "/prices/adepts-bag" },
  { key: "guild", title: "Guild Pro", line: "The ZvZ report in your Discord after every big fight.", path: "/guild" },
  { key: "city", title: "City Crafter", line: "Buy, craft and sell in one city. No transport.", path: "/city-crafter" },
  { key: "focus", title: "Focus Planner", line: "Where your daily focus earns the most silver.", path: "/focus-planner" },
  { key: "craft", title: "Live prices", line: "All four calculators and the Blackmarket Flipper on live prices.", path: "/crafting-calculator" }
];

export function LandingPremium() {
  const [on, setOn] = useState(0);
  const tool = TOOLS[on];
  return (
    <section className="section lp-premium" id="premium" aria-labelledby="lp-premium-title">
      <div className="container lp-premium-in">
        <div className="lp-premium-head">
          <span className="lp-premium-kicker">✦ Premium · 3 days free</span>
          <h2 id="lp-premium-title">Want the live layer?</h2>
          <p>Every tool above stays free. Premium adds the live market and tools that save you hours.</p>
        </div>

        <div className="lp-show">
          <div className="lp-tabs" role="group" aria-label="Premium tools">
            {TOOLS.map((t, i) => (
              <button key={t.key} type="button" className={`lp-tab${i === on ? " is-on" : ""}`} aria-pressed={i === on} onClick={() => setOn(i)}>
                <b>{t.title}</b>
                <span>{t.line}</span>
              </button>
            ))}
          </div>
          <div className="lp-stage">
            <DemoVideo
              key={tool.key}
              src={`/video/premium/${tool.key}.mp4`}
              poster={`/video/premium/${tool.key}.webp`}
              url={`blackmarketreader.com${tool.path}`}
              label={`${tool.title}: the real tool with live prices`}
              onEnded={() => setOn((i) => (i + 1) % TOOLS.length)}
            />
          </div>
        </div>

        <a className="lp-premium-more" href="/premium">
          Try Premium 3 days free <span aria-hidden="true">→</span>
        </a>
      </div>
    </section>
  );
}
