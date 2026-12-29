// Our Windows program's facts becoming the plan (core/reader.js), with a made-up island. Coordinates are
// the game's: the plan's map lies 193 / 118 further.
import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, String(v)),
  removeItem: (k: string) => void kept.delete(k)
});
const load = (path: string): Promise<any> => import(/* @vite-ignore */ path);
const state = await load("./core/state.js");
const reader = await load("./core/reader.js");
const { MAPS } = await load("./core/data.js");
const market = await load("./core/market.js");
const { P, LV, TIMERS, ST, S } = state;

const HOUR = 3600e3;
const NOW = Date.UTC(2026, 11, 24, 12);
const [ox, oz] = [193, 118];
let id = 0;
const send = (...facts: object[]) => facts.forEach(reader.take);
const arrive = (map = "ISLAND-PLAYER-FOREST-0001f", who = "aa11") => send({ e: "hello", v: 1, server: "eu" }, { e: "island", mine: true, map, who });
/** An object on farm spot i, a little off its middle. */
const on = (i: number, type: string, dx = 0, dz = 0, city = "Lymhurst") => {
  const [x, z] = MAPS[city].plots.farm[i];
  send({ e: "obj", id: ++id, type, x: x + ox + dx, z: z + oz + dz });
  return id;
};
const field = (i: number, seed: string, planted: number) =>
  [-6, 0, 6].flatMap((dx) => [-6, 0, 6].map((dz) => on(i, seed, dx, dz))).map((x) => (send({ e: "grow", id: x, at: planted + HOUR, done: HOUR }), x));

describe("a test island", () => {
  it("makes room for the real one, what the player planned stays", () => {
    P.Lymhurst.farm[3] = { type: "farm", k: "BEAN", demo: 1 };
    P.Lymhurst.farm[4] = { type: "farm", k: "WHEAT" };
    TIMERS.Lymhurst = { farm3: NOW, farm4: NOW };
    arrive();
    reader.apply();
    expect(P.Lymhurst.farm[3]).toBeNull();
    expect(P.Lymhurst.farm[4]).toEqual({ type: "farm", k: "WHEAT" });
    expect(TIMERS.Lymhurst).toEqual({ farm4: NOW });
  });
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  kept.clear();
  state.loadPlan("eu");
  reader.forget();
  reader.setItems(["T4_BAG\tAdept's Bag", "T4_BAG@1", "T4_WOOD\tPine Logs", "T4_WOOD_LEVEL2@2", "UNIQUE_THING"].join("\n"));
});

