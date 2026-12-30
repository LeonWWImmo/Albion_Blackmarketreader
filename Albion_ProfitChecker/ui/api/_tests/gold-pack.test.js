import { describe, expect, it } from "vitest";
import { packGold } from "../_lib/aodp.js";
import { unpackGold } from "../../src/features/gold-tracker/goldPack.ts";

describe("short gold history", () => {
  it("comes back as it was, also with an hour missing", () => {
    const body = { region: "eu", fetchedAt: "2026-12-30T10:00:00.000Z", points: [[1000, 5000], [4600, 5010], [11800, 4990], [15400, 4990]] };
    expect(unpackGold(JSON.parse(JSON.stringify(packGold(body))))).toEqual(body);
  });

  it("takes the long form as it is", () => {
    const long = { points: [[1, 2]] };
    expect(unpackGold(long)).toBe(long);
  });

  it("takes nothing else for a history", () => {
    expect(unpackGold(null)).toBeNull();
    expect(unpackGold({ start: 1, steps: [] })).toBeNull();
  });
});
