import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { parseIslandPrices } from "../_lib/aodp.js";
import { npcPrice } from "../_lib/islandData.js";
import { cleanGuildDoc, cleanSpot } from "../_lib/islandPlan.js";
import { handleIslands } from "../_lib/islandsApi.js";
import { parseItemList } from "../_lib/itemList.js";
import { createMemoryIslandsStore } from "../_lib/islandsMemoryStore.js";
import { createValuer, storedIn } from "../_lib/storedValue.js";

const NOW = new Date("2026-12-24T12:00:00Z");
const farm = (k) => ({ type: "farm", k });
const plan = (spots = [farm("CARROT")], extra = {}) => ({
  P: { Lymhurst: { farm: spots, small: [] } },
  LV: { Lymhurst: 6 },
  TIMERS: {},
  ST: { Lymhurst: { bank: { chests: [{ n: "Secret chest", items: { "Bag|0": 3 }, seen: [] }], silver: 5e6 } } },
  s: { chars: [{ id: 1, n: "Hidden name" }], hall: [], ...extra }
});

let store;
let deps;
const call = (action, { user, query = {}, body, region = "eu" } = {}) =>
  handleIslands(action, { method: body ? "POST" : "GET", query: { region, ...query }, body: body && { region, ...body }, token: user ?? null, client: "test" }, deps);
/** Saves over whatever the player has there now. */
const save = async (user, name, look, data = plan()) => {
  const base = (await call("mine", { user })).body.saved?.at ?? 0;
  return call("save", { user, body: { name, look, data, base } });
};
const idOf = async (user) => (await call("ranking", { user })).body.rows.find((r) => r.me).id;
const guildDo = (user, action, data = {}) => call("guild-do", { user, body: { action, ...data } });

beforeEach(() => {
  store = createMemoryIslandsStore();
  deps = {
    store,
    userFromToken: async (token) => (token === "bad" ? null : { id: token }),
    now: () => NOW,
    valueOf: async (region, data) => storedIn(data, () => undefined).silver,
    trophiesOf: async () => []
  };
});

describe("a player's plan", () => {
  it("comes back as it was sent, in the same order", async () => {
    const { body } = await save("ann", "Ann", "private");
    expect(body.at).toBe(NOW.getTime());
    const mine = (await call("mine", { user: "ann" })).body;
    expect(JSON.stringify(mine.saved.data)).toBe(JSON.stringify(plan()));
    expect(mine.guild.info).toBeNull();
    expect((await call("mine", { user: "ann", region: "us" })).body.saved).toBeNull();
  });
  it("is not sent again to a browser that has it", async () => {
    const { at } = (await save("ann", "Ann", "private")).body;
    expect((await call("mine", { user: "ann", query: { have: String(at) } })).body.saved).toEqual({ at });
    expect((await call("mine", { user: "ann", query: { have: String(at - 1) } })).body.saved.data).toEqual(plan());
  });
  it("is not saved over one changed somewhere else", async () => {
    const { at } = (await save("ann", "Ann", "private")).body;
    const put = (base, k) => call("save", { user: "ann", body: { name: "Ann", look: "private", data: plan([farm(k)]), base } });
    expect((await put(0, "BEAN")).status).toBe(409);
    expect((await put(at - 1, "BEAN")).status).toBe(409);
    expect((await call("mine", { user: "ann" })).body.saved.data).toEqual(plan());
    expect((await put(at, "BEAN")).status).toBe(200);
  });
  it("needs an account, a known server and a plan", async () => {
    expect((await call("mine")).status).toBe(401);
    expect((await call("mine", { user: "bad" })).status).toBe(401);
    expect((await call("mine", { user: "ann", region: "mars" })).status).toBe(400);
    expect((await call("save", { user: "ann", body: { data: [] } })).status).toBe(400);
    expect((await call("save", { user: "ann", body: { data: { P: "x".repeat(1_000_001) } } })).status).toBe(413);
    expect((await call("nope")).status).toBe(404);
  });
  it("keeps its value while there are no prices", async () => {
    await save("ann", "Ann", "public");
    const before = (await call("ranking")).body.rows[0].v;
    deps.valueOf = async () => null;
    await save("ann", "Ann 2", "public");
    expect((await call("ranking")).body.rows[0]).toMatchObject({ n: "Ann 2", v: before });
  });
});