describe("the island the player stands on", () => {
  it("says so when a game update renumbered the messages", () => {
    send({ e: "hello", v: 1, server: "us" }, { e: "changed" }, { e: "island", mine: true, map: "ISLAND-PLAYER-FOREST-0001f", who: "aa11" });
    expect(reader.seen.changed).toBe(true);
    send({ e: "hello", v: 1, server: "us" });
    expect(reader.seen.changed).toBe(false);
  });

  it("is known by its map", () => {
    expect(reader.islandOf("ISLAND-PLAYER-MOUNTAIN-0001c")).toEqual({ city: "Fort Sterling", level: 3 });
    expect(reader.islandOf("ISLAND-PLAYER-MISTS-0001a")).toEqual({ city: "Brecilien", level: 1 });
    expect(reader.islandOf("ISLAND-PLAYER-0001f")).toEqual({ city: "Lymhurst", level: 6 });
    expect(reader.islandOf("ISLAND-GUILD-FOREST-0001f")).toBeNull();
    expect(reader.islandOf(undefined)).toBeNull();
  });

  it("gets its level, buildings and laborers", () => {
    arrive("ISLAND-PLAYER-FOREST-0001e");
    on(0, "T8_PLAYERHOUSE");
    on(0, "T8_LABOURER_TOOLMAKER", -5, -3);
    on(0, "T8_LABOURER_TOOLMAKER", -5, 1);
    on(0, "T7_LABOURER_MAGE", -5, -1);
    on(2, "T5_PLAYERHOUSE");
    on(3, "T1_PASTURE");
    on(3, "T5_FARM_GOOSE_GROWN", 4, 4);
    on(4, "T1_KENNEL");
    on(4, "T6_FARM_DIREWOLF_BABY", 4, 4);
    on(5, "T1_PASTURE");
    on(5, "T5_FARM_HORSE_BABY", 4, 4);
    on(6, "T1_HERBGARDEN");
    on(6, "T4_FARM_BURDOCK_SEED", 4, 4);
    on(11, "T1_MILL");
    expect(reader.apply()).toBe(true);
    expect(LV.Lymhurst).toBe(5);
    expect(P.Lymhurst.farm).toMatchObject([
      { type: "house", t: 8, lab: "TOOLMAKER" },
      null as never,
      { type: "house", t: 5, lab: null },
      { type: "pasture", k: "GOOSE" },
      { type: "kennel", id: "T6_FARM_DIREWOLF_BABY" },
      { type: "kennel", id: "T5_FARM_HORSE_BABY" },
      { type: "herb", k: "BURDOCK" },
      ...[7, 8, 9, 10].map(() => null as never),
      { type: "station", k: "MILL" },
      ...[12, 13, 14, 15].map(() => null as never)
    ]);
    expect(reader.apply()).toBe(false); // nothing new, nothing to store
  });

  it("is measured from the travel point when the map lies elsewhere", () => {
    arrive("ISLAND-PLAYER-MISTS-0001f");
    const point = MAPS.Brecilien.poi.find((x: any) => x.n === "FASTTRAVEL_POINT_ISLAND");
    send({ e: "point", x: point.x + 50, z: point.z - 20 });
    const [x, z] = MAPS.Brecilien.plots.farm[7];
    send({ e: "obj", id: 1, type: "T4_PLAYERHOUSE", x: x + 50, z: z - 20 });
    reader.apply();
    expect(P.Brecilien.farm.flatMap((p: any, i: number) => (p ? [i] : []))).toEqual([7]);
  });

  it("keeps what the player chose and what was not seen", () => {
    P.Lymhurst.farm[1] = { type: "farm", k: "CARROT", focus: false };
    P.Lymhurst.farm[3] = { type: "pasture", k: "GOOSE", mode: "prod" };
    P.Lymhurst.farm[9] = { type: "farm", k: "BEAN" };
    P.Lymhurst.farm[12] = { type: "house", t: 4, lab: "ORE" };
    arrive();
    const [hx, hz] = MAPS.Lymhurst.plots.farm[12];
    send({ e: "houses", at: [hx + ox, hz + oz] });
    on(1, "T1_FARMHOUSE");
    on(1, "T8_FARM_PUMPKIN_SEED", 6, 6);
    on(3, "T1_PASTURE");
    on(3, "T5_FARM_GOOSE_BABY", 6, 6);
    reader.apply();
    expect(P.Lymhurst.farm[1]).toEqual({ type: "farm", k: "PUMPKIN", focus: false });
    expect(P.Lymhurst.farm[3]).toEqual({ type: "pasture", k: "GOOSE", mode: "prod" });
    expect(P.Lymhurst.farm[9]).toEqual({ type: "farm", k: "BEAN" });
    // the house is on the game's list, only not near yet; the beans are not there at all
    expect(reader.progress()).toMatchObject({ houses: 0, housesAll: 1, farms: 2, unseen: [9] });
    expect(reader.dropUnseen()).toBe(1);
    expect(P.Lymhurst.farm[9]).toBeNull();
    expect(P.Lymhurst.farm[12]).toBeTruthy();
  });

  it("is nobody else's", () => {
    send({ e: "hello", v: 1, server: "eu" }, { e: "island", mine: false, guild: true });
    on(0, "T8_PLAYERHOUSE");
    expect(reader.apply()).toBe(false);
    expect(reader.seen.place).toEqual({ other: true, guild: true });
  });
});

