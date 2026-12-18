import { describe, expect, it } from "vitest";
import { OFFERED_IDS, REGIONS, REGION_IDS, aodpBase, isRegionId, regionById } from "../_lib/regions.js";

describe("regions", () => {
  it("lists Europe, America and Asia in this order", () => {
    expect(REGION_IDS).toEqual(["eu", "us", "asia"]);
  });

  it("gives every region all fields", () => {
    for (const r of REGIONS) {
      expect(r.name && r.short && r.flag && r.aodp && r.gameinfo).toBeTruthy();
      expect(Number.isInteger(r.color)).toBe(true);
      expect(r.resetHour).toBeGreaterThanOrEqual(0);
      expect(r.resetHour).toBeLessThan(24);
      expect(r.gameinfo).toMatch(/^https:\/\/gameinfo[-a-z]*\.albiononline\.com\/api\/gameinfo$/);
    }
  });

  it("knows the hosts", () => {
    expect(aodpBase("eu")).toBe("https://europe.albion-online-data.com/api/v2/stats");
    expect(aodpBase("us")).toBe("https://west.albion-online-data.com/api/v2/stats");
    expect(aodpBase("asia")).toBe("https://east.albion-online-data.com/api/v2/stats");
    expect(regionById("asia").resetHour).toBe(23);
  });

  it("offers Europe and America to players; Asia only collects data until it is offered", () => {
    expect(OFFERED_IDS).toEqual(["eu", "us"]);
    expect(REGIONS.every((r) => typeof r.offered === "boolean")).toBe(true);
  });

  it("checks ids", () => {
    expect(isRegionId("asia")).toBe(true);
    expect(isRegionId("EU")).toBe(false);
    expect(isRegionId("sea")).toBe(false);
    expect(isRegionId(undefined)).toBe(false);
  });
});