describe("the value of a plan", () => {
  const house = { type: "house", t: 6, lab: null };
  const stored = (st, more = {}) => ({ P: { Lymhurst: { farm: [house, farm("CARROT")], small: [] } }, LV: { Lymhurst: 6 }, ST: { Lymhurst: st }, s: {}, ...more });
  const chest = (items) => ({ chests: [{ n: "C", items, seen: [] }] });
  const ids = (name) => ({ Bag: "T4_BAG", Rune: "T4_RUNE" })[name];
  it("is the items in the chests and the silver, of every character, and nothing that was built", () => {
    const second = { id: 2, n: "Two", d: stored({ farm0: { ...chest({ "Bag|1": 1 }), silver: 5 } }) };
    const data = stored({ farm0: { ...chest({ "Bag|1": 2, "Rune|0": 10, "Unknown|0": 9 }), silver: 1000 }, bank: { chests: [], silver: 200, gold: 1e9 } }, { value: 1e15, s: { chars: [{ id: 1, n: "One" }, second], px: { "Bag|1": 1e9 } } });
    expect(storedIn(data, ids)).toEqual({ items: new Map([["T4_BAG@1", 3], ["T4_RUNE", 10]]), silver: 1205 });
    expect(storedIn(stored({}), ids)).toEqual({ items: new Map(), silver: 0 });
  });
  it("takes the silver read in the game over what the player noted, character by character", () => {
    const money = (silver) => ({ silver, gold: 3, at: 1 });
    const second = { id: 2, n: "Two", d: stored({ bank: { chests: [], silver: 5 } }) };
    const with_ = (one, two) => stored({ bank: { chests: [], silver: 200 } }, { s: { ch: 1, chars: [{ id: 1, n: "One", ...one }, { ...second, ...two }] } });
    expect(storedIn(with_({}, {}), ids).silver).toBe(205);
    expect(storedIn(with_({ money: money(1000) }, {}), ids).silver).toBe(1005);
    expect(storedIn(with_({ money: money(1000) }, { money: money(70) }), ids).silver).toBe(1070);
    expect(storedIn(with_({ money: money(-9) }, { money: "x" }), ids).silver).toBe(5);
  });
  it("leaves out chests of a house that is gone, nonsense and minus amounts", () => {
    expect(storedIn(stored({ farm1: { silver: 7 }, farm9: { silver: 7 }, x: { silver: 7 }, farm0: { ...chest({ "Bag|0": -3, "Rune|0": "x" }), silver: -5 } }), ids)).toEqual({ items: new Map(), silver: 0 });
    expect(storedIn(stored({ bank: { silver: 1e300 } }), ids).silver).toBe(1e12);
    for (const data of [{}, { ST: null }, { ST: { Lymhurst: 5 } }, { s: { chars: "x" } }, { ST: { Lymhurst: { bank: { chests: [null, { items: 5 }] } } } }, { s: { chars: [null, { d: 4 }] } }]) expect(storedIn(data, ids)).toEqual({ items: new Map(), silver: 0 });
    expect(cleanSpot("farm", { type: "constructor", k: "CARROT" })).toBeNull();
    expect(cleanSpot("farm", { type: "house", t: 99, lab: "<b>", n: "x" })).toEqual({ type: "house", t: 8, lab: null });
  });
  it("asks for each price once an hour, and has no value while there are none", async () => {
    let now = 0;
    const loadValues = vi.fn(async () => ({ table: new Map([["T4_BAG", new Map([[1, 100]])]]), complete: true }));
    const valueOf = createValuer(loadValues, () => now, ids);
    const data = stored({ farm0: chest({ "Bag|0": 3, "Rune|0": 10 }) });
    expect(await valueOf("eu", data)).toBe(300);
    await valueOf("eu", data);
    expect(loadValues.mock.calls).toEqual([["eu", ["T4_BAG", "T4_RUNE"]]]);
    now = 61 * 60_000;
    loadValues.mockRejectedValueOnce(new Error("429"));
    expect(await valueOf("eu", data)).toBeNull();
    expect(await valueOf("us", data)).toBe(300);
  });
  it("counts every item, also when the prices kept so far are thrown away", async () => {
    const all = (_, list) => ({ table: new Map(list.map((id) => [id, new Map([[1, 100]])])), complete: true });
    const loadValues = vi.fn(async (region, list) => all(region, list));
    const valueOf = createValuer(loadValues, () => 0, (name) => name);
    const many = (n, tag) => stored({ farm0: chest(Object.fromEntries(Array.from({ length: n }, (_, i) => [`${tag}${i}|0`, 1]))) });
    await valueOf("eu", many(3, "A"));
    // another plan fills the list while this one waits for its own new item
    let go;
    loadValues.mockImplementationOnce(async (region, list) => (await new Promise((done) => (go = done)), all(region, list)));
    const waiting = valueOf("eu", many(4, "A"));
    await valueOf("eu", many(20_001, "B"));
    await valueOf("eu", many(1, "C"));
    go();
    expect(await waiting).toBe(400);
    await valueOf("eu", many(20_001, "D"));
    expect(await valueOf("eu", many(5, "D"))).toBe(500);
  });
  it("finds the items by the names in the game's chest log", () => {
    const names = JSON.parse(readFileSync(new URL("../../public/data/item-names-en.json", import.meta.url), "utf8"));
    expect(storedIn(stored({ bank: chest({ "Elder's Bag|1": 1 }) })).items).toEqual(new Map([[`${names["Elder's Bag"]}@1`, 1]]));
  });
});