describe("timers", () => {
  it("start when most of a field was planted", () => {
    arrive();
    on(1, "T1_FARMHOUSE");
    const plants = field(1, "T8_FARM_PUMPKIN_SEED", NOW - 30 * HOUR);
    reader.apply();
    expect(TIMERS.Lymhurst.farm1).toBe(NOW - 30 * HOUR);
    // two harvested and replanted: still ready; the rest too: growing again
    const again = (list: number[]) =>
      list.forEach((old, k) => {
        send({ e: "harvest", id: old, items: [["T8_PUMPKIN", 5]] }, { e: "gone", id: old });
        send({ e: "grow", id: on(1, "T8_FARM_PUMPKIN_SEED", k % 9, 1), at: NOW, done: 0 });
      });
    again(plants.slice(0, 2));
    reader.apply();
    expect(TIMERS.Lymhurst.farm1).toBe(NOW - 30 * HOUR);
    again(plants.slice(2));
    reader.apply();
    expect(TIMERS.Lymhurst.farm1).toBe(NOW);
  });

  it("end when the field is empty", () => {
    arrive();
    on(1, "T1_FARMHOUSE");
    const plants = field(1, "T8_FARM_PUMPKIN_SEED", NOW - 30 * HOUR);
    reader.apply();
    for (const x of plants) send({ e: "harvest", id: x, items: [] }, { e: "gone", id: x });
    reader.apply();
    expect(TIMERS.Lymhurst.farm1).toBeUndefined();
    expect(P.Lymhurst.farm[1]).toMatchObject({ type: "farm", k: "PUMPKIN" });
  });

  it("follow the laborers' running job, and only that", () => {
    arrive();
    on(0, "T8_PLAYERHOUSE");
    const lab = on(0, "T8_LABOURER_MAGE", 3, 3);
    send({ e: "lab", id: lab, t: { 6: NOW - 400 * HOUR, 7: NOW - 500 * HOUR }, j: null });
    reader.apply();
    expect(TIMERS.Lymhurst?.farm0).toBeUndefined();
    send({ e: "lab", id: lab, t: { 6: NOW - 400 * HOUR, 7: NOW - 2 * HOUR, 8: NOW + 20 * HOUR }, j: "T7_JOURNAL_MAGE_FULL" });
    reader.apply();
    expect(TIMERS.Lymhurst.farm0).toBe(NOW - 2 * HOUR);
  });
});

describe("chests", () => {
  const box = (i: number, dx: number) => on(i, "T5_FURNITUREITEM_CHEST", dx, 5);
  it("go into their house or the bank and stay the same chest", () => {
    arrive();
    on(0, "T5_PLAYERHOUSE");
    const [a, b] = [box(0, 3), box(0, 5)];
    send({ e: "obj", id: 900, type: "FOREST_GREEN_T1_BANK_ISLAND", x: 173, z: 98 });
    send({ e: "tabs", id: 900, tabs: [["t1", "@BUILDINGS_T1_BANK"], ["t2", "Loot <b>"]] });
    send({ e: "chest", id: a, tab: "x", items: [[1, 2], [2, 1], [4, 30]] }, { e: "chest", id: b, tab: "y", items: [] });
    send({ e: "chest", id: 900, tab: "t1", items: [[3, 5]] }, { e: "chest", id: 900, tab: "t2", items: [[5, 1], [9999, 1]] });
    reader.apply();
    const { farm0, bank } = ST.Lymhurst;
    expect(farm0.chests.map((c: any) => [c.n, c.items])).toEqual([
      ["Chest 1", { "Adept's Bag|0": 2, "Adept's Bag|1": 1, "Pine Logs|2": 30 }],
      ["Chest 2", {}]
    ]);
    expect(bank.chests.map((c: any) => [c.n, c.items])).toEqual([
      ["Bank", { "Pine Logs|0": 5 }],
      ["Loot <b>", { "UNIQUE_THING|0": 1 }]
    ]);
    expect(market.itemOf("Pine Logs|2").id).toBe("T4_WOOD_LEVEL2@2");

    // renamed on the page, then opened again another day: the object has a new number
    farm0.chests[0].n = "Gear";
    arrive();
    on(0, "T5_PLAYERHOUSE");
    send({ e: "chest", id: box(0, 3), tab: "x", items: [[1, 1]] });
    reader.apply();
    expect(ST.Lymhurst.farm0.chests.map((c: any) => c.n)).toEqual(["Gear", "Chest 2"]);
    expect(ST.Lymhurst.farm0.chests[0].items).toEqual({ "Adept's Bag|0": 1 });
  });

  it("wait for the list of items", () => {
    arrive();
    expect(reader.needsItems()).toBe(false);
  });
});

