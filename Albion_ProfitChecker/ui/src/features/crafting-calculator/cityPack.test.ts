import { describe, expect, it } from "vitest";
import { packCities, unpackCities } from "./cityPack";

const source = {
  generatedAt: "2026-12-30T10:00:00.000Z",
  cities: ["Lymhurst", "Martlock"],
  tiers: [4, 5],
  enchants: [0, 1],
  items: [
    { itemId: "T4_BAG", baseId: "BAG", tier: 4, enchant: 0, prices: { Lymhurst: 0, Martlock: 100 } },
    { itemId: "T5_BAG@1", baseId: "BAG", tier: 5, enchant: 1, prices: { Lymhurst: 900, Martlock: 0 } },
    { itemId: "T4_CAPE", baseId: "CAPE", tier: 4, enchant: 0, prices: { Lymhurst: 0, Martlock: 0 } }
  ]
};

describe("city prices of the crafting calculator", () => {
  it("come back item by item, without the cities that have none", () => {
    const items = unpackCities(JSON.parse(JSON.stringify(packCities(source, []))));
    expect(Object.fromEntries(items)).toEqual({ T4_BAG: { Martlock: 100 }, "T5_BAG@1": { Lymhurst: 900 } });
  });

  it("take a missing city from the Black Market deals: what the item costs there, not what the Black Market pays", () => {
    const items = unpackCities(packCities(source, [["Lymhurst", "T4_BAG", 80, 5000, 12], ["Martlock", "T4_BAG", 70, 5000, 12]]));
    expect(items.get("T4_BAG")).toEqual({ Lymhurst: 80, Martlock: 100 });
  });

  it("bring the sales of the items the other file has none for", () => {
    const rows = [["Lymhurst", "T4_BAG", 80, 5000, 12], ["Martlock", "T4_BAG", 70, 5000, 14], ["Martlock", "T4_CAPE", 70, 5000, 3]];
    expect(packCities(source, rows, new Set(["T4_CAPE"])).sold).toEqual({ T4_BAG: 14 });
  });
});