describe("the ranking", () => {
  beforeEach(async () => {
    await save("ann", "Ann", "public", { ...plan(), ST: { Lymhurst: { bank: { chests: [], silver: 9e6 } } } });
    await save("bo", "", "private");
  });
  it("lists everybody, but only opens what is open", async () => {
    const { rows } = (await call("ranking", { user: "bo" })).body;
    expect(rows.map(({ r, n, open, me }) => [r, n, open, me])).toEqual([
      [1, "Ann", true, false],
      [2, "Unnamed player", false, true]
    ]);
    expect(JSON.stringify(rows)).not.toContain('"ann"');
    expect((await call("ranking")).status).toBe(200);
  });
  it("shows an island without chests, silver or names of characters", async () => {
    const { status, body } = await call("island", { query: { id: await idOf("ann") } });
    expect(status).toBe(200);
    expect(body).toMatchObject({ n: "Ann", hall: [] });
    expect(body.islands[0]).toMatchObject({ c: "Lymhurst", lv: 6 });
    expect(JSON.stringify(body)).not.toMatch(/Secret|silver|Hidden/);
  });
  it("remembers how everybody stood and says how it changed", async () => {
    const day = (back) => new Date(NOW.getTime() - back * 86_400_000).toISOString().slice(0, 10);
    const rows = async (query, user) => (await call("ranking", { user, query })).body;
    expect((await rows({})).since).toBeNull();
    await store.noteDays(day(5));
    const before = (await rows({})).rows;
    await save("bo", "Bo", "private", { ...plan(), ST: { Lymhurst: { bank: { chests: [], silver: 2e7 } } } });
    await store.noteDays(day(0));
    const now = await rows({ days: "7" });
    expect(now.since).toBe(day(5));
    expect(now.rows.map((r) => [r.n, r.r, r.was, r.v0])).toEqual([["Bo", 1, 2, before[1].v], ["Ann", 2, 1, 9e6]]);
    expect((await rows({ days: "1" })).since).toBeNull(); // nothing between yesterday and today
    const { body, maxAge } = await call("history", { query: { id: now.rows[0].id } });
    expect(body.days).toEqual([{ d: day(5), v: before[1].v, r: 2 }, { d: day(0), v: 2e7, r: 1 }]);
    expect(maxAge).toBeGreaterThan(0);
    expect((await call("history", { query: { id: "x" } })).status).toBe(400);
  });
  it("keeps private islands closed", async () => {
    const id = await idOf("bo");
    expect((await call("island", { query: { id } })).status).toBe(403);
    expect((await call("island", { user: "ann", query: { id } })).status).toBe(403);
    expect((await call("island", { user: "bo", query: { id } })).status).toBe(200);
    expect((await call("island", { query: { id: "x" } })).status).toBe(400);
  });
  it("opens an island for guild mates only", async () => {
    await save("bo", "Bo", "guild");
    const id = await idOf("bo");
    await guildDo("bo", "create", { me: "Bo", name: "Reds", city: "Martlock" });
    expect((await call("island", { user: "ann", query: { id } })).status).toBe(403);
    const { code } = (await call("guild", { user: "bo" })).body.info;
    await guildDo("ann", "join", { me: "Ann", code });
    expect((await call("island", { user: "ann", query: { id } })).status).toBe(200);
    const { rows } = (await call("ranking", { user: "ann", query: { scope: "guild" } })).body;
    expect(rows.map((r) => [r.n, r.g, r.open])).toEqual([["Ann", "Reds", true], ["Bo", "Reds", true]]);
  });
});