describe("while something else is on screen", () => {
  it("islands read in the meantime wait, and all of them get into the plan", () => {
    arrive();
    on(0, "T5_PLAYERHOUSE");
    expect(reader.waiting()).toBe(true);
    send({ e: "leave" });
    arrive("ISLAND-PLAYER-MOUNTAIN-0001c");
    on(1, "T4_PLAYERHOUSE", 0, 0, "Fort Sterling");
    send({ e: "leave" });
    expect(reader.lastPlace().city).toBe("Fort Sterling");
    expect(P.Lymhurst.farm[0]).toBeNull();
    expect(reader.apply()).toBe(true);
    expect([P.Lymhurst.farm[0]?.t, P["Fort Sterling"].farm[1]?.t, LV["Fort Sterling"]]).toEqual([5, 4, 3]);
    expect(reader.waiting()).toBe(false);
    expect(reader.apply()).toBe(false);
  });

  it("the end of the connection loses nothing", () => {
    arrive();
    on(0, "T5_PLAYERHOUSE");
    reader.hangUp();
    expect(reader.seen.place).toBeNull();
    expect(reader.apply()).toBe(true);
    expect(P.Lymhurst.farm[0]?.t).toBe(5);
  });

  it("an island of another server is not written into this one", () => {
    send({ e: "hello", v: 1, server: "us" }, { e: "island", mine: true, map: "ISLAND-PLAYER-FOREST-0001f", who: "aa11" });
    on(0, "T5_PLAYERHOUSE");
    send({ e: "leave" });
    expect(reader.waiting()).toBe(false);
    expect(reader.apply()).toBe(false);
    expect(P.Lymhurst.farm[0]).toBeNull();
  });
});

describe("the bank", () => {
  it("shows every tab, also the ones not opened yet, and when the others were read", () => {
    arrive();
    send({ e: "obj", id: 900, type: "FOREST_GREEN_T1_BANK_ISLAND", x: 173, z: 98 });
    send({ e: "tabs", id: 900, tabs: [["t1", "@BUILDINGS_T1_BANK"], ["t2", "Loot"], ["t3", "Runes"]] });
    send({ e: "chest", id: 900, tab: "t2", items: [[1, 1]] });
    reader.apply();
    expect(ST.Lymhurst.bank.chests.map((c: any) => [c.n, c.at ?? null])).toEqual([["Bank", null], ["Loot", NOW], ["Runes", null]]);
  });
  it("tells how many chests in the houses are left to open", () => {
    arrive();
    on(0, "T5_PLAYERHOUSE");
    const [a] = [on(0, "T5_FURNITUREITEM_CHEST", 3, 5), on(0, "T5_FURNITUREITEM_CHEST", 5, 5)];
    send({ e: "chest", id: a, tab: "x", items: [] }, { e: "focus", now: 12000, max: 30000 });
    expect(reader.progress()).toMatchObject({ boxes: 2, boxesRead: 1 });
    expect(reader.seen.focus).toEqual({ now: 12000, max: 30000 });
  });
});

describe("silver", () => {
  it("belongs to the character that has it, stays when the game is closed, and no visitor sees it", async () => {
    arrive("ISLAND-PLAYER-FOREST-0001f", "first");
    send({ e: "money", silver: 48230118, gold: 120 });
    expect(reader.apply()).toBe(true);
    expect(reader.apply()).toBe(false);
    arrive("ISLAND-PLAYER-FOREST-0001b", "second");
    send({ e: "money", silver: 5, gold: 0 });
    reader.apply();
    send({ e: "leave" });
    expect(S.chars.map((c: any) => c.money)).toEqual([{ silver: 48230118, gold: 120, at: NOW }, { silver: 5, gold: 0, at: NOW }]);
    const { publicPlan } = await load("../../../api/_lib/islandPlan.js");
    expect(JSON.stringify(publicPlan(state.plan()))).not.toMatch(/money|48230118/);
  });
});

describe("characters", () => {
  it("keep their own islands", () => {
    P.Lymhurst.farm[5] = { type: "farm", k: "BEAN" };
    arrive("ISLAND-PLAYER-FOREST-0001f", "first");
    on(0, "T5_PLAYERHOUSE");
    reader.apply();
    arrive("ISLAND-PLAYER-FOREST-0001b", "second");
    on(2, "T3_PLAYERHOUSE");
    reader.apply();
    expect(S.chars.map((c: any) => [c.id, c.w])).toEqual([[1, "first"], [2, "second"]]);
    expect(S.ch).toBe(1);
    expect([LV.Lymhurst, P.Lymhurst.farm[0]?.t, P.Lymhurst.farm[2]]).toEqual([6, 5, null]);
    state.setCh(2);
    expect([LV.Lymhurst, P.Lymhurst.farm[0], P.Lymhurst.farm[2]?.t, P.Lymhurst.farm[5]]).toEqual([2, null, 3, null]);
  });
});

it("ignores what it does not know", () => {
  expect(() => send({ e: "constructor" }, { e: "new" }, null as never)).not.toThrow();
});
