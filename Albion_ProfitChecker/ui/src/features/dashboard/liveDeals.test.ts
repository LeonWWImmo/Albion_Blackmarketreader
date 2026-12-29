import { describe, expect, it } from "vitest";
import type { LiveCell, LiveSnapshot } from "@shared/live/liveData";
import { unpack } from "./deals";
import { liveDeals, seenAgo } from "./liveDeals";
import { packDeals, packItems } from "./pack";

const NOW = 1_000_000;
const MARKETS = ["Black Market", "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];
const SLUGS = new Map([["T4_BAG", "adepts-bag"], ["T5_BAG", "experts-bag"], ["T5_2H_BOW", "experts-bow"], ["T5_CAPE", "odd-name"]]);
const ITEMS = packItems(SLUGS);
const sellOrder = (price: number, age = 5): LiveCell => [price, NOW - age, 0, 0];
const buyOrder = (price: number, age = 5): LiveCell => [0, 0, price, NOW - age];
const cells = (at: Record<string, LiveCell>) => MARKETS.map((market) => at[market] ?? 0);
const snapshot = (prices: Record<string, Record<string, LiveCell>>, sold: Record<string, number> = {}): LiveSnapshot => ({
  region: "eu",
  locations: MARKETS,
  pricesAt: "2026-12-29T12:00:00Z",
  volumeAt: null,
  prices: Object.fromEntries(Object.entries(prices).map(([id, at]) => [id, cells(at)])),
  volume: Object.fromEntries(Object.entries(sold).map(([id, count]) => [id, MARKETS.map((_, i) => (i ? 0 : [count, 1]))]))
});
const daily = unpack({
  ...packDeals([["Lymhurst", "T5_2H_BOW@1", 1000, 2000, 10, 0, "14d"], ["Martlock", "T5_2H_BOW@1", 1200, 2000, 10, 0, "14d"]], SLUGS),
  bare: []
});
const brief = (deals: ReturnType<typeof liveDeals>) => deals.map((d) => [d.city, d.id, d.buy, d.sell, d.from?.buy, d.from?.sell]);

describe("the flipper on live prices", () => {
  it("names every item and leaves out an address that breaks the rule", () => {
    expect(ITEMS).toEqual({ BAG: ["Bag", "bag"], "2H_BOW": ["Bow", "bow"], CAPE: ["Cape", ""] });
  });
  it("live: only where both prices are live, also for items the daily list has not got", () => {
    const snap = snapshot(
      { "T5_2H_BOW@1": { "Black Market": buyOrder(2500), Lymhurst: sellOrder(1500, 12) }, "T4_BAG@2": { "Black Market": buyOrder(900), Thetford: sellOrder(500) } },
      { "T4_BAG@2": 7.5 }
    );
    const deals = liveDeals(daily, ITEMS, snap, "live", NOW);
    expect(brief(deals)).toEqual([["Lymhurst", "T5_2H_BOW@1", 1500, 2500, "live", "live"], ["Thetford", "T4_BAG@2", 500, 900, "live", "live"]]);
    // no sales in the snapshot: the daily list's
    expect(deals[0]).toMatchObject({ sold: 10, picture: true, gain: 1000, page: "/prices/experts-bow?e=1", from: { buyAt: NOW - 12, sellAt: NOW - 5 } });
    expect(deals[1]).toMatchObject({ name: "Bag", level: "4.2", sold: 7.5, picture: false, page: "/prices/adepts-bag?e=2" });
  });
  it("fill: a missing price comes from the daily list", () => {
    const snap = snapshot({ "T5_2H_BOW@1": { "Black Market": buyOrder(2500), Lymhurst: sellOrder(1500) } });
    expect(brief(liveDeals(daily, ITEMS, snap, "fill", NOW))).toEqual([
      ["Lymhurst", "T5_2H_BOW@1", 1500, 2500, "live", "live"],
      ["Martlock", "T5_2H_BOW@1", 1200, 2500, "daily", "live"]
    ]);
    expect(brief(liveDeals(daily, ITEMS, snapshot({}), "fill", NOW)).map((d) => d[4])).toEqual(["daily", "daily"]);
  });
  it("drops what is no deal any more, old prices and cities outside the board", () => {
    const now = (at: Record<string, LiveCell>) => liveDeals(daily, ITEMS, snapshot({ "T5_2H_BOW@1": at }), "live", NOW);
    expect(now({ "Black Market": buyOrder(1500), Lymhurst: sellOrder(1500) })).toEqual([]);
    expect(now({ "Black Market": buyOrder(2500), Lymhurst: sellOrder(1500, 25 * 60) })).toEqual([]);
    expect(now({ "Black Market": buyOrder(2500), Brecilien: sellOrder(1500) })).toEqual([]);
  });
  it("marks a live price five times the city's, not a daily one", () => {
    const at = { "Black Market": buyOrder(7500), Lymhurst: sellOrder(1500) };
    expect(liveDeals(daily, ITEMS, snapshot({ "T5_2H_BOW@1": at }), "live", NOW)[0].suspect).toBe(true);
    expect(liveDeals(daily, ITEMS, snapshot({}), "fill", NOW)[0].suspect).toBe(false);
  });
  it("says how old a price is", () => {
    expect([0, 12, 200].map((age) => seenAgo(NOW - age, NOW))).toEqual(["just now", "12 min ago", "3 h ago"]);
  });
});
