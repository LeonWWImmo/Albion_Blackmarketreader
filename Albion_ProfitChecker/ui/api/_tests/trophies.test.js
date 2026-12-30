import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEEP, handleTrophies, rangesFor, shortCode, trophiesOf } from "../_lib/trophies.js";
import { rowsOrNone } from "../_lib/islandsStore.js";
import { memoryTrophyStore } from "../_lib/trophiesStore.js";

const START = Date.parse("2026-12-28T12:00:00Z"); // a Monday
const MIN = 60_000;
const DAY = 86_400_000;
let time;
let store;
let feed;
let deps;
const kill = (id, fame, killer = "P1", daysAgo = 0) => ({
  id,
  time: new Date(START - daysAgo * DAY).toISOString(),
  fame,
  participants: 1,
  killer: { id: killer, name: "Leon", guildName: "Reds", itemPower: 1400, gear: { MainHand: { type: "T8_MAIN_SWORD" } } },
  victim: { id: "V", name: `Victim${id}`, guildName: null, itemPower: 1300, gear: { Bag: { type: "T8_BAG", quality: 1, count: 1 } } }
});
beforeEach(() => {
  time = START;
  store = memoryTrophyStore(async (user) => (user === "ann" ? "isle-1" : null));
  feed = { week: [kill(1, 5000), kill(2, 90000)], lastWeek: [], month: [kill(3, 70000, "P1", 20)], lastMonth: [] };
  deps = {
    store,
    userFromToken: async (token) => (token === "bad" ? null : { id: token }),
    now: () => new Date(time),
    cronSecret: "cron",
    findPlayer: async (region, name) => ({ leon: { id: "P1", name: "Leon", guildName: "Reds" }, mira: { id: "P2", name: "Mira", guildName: null } })[name.toLowerCase()] ?? null,
    killFame: vi.fn(async () => 1_000_000),
    playerFame: async (region) => ({ eu: 500, us: 90 })[region] ?? 0,
    topKills: vi.fn(async (region, id, range) => feed[range]),
    values: vi.fn(async () => ({ table: new Map([["T8_BAG", new Map([[1, 1000]])]]) }))
  };
});
const get = (action, user, query = {}) => handleTrophies(action, { method: "GET", query: { region: "eu", ...query }, token: user }, deps);
const post = (action, user, body = {}) => handleTrophies(action, { method: "POST", body: { region: "eu", ...body }, token: user }, deps);
const link = (user = "ann", name = "leon", who = shortCode("Leon")) => post("fighter-link", user, { name, who });
const run = () => handleTrophies("kills-run", { method: "GET", token: "cron" }, deps);

