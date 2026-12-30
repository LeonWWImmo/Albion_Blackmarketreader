import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTheme } from "@shared/theme/theme";
import { countRegionPick, countsHere, countVisit, lookOfWeek, resetRegionCount } from "./regionStats";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
const live = (stored: string | null = "eu", more: Partial<{ host: string; agent: string; webdriver: boolean }> = {}) => ({
  host: "blackmarketreader.com",
  agent: CHROME,
  webdriver: false,
  storedRegion: () => stored,
  ...more
});

let beacons: { url: string; body: unknown }[];
beforeEach(() => {
  resetRegionCount();
  const kept = new Map<string, string>();
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  beacons = [];
  vi.stubGlobal("navigator", {
    ...navigator,
    sendBeacon: (url: string, blob: Blob) => {
      beacons.push({ url, body: blob });
      return true;
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

const sent = async () => Promise.all(beacons.map(async (b) => ({ url: b.url, body: JSON.parse(await (b.body as Blob).text()) })));

describe("region stats", () => {
  it("counts only real visitors on the live site", () => {
    expect(countsHere(live())).toBe(true);
    expect(countsHere(live("eu", { host: "localhost" }))).toBe(false);
    expect(countsHere(live("eu", { host: "albion-blackmarketreader-git-dev.vercel.app" }))).toBe(false);
    expect(countsHere(live("eu", { webdriver: true }))).toBe(false);
    expect(countsHere(live("eu", { agent: "Mozilla/5.0 HeadlessChrome/141.0" }))).toBe(false);
  });

  it("counts a page load once, with the stored region and the picked look", async () => {
    setTheme("city");
    countVisit(live("asia"));
    countVisit(live("asia"));
    expect(await sent()).toEqual([{ url: "/api/stats", body: { region: "asia", pick: false, look: "city", own: true } }]);
    resetRegionCount();
    countVisit(live("asia"));
    expect((await sent())[1].body).toEqual({ region: "asia", pick: false });
  });

  it("does not count a first visit before the choice, then counts the choice as a pick", async () => {
    countVisit(live(null));
    countVisit(live("mars"));
    expect(beacons).toHaveLength(0);
    countRegionPick("us", live(null));
    expect(await sent()).toEqual([{ url: "/api/stats", body: { region: "us", pick: true } }]);
  });

  it("says the look once in a week, from Monday on", () => {
    setTheme("city");
    const sunday = Date.parse("2027-01-10T23:59:00Z");
    expect(lookOfWeek(sunday)).toEqual({ look: "city", own: true });
    expect(lookOfWeek(sunday)).toBeNull();
    expect(lookOfWeek(sunday - 6 * 864e5)).toBeNull();
    expect(lookOfWeek(sunday + 60_000)).toEqual({ look: "city", own: true });
  });

  it("counts a look left to the browser as not picked, and nothing before the question", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) });
    vi.resetModules(); // a browser that never picked one
    const theme = await import("@shared/theme/theme");
    const { lookOfWeek } = await import("./regionStats");
    expect(lookOfWeek(Date.parse("2027-02-01T12:00:00Z"))).toBeNull();
    theme.keepLook();
    expect(lookOfWeek(Date.parse("2027-02-01T12:00:00Z"))).toMatchObject({ own: false });
  });

  it("never throws when storage is blocked", () => {
    expect(() =>
      countVisit({
        ...live(),
        storedRegion: () => {
          throw new Error("blocked");
        }
      })
    ).not.toThrow();
    expect(beacons).toHaveLength(0);
  });

  it("counts nothing off the live site", () => {
    countVisit(live("eu", { host: "localhost" }));
    countRegionPick("eu", live(null, { host: "localhost" }));
    expect(beacons).toHaveLength(0);
  });
});