describe("a guild island", () => {
  const doc = { farm: [{ type: "house", t: 8, lab: null, n: "Regears" }], st: { farm0: { chests: [{ n: "A", items: { "Elder's Mace|0": 2 }, seen: [] }] } }, rg: [{ id: 1, w: "Bo", r: "Tank", p: [{ k: "Elder's Mace|0", h: "farm0", j: 0 }], h: "farm0", j: 0, at: 5, st: "open" }], sets: [], craft: {}, id: 2 };
  let code;
  beforeEach(async () => {
    code = (await guildDo("ann", "create", { me: "Ann", name: "Reds", city: "Martlock" })).body.info.code;
    await guildDo("bo", "join", { me: "Bo", code });
    await guildDo("cy", "join", { me: "Cy", code });
  });
  const guildSave = (user, v, data = doc) => call("guild-save", { user, body: { v, data } });

  it("is changed by leaders and officers only", async () => {
    expect((await guildSave("ann", 1)).body).toEqual({ v: 2 });
    expect((await guildSave("bo", 2)).status).toBe(403);
    expect((await guildDo("bo", "role", { user: "bo", role: "officer" })).status).toBe(403);
    expect((await guildDo("ann", "role", { user: "bo", role: "officer" })).status).toBe(200);
    expect((await guildSave("bo", 2)).body).toEqual({ v: 3 });
    expect((await guildSave("dan", 3)).status).toBe(404);
    expect((await call("guild", { user: "cy" })).body).toMatchObject({ v: 3, doc: { rg: [{ w: "Bo" }] } });
  });
  it("shows the invite to leaders and officers only", async () => {
    expect((await call("guild", { user: "bo" })).body.info.code).toBeUndefined();
    expect((await guildDo("bo", "code")).status).toBe(403);
    const next = (await guildDo("ann", "code")).body.info.code;
    expect(next).not.toBe(code);
    expect((await guildDo("dan", "join", { me: "Dan", code })).status).toBe(404);
  });
  it("answers a save on an old version with the newest plan", async () => {
    await guildSave("ann", 1);
    const late = await guildSave("ann", 1, { ...doc, rg: [] });
    expect(late.status).toBe(409);
    expect(late.body.now).toMatchObject({ v: 2, info: { name: "Reds" }, doc: { rg: [{ w: "Bo" }] } });
  });
  it("lets members mark their own regear only", async () => {
    await guildSave("ann", 1);
    expect((await guildDo("cy", "take", { id: 1, on: true })).status).toBe(403);
    const taken = await guildDo("bo", "take", { id: 1, on: true });
    expect(taken.body).toMatchObject({ v: 3, doc: { rg: [{ st: "taken", tk: NOW.getTime() }] } });
    const { doc: now, v } = taken.body;
    await guildSave("ann", v, { ...now, rg: [{ ...now.rg[0], logged: true }] }); // a chest log said the same
    expect((await guildDo("ann", "take", { id: 1, on: false })).body.doc.rg).toEqual(doc.rg);
    expect((await guildDo("ann", "take", { id: 9, on: true })).status).toBe(404);
  });
  it("allows one per player and server, and the leader deletes it", async () => {
    expect((await guildDo("bo", "create", { me: "Bo", name: "Two", city: "Martlock" })).status).toBe(409);
    expect((await call("guild-do", { user: "dan", region: "us", body: { action: "join", me: "Dan", code } })).status).toBe(409);
    expect((await guildDo("ann", "leave")).status).toBe(409);
    expect((await guildDo("cy", "leave")).body.info).toBeNull();
    expect((await guildDo("ann", "kick", { user: "bo" })).body.info.members).toHaveLength(1);
    expect((await guildDo("ann", "delete")).body.info).toBeNull();
    expect((await guildDo("ann", "constructor")).status).toBe(400);
  });
  it("keeps only what the tool writes", () => {
    const clean = cleanGuildDoc({ ...doc, evil: 1, farm: [{ type: "house", t: 8, n: "x".repeat(99) }, { type: "farm", k: "CARROT" }], st: { ...doc.st, __proto__x: {}, farm1: { chests: "x" } }, craft: { T8_BAG: 2, "<b>": 1 }, id: 1 });
    expect(clean.evil).toBeUndefined();
    expect(clean.farm).toEqual([{ type: "house", t: 8, lab: null, n: "x".repeat(24) }, null]);
    expect(Object.keys(clean.st)).toEqual(["farm0", "farm1"]);
    expect(clean.craft).toEqual({ T8_BAG: 2 });
    expect(clean.id).toBe(2);
    expect(clean.rg).toEqual(doc.rg);
    expect(cleanGuildDoc("x")).toBeNull();
    expect(clean).not.toHaveProperty("mv");
    const line = { at: 5, w: "Bo", k: "Bag|0", n: -2, h: "farm0", b: "Loot" };
    const more = cleanGuildDoc({ ...doc, sets: [{ n: "Tank", items: ["Bag|0"], want: 5 }, { n: "DPS", items: [], want: "x" }], mv: [{ ...line, evil: 1 }, { ...line, k: "<b>" }, { ...line, h: "sea" }, { ...line, n: 0 }, null] });
    expect(more.sets).toEqual([{ n: "Tank", items: ["Bag|0"], want: 5 }, { n: "DPS", items: [] }]);
    expect(more.mv).toEqual([line]);
    const items = { "Elder's Mace|0": -5, "Bag|0": "x", "Cape|0": 0 };
    expect(cleanGuildDoc({ ...doc, st: { bank: { chests: [{ id: "c1", n: "A", items, seen: [] }] } } }).st.bank.chests).toEqual([{ id: "c1", n: "A", items: { "Elder's Mace|0": -5 }, seen: [] }]);
  });
});