describe("the kill fame day by day", () => {
  const days = async () => (await get("trophies", "ann", { fresh: "1" })).body.days;
  it("is noted with every look, the last one of a day counts", async () => {
    expect((await link()).body.days).toEqual([{ d: "2026-12-28", f: 1_000_000 }]);
    time += 11 * MIN;
    deps.killFame = async () => 1_200_000;
    expect(await days()).toEqual([{ d: "2026-12-28", f: 1_200_000 }]);
    time += DAY;
    deps.killFame = async () => 1_100_000; // an old page of the killboard
    expect(await days()).toHaveLength(1);
    time += 11 * MIN;
    deps.killFame = async () => 1_500_000;
    expect(await days()).toEqual([{ d: "2026-12-28", f: 1_200_000 }, { d: "2026-12-29", f: 1_500_000 }]);
    await post("fighter-unlink", "ann");
    expect(await store.fameDays("eu", "P1")).toEqual([]);
  });
  it("is left out when the killboard does not say it", async () => {
    deps.killFame = async () => Promise.reject(new Error("502"));
    const { body } = await link();
    expect([body.kills.length, body.days]).toEqual([3, []]);
  });
  it("the job also notes the ranking, and goes on when that fails", async () => {
    deps.noteDays = vi.fn(async () => {});
    expect((await run()).body.noted).toBe(true);
    expect(deps.noteDays).toHaveBeenCalledOnce();
    deps.noteDays = async () => Promise.reject(new Error("database"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect((await run()).body).toMatchObject({ noted: false, failed: 0 });
  });
});

describe("the avatar", () => {
  const worn = (id, avatar, ring) => ({ ...kill(id, 5000), look: { avatar, ring } });
  it("is the one of the newest kill, looked for in two months the first time", async () => {
    feed.week = [worn(8, "AVATAR_WOLF_01", "RING1"), worn(9, "AVATAR_BEAR_01", "")];
    expect((await link()).body.fighter.look).toEqual({ a: "AVATAR_BEAR_01" });
    expect(await store.looks(["ann", "bo"], "eu")).toEqual(new Map([["ann", { a: "AVATAR_BEAR_01" }]]));
    deps.topKills.mockClear();
    feed.week = [];
    time += 11 * MIN;
    expect((await get("trophies", "ann", { fresh: "1" })).body.fighter.look).toEqual({ a: "AVATAR_BEAR_01" });
    expect(deps.topKills).toHaveBeenCalledTimes(2);
  });
  it("is asked for once more for a character linked before avatars were kept, then not again", async () => {
    await link();
    await store.changeLook({ region: "eu", player_id: "P1" }, { avatar: null, ring: null });
    // on a Monday the last week is asked for too
    for (const times of [4, 2]) {
      deps.topKills.mockClear();
      time += 11 * MIN;
      expect((await get("trophies", "ann", { fresh: "1" })).body.fighter).not.toHaveProperty("look");
      expect(deps.topKills).toHaveBeenCalledTimes(times);
    }
  });
});

describe("the database without the history's tables", () => {
  it("answers with nothing instead of an error", async () => {
    expect(await rowsOrNone({ data: null, error: { code: "PGRST205", message: "no table" } })).toEqual([]);
    await expect(rowsOrNone({ data: null, error: { code: "57014", message: "slow" } })).rejects.toThrow("slow");
  });
});

describe("linking a character", () => {
  it("names the character the way the Windows program does", () => {
    // SHA-256 of "bmr-island-reader:Leon", its first 6 bytes (reader/Island.cs ShortCode)
    expect(shortCode("Leon")).toMatch(/^[0-9a-f]{12}$/);
    expect(shortCode("Leon")).not.toBe(shortCode("leon"));
  });
  it("shows who has the name on every server, without an account", async () => {
    deps.findPlayer = async (region, name) => {
      if (region === "asia") throw new Error("502");
      return { id: `P-${region}`, name: "Leon", guildName: region === "eu" ? "Reds" : null };
    };
    const find = (name) => handleTrophies("fighter-find", { method: "GET", query: { name }, token: null, client: "ip" }, deps);
    expect((await find("leon")).body).toEqual({ found: [{ region: "eu", name: "Leon", guild: "Reds", fame: 500 }, { region: "us", name: "Leon", guild: "", fame: 90 }], down: ["asia"] });
    expect((await find("<b>")).status).toBe(400);
    deps.findLimiter = { take: () => false };
    expect((await find("leon")).status).toBe(429);
  });
  it("works with the name alone, and the game confirms it later", async () => {
    expect((await link("ann", "leon", "")).body.fighter).toMatchObject({ name: "Leon", sure: false });
    expect((await post("fighter-verify", "ann", { who: shortCode("Mira") })).body).toEqual({ sure: false });
    expect((await post("fighter-verify", "bo", { who: shortCode("Leon") })).status).toBe(404);
    expect((await post("fighter-verify", "ann", { who: shortCode("Leon") })).body).toEqual({ sure: true });
    expect((await get("trophies", "ann")).body.fighter.sure).toBe(true);
    expect((await get("kills-top", null, { range: "all" })).body.rows[0].killer.sure).toBe(true);
    await link("ann", "leon", ""); // linking it again keeps that
    expect((await get("trophies", "ann")).body.fighter.sure).toBe(true);
  });
  it("only leaves its account for one that shows it in the game", async () => {
    await link("ann", "leon", "");
    expect((await link("bo", "leon", "")).status).toBe(409);
    expect((await link("bo", "leon", shortCode("Mira"))).status).toBe(409);
    expect((await get("trophies", "ann")).body.fighter.name).toBe("Leon");
    expect((await link("bo", "leon")).status).toBe(200);
    expect((await get("trophies", "ann")).body.fighter).toBeNull();
    // confirmed now: the code is no secret, so it does not move it once more
    expect((await link("ann", "leon")).status).toBe(409);
    expect((await get("trophies", "bo")).body.fighter).toMatchObject({ name: "Leon", sure: true });
    time += 13 * DAY;
    await get("trophies", "bo", { fresh: "1" }); // still here
    time += 13 * DAY;
    expect((await link("ann", "leon")).status).toBe(409);
    time += 2 * DAY;
    expect((await link("ann", "leon", "")).status).toBe(409);
    expect((await link("ann", "leon")).status).toBe(200);
  });
  it("needs an account and a name that exists", async () => {
    expect((await link("ann", "nobody", shortCode("nobody"))).status).toBe(404);
    expect((await link("ann", "<b>", shortCode("Leon"))).status).toBe(400);
    expect((await link("bad")).status).toBe(401);
    expect(await store.fighterOf("ann", "eu")).toBeNull();
    const { status, body } = await link();
    expect(status).toBe(200);
    expect(body.fighter).toMatchObject({ name: "Leon", guild: "Reds" });
    expect(body.kills.map((k) => k.fame)).toEqual([90000, 70000, 5000]);
    expect(body.kills[0]).toEqual({ eid: 2, at: START, fame: 90000, worth: 1000, killer: { n: "Leon", g: "Reds", ip: 1400, w: "T8_MAIN_SWORD", set: { MainHand: "T8_MAIN_SWORD" }, sure: true }, victim: { n: "Victim2", g: "", ip: 1300, set: { Bag: "T8_BAG" } }, gear: ["T8_BAG"], group: 1 });
  });
  it("adds both sets to kills kept before, once, and gives up on the ones Albion no longer lists", async () => {
    await link();
    const bare = ({ set, ...p }) => p;
    for (const k of await store.kills("eu", "P1")) await store.changeKill("eu", k.event_id, { ...k.data, killer: bare(k.data.killer), victim: bare(k.data.victim) });
    feed.month = [];
    time += DAY;
    const { body } = await get("trophies", "ann", { fresh: "1" });
    expect(body.kills.map((k) => [k.eid, k.killer.set, k.victim.set])).toEqual([[2, { MainHand: "T8_MAIN_SWORD" }, { Bag: "T8_BAG" }], [3, {}, {}], [1, { MainHand: "T8_MAIN_SWORD" }, { Bag: "T8_BAG" }]]);
    deps.topKills.mockClear();
    time += DAY;
    await get("trophies", "ann", { fresh: "1" });
    expect(deps.topKills.mock.calls.map((c) => c[2])).not.toContain("lastMonth");
  });
  it("can be changed and undone, and a character has one account", async () => {
    await link();
    await post("fighter-link", "ann", { name: "Mira", who: shortCode("Mira") });
    expect((await get("trophies", "ann")).body.fighter.name).toBe("Mira");
    expect(await store.kills("eu", "P1")).toEqual([]);
    await link("ann", "leon", "");
    await link("bo");
    expect((await get("trophies", "ann")).body).toEqual({ fighter: null, kills: [], days: [], due: false });
    expect((await get("trophies", "bo")).body.kills).toHaveLength(3);
    await post("fighter-unlink", "bo");
    expect((await get("trophies", "bo")).body.fighter).toBeNull();
    expect((await get("kills-top", null)).body.rows).toEqual([]);
  });
  it("still works while the killboard is down, and says so when it cannot look up the name", async () => {
    deps.topKills = async () => Promise.reject(new Error("502"));
    expect((await link()).body).toMatchObject({ fighter: { name: "Leon", checked: null }, kills: [] });
    deps.findPlayer = async () => Promise.reject(new Error("502"));
    expect((await link()).status).toBe(502);
  });
});

describe("a character whose kills did not come yet", () => {
  it("is asked for again after a minute, once they are there after ten", async () => {
    deps.topKills = async () => {
      throw new Error("down");
    };
    expect((await link()).body).toMatchObject({ due: false, next: 60_000, fighter: { checked: null } });
    time += 61_000;
    expect((await get("trophies", "ann")).body.due).toBe(true);
    deps.topKills = async () => [];
    expect((await get("trophies", "ann", { fresh: 1 })).body).toMatchObject({ due: false, next: 600_000, fighter: { checked: time } });
    time += 61_000;
    expect((await get("trophies", "ann")).body).toMatchObject({ due: false, next: 539_000 });
  });
});

describe("new kills", () => {
  it("come by themselves, asked for at most every 10 minutes and once at a time", async () => {
    await link();
    deps.topKills.mockClear();
    feed.week = [kill(9, 400000), ...feed.week];
    expect((await get("trophies", "ann", { fresh: "1" })).body.kills).toHaveLength(3);
    expect(deps.topKills).not.toHaveBeenCalled();
    time += 11 * MIN;
    expect((await get("trophies", "ann")).body.due).toBe(true);
    deps.values.mockClear();
    await Promise.all([get("trophies", "ann", { fresh: "1" }), get("trophies", "ann", { fresh: "1" })]);
    expect(deps.topKills.mock.calls.map((c) => c[2])).toEqual(["week", "lastWeek"]);
    expect(deps.values).toHaveBeenCalledWith("eu", ["T8_BAG"]); // only the new one is priced
    expect((await get("trophies", "ann")).body.kills[0].eid).toBe(9);
  });
  it("never leave more than the best ones, and nobody else's", async () => {
    feed.week = [...Array.from({ length: 40 }, (_, i) => kill(100 + i, 1000 * (i + 1))), kill(500, 9e9, "OTHER")];
    await link();
    const { kills } = (await get("trophies", "ann")).body;
    expect(kills).toHaveLength(KEEP);
    expect(kills[0].fame).toBe(70000);
    time += 11 * MIN;
    feed.week = [kill(600, 95000), kill(601, 10)];
    await get("trophies", "ann", { fresh: "1" });
    const now = await store.kills("eu", "P1");
    expect(now).toHaveLength(KEEP);
    expect(now[0].event_id).toBe(600);
    expect(now.some((k) => k.event_id === 601)).toBe(false);
  });
  it("of a week that ended since the last look are not missed", () => {
    const monday = START - 12 * 3600_000;
    const wednesday = monday + 2 * DAY;
    expect(rangesFor(new Date(wednesday - MIN).toISOString(), wednesday)).toEqual(["week"]);
    expect(rangesFor(new Date(START - MIN).toISOString(), START)).toEqual(["week", "lastWeek"]);
    expect(rangesFor(new Date(monday - MIN).toISOString(), START)).toEqual(["week", "lastWeek"]);
    expect(rangesFor(new Date(START - 20 * DAY).toISOString(), START)).toContain("month");
    expect(rangesFor(null, START)).toHaveLength(4);
  });
  it("are looked up once a day for who is not here, not for who left long ago", async () => {
    await link();
    deps.topKills.mockClear();
    expect((await handleTrophies("kills-run", { method: "GET", token: "ann" }, deps)).status).toBe(401);
    expect((await run()).body.waiting).toBe(0);
    time += 21 * 3600_000;
    expect((await run()).body).toEqual({ waiting: 1, checked: 1, failed: 0, noted: true });
    expect((await run()).body.waiting).toBe(0);
    time += 31 * DAY;
    expect((await run()).body.waiting).toBe(0);
    await get("trophies", "ann", { fresh: "1" });
    time += DAY;
    expect((await run()).body.waiting).toBe(1);
  });
});

describe("the best kills of everybody", () => {
  it("are ranked by fame, of the last 7 days or ever, with the way to open islands", async () => {
    await link();
    const week = await get("kills-top", null, { range: "week" });
    expect(week.maxAge).toBeGreaterThan(0);
    expect(week.body.rows.map((r) => r.fame)).toEqual([90000, 5000]);
    expect(week.body.rows[0]).toMatchObject({ killer: { n: "Leon" }, isle: "isle-1" });
    expect((await get("kills-top", null, { range: "all" })).body.rows).toHaveLength(3);
    feed.week = [kill(20, 60000), kill(21, 65000)];
    time += 11 * MIN;
    await get("trophies", "ann", { fresh: "1" });
    expect((await get("kills-top", null, { range: "all" })).body.rows.map((r) => r.fame)).toEqual([90000, 70000, 65000]); // three a player
    expect((await get("kills-top", null, { region: "us" })).body.rows).toEqual([]);
    expect(JSON.stringify(week.body)).not.toMatch(/user_id|ann|player_id/);
  });
  it("have room for everybody, however many the strongest ones hold", async () => {
    const rows = [];
    for (let p = 0; p < 20; p++) {
      await store.linkFighter({ user_id: `u${p}`, region: "eu", player_id: `F${p}`, name: `F${p}`, guild: "", linked_at: "", tried_at: "", seen_at: "", verified_at: null });
      for (let k = 0; k < KEEP; k++) rows.push({ region: "eu", event_id: p * 100 + k, player_id: `F${p}`, at: new Date(START).toISOString(), fame: 1e6 - p * 1000 - k, worth: 0, data: { killer: {}, victim: {}, gear: [], group: 1 } });
    }
    await store.addKills(rows);
    const { rows: top } = (await get("kills-top", null)).body;
    expect(top).toHaveLength(50);
    expect(new Set(top.map((r) => r.killer.n)).size).toBe(17);
  });
  it("hang on the island for its visitors", async () => {
    await link();
    expect((await trophiesOf(store, "ann", "eu")).map((k) => k.fame)).toEqual([90000, 70000, 5000]);
    expect(await trophiesOf(store, "bo", "eu")).toEqual([]);
  });
});
