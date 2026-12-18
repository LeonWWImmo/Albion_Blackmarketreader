import { describe, expect, it } from "vitest";
import { REGION_IDS, blackMarketResultsFiles, otherRegions, parseRegion, regionName, regionShort } from "./regions";

describe("regions", () => {
  it("lists Europe, America and Asia", () => {
    expect(REGION_IDS).toEqual(["eu", "us", "asia"]);
    expect(regionName("asia")).toBe("Asia");
    expect(regionShort("us")).toBe("US");
  });

  it("reads a stored or sent region, any case, and nothing else", () => {
    expect(parseRegion("asia")).toBe("asia");
    expect(parseRegion("EU")).toBe("eu");
    expect(parseRegion(" us ")).toBe("us");
    expect(parseRegion("mars")).toBeNull();
    expect(parseRegion("")).toBeNull();
    expect(parseRegion(null)).toBeNull();
    expect(parseRegion(undefined)).toBeNull();
  });

  it("names the other servers for the switch dialog", () => {
    expect(otherRegions("eu").map((r) => r.id)).toEqual(["us", "asia"]);
    expect(otherRegions("asia").map((r) => r.id)).toEqual(["eu", "us"]);
  });

  it("maps each server to its Black Market results files (America has no suffix)", () => {
    expect(blackMarketResultsFiles("us")).toEqual(["results-1.js", "results-2.js"]);
    expect(blackMarketResultsFiles("eu")).toEqual(["results-eu-1.js", "results-eu-2.js"]);
    expect(blackMarketResultsFiles("asia")).toEqual(["results-asia-1.js", "results-asia-2.js"]);
  });
});
