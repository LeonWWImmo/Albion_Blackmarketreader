import { describe, expect, it } from "vitest";
import { compact, craftsHtml, goldHtml, silver, todayHtml } from "./daily-card.mjs";

const now = Date.parse("2026-12-16T10:15:00Z");
const region = { name: "Europe", short: "EU", color: "#3b82f6" };

describe("daily card pictures", () => {
  it("shows the date, the bonus and the event of this week", () => {
    const html = todayHtml({
      now,
      region,
      bonuses: [{ percent: 10, label: "War Gloves", item: "T6_2H_KNUCKLES_SET1" }],
      event: { title: "Invade the Enemy Strongholds", description: "+15% Fame", end: "2026-12-19T10:00:00.000Z" },
      nextEvent: { title: "Hellgate Frenzy", start: "2026-12-19T10:00:00.000Z" }
    });
    expect(html).toContain("Wednesday 16 December");
    expect(html).toContain("+10%");
    expect(html).toContain("War Gloves");
    expect(html).toContain("T6_2H_KNUCKLES_SET1.png");
    expect(html).toContain("Event this week");
    expect(html).toContain("Ends Sat 19 Dec · 10:00 UTC");
    expect(html).toContain("Up next: <b>Hellgate Frenzy</b>");
  });

  it("says when the bonus is not reported and when there is no event", () => {
    const html = todayHtml({ now, region, bonuses: null, event: null, nextEvent: null });
    expect(html).toContain("Not reported yet");
    expect(html).toContain("No event right now");
  });

  it("escapes text from the game data", () => {
    const html = todayHtml({ now, region, bonuses: [{ percent: 10, label: "<b>x</b>", item: null }], event: null, nextEvent: null });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>x</b>");
  });

  it("lists the crafts with cost, Black Market price, profit, margin and sales", () => {
    const html = craftsHtml({
      now,
      crafts: [{ name: "Ursine Maulers", tier: 5, enchant: 1, item: "T5_2H_KNUCKLES_KEEPER@1", cost: 60400, sell: 117900, profit: 52900, profitPct: 91.4, sold: 10.4 }],
      note: "Crafted in Lymhurst"
    });
    expect(html).toContain("T5.1");
    expect(html).toContain("Ursine Maulers");
    expect(html).toContain("T5_2H_KNUCKLES_KEEPER%401.png");
    for (const s of ["60.4k", "117.9k", "+52.9k", "+91%", ">10<", "prices of 10:15 UTC"]) expect(html).toContain(s);
  });

  it("shows the gold price, its change, the verdict and the 30-day range", () => {
    const gold = { price: 10122, dayPct: -0.08, low: 9601, high: 12399, avg: 10272, position: 18, percentile: 36, verdict: "fair", isLow: false, points: [9700, 12399, 9601, 10122] };
    const html = goldHtml({ region, gold });
    for (const s of ["10.122", "▼ −0.08%", "Fair price", "36% of the last 30 days were cheaper", "Low 9.601", "High 12.399", "avg 10.272", "<polyline"]) expect(html).toContain(s);
    expect(goldHtml({ region, gold: { ...gold, isLow: true, price: 9601 } })).toContain("Gold alert: 30-day low");
  });

  it("formats numbers like the site", () => {
    expect(silver(10122.4)).toBe("10.122");
    expect(compact(52900)).toBe("52.9k");
    expect(compact(1500000)).toBe("1.5M");
    expect(compact(950)).toBe("950");
  });
});
