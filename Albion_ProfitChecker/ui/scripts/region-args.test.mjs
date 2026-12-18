import { describe, expect, it } from "vitest";
import { AodpStop } from "../api/_lib/aodpClient.js";
import { eachRegion, regionsFromArgs } from "./region-args.mjs";

describe("data script regions", () => {
  it("covers every server by default, Asia included, or the ones named", () => {
    expect(regionsFromArgs([])).toEqual(["eu", "us", "asia"]);
    expect(regionsFromArgs(["ASIA"])).toEqual(["asia"]);
    expect(regionsFromArgs(["us", "eu"])).toEqual(["us", "eu"]);
  });

  it("refuses an unknown server instead of falling back to another", () => {
    expect(() => regionsFromArgs(["sea"])).toThrow(/unknown region: sea/);
  });

  it("keeps going when one server fails, then fails the run", async () => {
    const done = [];
    const logs = [];
    const run = eachRegion(
      ["eu", "us", "asia"],
      async (region) => {
        if (region === "asia") throw new Error("AODP 502");
        done.push(region);
      },
      (line) => logs.push(line)
    );
    await expect(run).rejects.toThrow("refresh failed for: asia");
    expect(done).toEqual(["eu", "us"]);
    expect(logs).toEqual(["[asia] failed, its old data stays: AODP 502"]);

    done.length = 0;
    await expect(eachRegion(["eu", "asia", "us"], async (region) => (region === "asia" ? Promise.reject(new Error("x")) : done.push(region)), () => {})).rejects.toThrow();
    expect(done).toEqual(["eu", "us"]);
  });

  it("stops at once when AODP keeps throttling", async () => {
    const done = [];
    const run = eachRegion(["eu", "us", "asia"], async (region) => {
      if (region === "eu") throw new AodpStop("AODP throttled 3 times in a row");
      done.push(region);
    });
    await expect(run).rejects.toBeInstanceOf(AodpStop);
    expect(done).toEqual([]);
  });
});