describe("island prices", () => {
  const at = (hours) => new Date(NOW.getTime() - hours * 3600e3).toISOString().slice(0, 19);
  const row = (city, sell, buy, sellAge = 1, buyAge = 1) => ({ item_id: "T3_WHEAT", city, quality: 1, sell_price_min: sell, sell_price_min_date: at(sellAge), buy_price_max: buy, buy_price_max_date: at(buyAge) });
  const parse = (...rows) => parseIslandPrices(rows, NOW).T3_WHEAT;
  it("keeps one price per city and leaves out typos and old outliers", () => {
    expect(parse(row("Caerleon", 100, 80), row("Bridgewatch", 110, 900), row("Lymhurst", 2, 70), row("Martlock", 40, 0, 200), row("Brecilien", 90, 0, 200))).toEqual([
      [100, 110, 0, 0, 0, 0, 90],
      [80, 0, 0, 70, 0, 0, 0]
    ]);
  });
  it("takes the cheapest quality of a mount", () => {
    const of = (quality, sell, buy) => ({ ...row("Caerleon", sell, buy), item_id: "T8_MOUNT_OX", quality });
    expect(parseIslandPrices([of(1, 0, 5), of(2, 900, 60), of(4, 800, 70)], NOW).T8_MOUNT_OX.map((side) => side[0])).toEqual([800, 70]);
  });
  it("uses old prices when there are no others, up to two weeks", () => {
    expect(parse(row("Caerleon", 100, 0, 300))?.[0][0]).toBe(100);
    expect(parse(row("Caerleon", 100, 0, 400))).toBeUndefined();
  });
});

