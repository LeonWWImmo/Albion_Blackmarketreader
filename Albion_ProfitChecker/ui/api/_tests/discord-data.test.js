import { describe, expect, it } from "vitest";
import * as js from "../_lib/discordData.js";
import * as festivities from "../../src/shared/albion/festivities.ts";
import * as goldStats from "../../src/features/gold-tracker/goldStats.ts";

const now = Date.parse("2026-11-04T12:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const SNAPSHOT = {
  region: "eu",
  fetchedAt: iso(now),
  confirmed: true,
  events: [
    { kind: 2, category: "GENERAL", name: "COMMON_BOW", start: iso(now - 2 * 36e5), end: iso(now + 20 * 36e5) },
    { kind: 2, category: "GENERAL", name: "RARE_ORE", start: iso(now - 2 * 36e5), end: iso(now + 20 * 36e5) },
    { kind: 2, category: "GENERAL", name: "COMMON_BAG", start: iso(now - 30 * 36e5), end: iso(now - 6 * 36e5) },
    { kind: 2, category: "GENERAL", name: "NOT_A_REAL_BONUS", start: iso(now - 36e5), end: iso(now + 36e5) },
    { kind: 1, category: "ACTIVITIES", name: "FAME", start: iso(now - 864e5), end: iso(now + 72e6) },
    { kind: 1, category: "ACTIVITIES", name: "SOMETHING_NEW", start: iso(now + 864e5), end: iso(now + 3 * 864e5) }
  ]
};
// 40 days of hourly prices with a dip and a peak
const POINTS = Array.from({ length: 40 * 24 }, (_, i) => [Date.parse("2026-09-25T00:00:00Z") / 1000 + i * 3600, Math.round(9000 + 800 * Math.sin(i / 30) + (i === 700 ? -900 : 0))]);

describe("discordData matches the site's TypeScript", () => {
  it("crafting bonuses and weekly events", () => {
    expect(js.activeCraftBonuses(SNAPSHOT, now)).toEqual(festivities.activeCraftBonuses(SNAPSHOT, now));
    expect(js.activeCraftBonuses({ ...SNAPSHOT, confirmed: false }, now)).toEqual([]);
    expect(js.weeklyEvents(SNAPSHOT, now)).toEqual(festivities.weeklyEvents(SNAPSHOT, now));
    expect(js.nextDailyReset(now)).toBe(festivities.nextDailyReset(now));
    expect(js.craftCategoryLabel("plate_armor")).toBe(festivities.craftCategoryLabel("plate_armor"));
  });

  it("gold maths", () => {
    const month = goldStats.pointsInRange(POINTS, 30 * goldStats.DAY);
    expect(js.pointsInRange(POINTS, 30 * 24 * 3600)).toEqual(month);
    expect(js.rangeStats(month)).toEqual(goldStats.rangeStats(month));
    expect(js.changeOver(POINTS, 24 * 3600)).toEqual(goldStats.changeOver(POINTS, goldStats.DAY));
    for (const price of [8000, 9000, 9900]) expect(js.pricePosition(month, price)).toEqual(goldStats.pricePosition(month, price));
  });
});

describe("daily reset per server", () => {
  it("Europe and America at 10:00 UTC, Asia at 23:00 UTC", () => {
    expect(js.REGIONS.asia).toMatchObject({ name: "Asia", resetHour: 23 });
    const at = Date.parse("2026-12-18T12:00:00Z");
    expect(iso(js.nextDailyReset(at, js.REGIONS.eu.resetHour))).toBe("2026-12-19T10:00:00.000Z");
    expect(iso(js.lastDailyReset(at, js.REGIONS.us.resetHour))).toBe("2026-12-18T10:00:00.000Z");
    expect(iso(js.nextDailyReset(at, js.REGIONS.asia.resetHour))).toBe("2026-12-18T23:00:00.000Z");
    expect(iso(js.lastDailyReset(at, js.REGIONS.asia.resetHour))).toBe("2026-12-17T23:00:00.000Z");
    // exactly at the reset the new day has begun
    const asiaReset = Date.parse("2026-12-18T23:00:00Z");
    expect(js.lastDailyReset(asiaReset, 23)).toBe(asiaReset);
    expect(iso(js.lastDailyReset(Date.parse("2026-12-19T00:30:00Z"), 23))).toBe("2026-12-18T23:00:00.000Z");
  });
});

describe("dailyTargets", () => {
  const env = { DISCORD_WEBHOOK_EU: "https://hook/eu", DISCORD_WEBHOOK_US: "https://hook/us", DISCORD_ROLE_EU: "1", DISCORD_ROLE_US: "2" };

  it("posts for Europe and America by default, never Asia (its day starts at 23:00)", () => {
    for (const only of [null, "both"]) {
      const plan = js.dailyTargets(only, env);
      expect(plan.targets.map((t) => [t.id, t.webhook, t.role, t.resetHour])).toEqual([["eu", "https://hook/eu", "1", 10], ["us", "https://hook/us", "2", 10]]);
      expect(plan).toMatchObject({ skipped: [], missing: [] });
    }
  });

  it("a missing Europe or America webhook stays an error", () => {
    expect(js.dailyTargets(null, { DISCORD_WEBHOOK_EU: "x" }).missing).toEqual(["us"]);
    expect(js.dailyTargets("eu", {}).missing).toEqual(["eu"]);
  });

  it("skips Asia without its webhook instead of failing, and posts it with one", () => {
    expect(js.dailyTargets("asia", env)).toMatchObject({ targets: [{ id: "asia", short: "ASIA", resetHour: 23, webhook: undefined }], skipped: [], missing: ["asia"] });
    const withHook = js.dailyTargets("asia", { ...env, DISCORD_WEBHOOK_ASIA: "https://hook/asia", DISCORD_ROLE_ASIA: "3" });
    expect(withHook).toMatchObject({ targets: [{ id: "asia", webhook: "https://hook/asia", role: "3" }], skipped: [], missing: [] });
  });

  it("refuses an unknown server", () => {
    expect(() => js.dailyTargets("sea", env)).toThrow(/unknown region sea/);
  });
});

describe("goldSummary", () => {
  it("flags a 30-day low and high", () => {
    const low = js.goldSummary([...POINTS, [POINTS.at(-1)[0] + 3600, 7000]]);
    expect(low.isLow).toBe(true);
    expect(low.isHigh).toBe(false);
    const high = js.goldSummary([...POINTS, [POINTS.at(-1)[0] + 3600, 12000]]);
    expect(high.isHigh).toBe(true);
    expect(js.goldSummary([])).toBeNull();
  });
});
