// The map of a guild's island (scripts/guild-map.mjs): same spots in every city, nothing in the water or on top of each other.
import { describe, expect, it } from "vitest";
import map from "./maps/guild.json";
import index from "./maps/guild-index.json";

const load = (path: string): Promise<any> => import(/* @vite-ignore */ path);
const { GUILD_CITIES, GUILD_PLOTS } = await load("./core/data.js");
const { exampleGuild } = await load("./core/guildExample.js");
const { SPLIT_ACTIONS, isPaid, openSplits, partOf } = await load("../../../api/_lib/lootSplits.js");

/** Half as wide as a spot is. */
const half = { farm: 10, small: 5 };
const kinds = ["farm", "small"] as const;

describe("the guild's island", () => {
  it("opens more spots with every level, never more than there are", () => {
    for (const kind of kinds) {
      const opens = GUILD_PLOTS[kind];
      expect(opens).toHaveLength(6);
      expect([...opens].sort((a, b) => a - b)).toEqual(opens);
      expect(index.plots[kind].length).toBeGreaterThanOrEqual(opens.at(-1));
    }
    expect(GUILD_CITIES).toHaveLength(6);
    expect(GUILD_CITIES).not.toContain("Brecilien");
  });
  it("has spots that do not touch", () => {
    const all = kinds.flatMap((kind) => index.plots[kind].map(([x, z]) => ({ x, z, r: half[kind] })));
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)), `${a.x},${a.z} and ${b.x},${b.z}`).toBeGreaterThanOrEqual(a.r + b.r);
  });
  it("has every place the signs stand on", () => {
    const names = index.poi.map((p) => p.n);
    for (const n of ["GUILD_HALL", "GUILD_MARKET", "GUILD_HARBOUR", "GUILD_ARENA", "BANK_ISLAND"]) expect(names).toContain(n);
    expect(map.land.length).toBeGreaterThan(0);
  });
  it("the example shows loot splits in every state", () => {
    const { doc } = exampleGuild("Lymhurst");
    expect(openSplits(doc).length).toBe(2);
    expect(doc.ls.some(isPaid)).toBe(true);
    expect(doc.ls.every((s: object) => partOf(s, { id: "You", name: "You" }))).toBe(true);
    expect(Object.keys(SPLIT_ACTIONS)).toEqual(["save", "pay", "settle", "drop"]);
  });
});