describe("around one's own island", () => {
  it("are the most valuable public islands with a name, for everybody the same", async () => {
    await save("ann", "Ann", "public", { ...plan(), ST: { Lymhurst: { bank: { chests: [], silver: 9e6 } } } });
    await save("bo", "Bo", "private");
    await save("cy", "", "public");
    await save("di", "Di", "public");
    const found = await call("near");
    expect(found.body.rows.map((r) => r.n)).toEqual(["Ann", "Di"]);
    expect(Object.keys(found.body.rows[0])).toEqual(["id", "n", "v", "isl"]);
    expect(found.body.rows[0].isl).toMatchObject({ c: "Lymhurst", lv: expect.any(Number) });
    expect(JSON.stringify(found.body)).not.toMatch(/silver|chests/);
    deps.looksOf = async (ids) => new Map([[ids[1], { a: "AVATAR_WOLF_01", r: "RING1" }]]);
    expect((await call("near")).body.rows.map((r) => r.look)).toEqual([undefined, { a: "AVATAR_WOLF_01", r: "RING1" }]);
    deps.looksOf = async () => Promise.reject(new Error("database"));
    expect((await call("ranking")).status).toBe(200);
    delete deps.looksOf;
    expect(found.maxAge).toBeGreaterThan(0);
    expect(await call("near", { user: "ann" })).toEqual(found);
  });
});

describe("the game's items by number", () => {
  const TEXT = "   1: UNIQUE_HIDEOUT      : Hideout Construction Kit\r\n   2: T4_BAG@1      : Adept's Bag\r\n   4: T4_ODD\r\n";
  it("are read from the dump, line by line", () => {
    expect(parseItemList(TEXT)).toBe("UNIQUE_HIDEOUT\tHideout Construction Kit\nT4_BAG@1\n\nT4_ODD");
  });
  it("come without an account and are cached", async () => {
    deps.itemList = async () => "T4_BAG\tBag";
    expect(await call("items")).toEqual({ status: 200, body: { list: "T4_BAG\tBag" }, maxAge: 43200 });
    deps.itemList = async () => Promise.reject(new Error("down"));
    expect((await call("items")).status).toBe(500);
  });
});

it("a station may stand on a big spot too", () => {
  expect(cleanSpot("farm", { type: "station", k: "MILL", t: 3, x: 1 })).toEqual({ type: "station", k: "MILL", t: 3 });
  expect(cleanSpot("small", { type: "house", t: 4 })).toBeNull();
});
