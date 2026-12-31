import { beforeEach, describe, expect, it } from "vitest";
import { payouts } from "../../src/features/loot-split/core/valuation.ts";
import { CHANNEL_NAMES, forChannels } from "../_lib/channelCommands.js";
import { CHANNEL_COMMANDS } from "../_lib/discordChannels.js";
import { handleGuildInteraction, isGuildInteraction } from "../_lib/guildButtons.js";
import { splitMessage } from "../_lib/guildCards.js";
import { cleanGuildDoc } from "../_lib/islandPlan.js";
import { handleIslands } from "../_lib/islandsApi.js";
import { createMemoryIslandsStore } from "../_lib/islandsMemoryStore.js";
import { PARTS_MAX, SPLITS_MAX, owedByPlayer, shareOut } from "../_lib/lootSplits.js";
import { KEEP_MS, freshDoc } from "../_lib/regears.js";
import { memoryReminderStore } from "../_lib/remindersStore.js";

const START = Date.parse("2026-12-30T12:00:00Z");
const MACE = "Elder's Mace|1";
let time;
let store;
let channels;
let posts;
let pushed;
let deps;
let guildId;
const api = (action, user, body, query = {}) => handleIslands(action, { method: body ? "POST" : "GET", query: { region: "eu", ...query }, body: body && { region: "eu", ...body }, token: user }, deps);
const guildDo = (user, action, data = {}) => api("guild-do", user, { action, ...data });
const split = (user, what, data = {}) => guildDo(user, "split", { do: what, ...data });
const docOf = async () => (await store.guildById(guildId, { plan: true })).guild.data;
const saved = async (id) => (await docOf()).ls.find((s) => s.id === id);
async function put(more) {
  const { guild } = await store.guildById(guildId, { plan: true });
  await store.saveGuildDoc(guildId, guild.v, { ...freshDoc(), ...guild.data, ...more });
}
async function onDiscord() {
  await channels.addGuildChannel({ guild_id: guildId, owner_discord: "11", channel_id: "ch1", webhook_url: "hook", name: "reds", code: "AAAA2222" });
  for (const [user, id] of [["ann", "11"], ["bo", "22"], ["cy", "33"]]) await channels.saveLink(user, id);
}
const ROADS = { n: "Roads", t: 10_000_000, g: 10, no: "At the bank", p: [{ w: "Bo" }, { w: "Cy", s: 50 }, { w: "Stranger", r: 1_000_000 }] };

beforeEach(async () => {
  time = START;
  store = createMemoryIslandsStore();
  channels = memoryReminderStore();
  posts = [];
  pushed = [];
  let message = 0;
  deps = {
    store,
    userFromToken: async (id) => ({ id }),
    now: () => new Date(time),
    regear: {
      channels,
      messages: {
        send: async (url, payload) => (posts.push({ do: "send", id: String(10 ** 17 + ++message), ...payload }), { status: "ok", id: posts.at(-1).id }),
        edit: async (url, id, payload) => (posts.push({ do: "edit", id, ...payload }), { status: "ok" }),
        cut: async (url, id) => (posts.push({ do: "cut", id }), { status: "ok" })
      },
      push: async (device, text) => (pushed.push({ to: device.endpoint, ...text }), "ok")
    }
  };
  const { info } = (await guildDo("ann", "create", { me: "Ann", name: "Reds", city: "Martlock" })).body;
  guildId = info.id;
  await guildDo("bo", "join", { me: "Bo", code: info.code });
  await guildDo("cy", "join", { me: "Cy", code: info.code });
  await guildDo("ann", "role", { user: "cy", role: "officer" });
});

describe("sharing the loot", () => {
  it("is the same sum as the Loot Split tool", () => {
    for (const [t, g, p] of [
      [10_000_000, 10, [{ s: 100 }, { s: 50 }, { s: 100, r: 1_000_000 }]],
      [3_333_333, 0, [{ s: 100 }, { s: 100 }, { s: 100 }]],
      [500_000, 20, [{ s: 100, r: 600_000 }, { s: 100, r: 400_000 }]],
      [777, 100, [{ s: 100 }, { s: 0, r: 7 }]]
    ]) {
      const ours = shareOut({ t, g, p: p.map((x, i) => ({ w: `P${i}`, ...x })) });
      const theirs = payouts({ total: t, guildPct: g, players: p.map((x, i) => ({ name: `P${i}`, share: x.s, repair: x.r })) });
      expect(ours.p.map((x) => x.v)).toEqual(theirs.players.map((x) => Math.floor(x.silver + 1e-6)));
      // no silver is lost or made up
      expect(ours.gv + ours.p.reduce((sum, x) => sum + x.v, 0)).toBe(t);
    }
  });
});

describe("loot splits of a guild", () => {
  it("an officer writes one down, everybody gets their part", async () => {
    expect((await split("cy", "save", ROADS)).status).toBe(200);
    const s = await saved(1);
    expect(s).toMatchObject({ n: "Roads", by: "Cy", bu: "cy", t: 10_000_000, g: 10, no: "At the bank" });
    expect(s.p).toEqual([{ w: "Bo", u: "bo", s: 100, v: 3_240_000 }, { w: "Cy", u: "cy", s: 50, v: 1_620_000 }, { w: "Stranger", s: 100, r: 1_000_000, v: 4_240_000 }]);
    expect(s.gv).toBe(900_000);
  });
  it("says what is missing", async () => {
    expect((await split("bo", "save", ROADS)).status).toBe(403);
    expect((await split("ann", "save", { ...ROADS, t: 0 })).status).toBe(400);
    expect((await split("ann", "save", { ...ROADS, p: [] })).status).toBe(400);
    expect((await split("ann", "save", { ...ROADS, p: [{ w: "Bo", s: 0 }] })).status).toBe(400);
    expect((await split("ann", "save", { ...ROADS, p: Array.from({ length: PARTS_MAX + 1 }, (_, i) => ({ w: `P${i}` })) })).status).toBe(400);
    expect((await split("ann", "toString", {})).status).toBe(400);
    expect((await docOf())?.ls ?? []).toEqual([]);
  });
  it("counts a player once, and nobody waits for nothing", async () => {
    await split("ann", "save", { ...ROADS, p: [{ w: "Bo" }, { w: "bo" }, { w: "Cy", s: 0 }] });
    const { p } = await saved(1);
    expect(p.map((x) => x.w)).toEqual(["Bo", "Cy"]);
    expect(p[1]).toMatchObject({ v: 0, pd: START });
  });
  it("a member sees only their own line, and can say they got it", async () => {
    await split("ann", "save", ROADS);
    await split("ann", "save", { ...ROADS, n: "Without Bo", p: [{ w: "Cy" }] });
    const { doc } = (await api("guild", "bo")).body;
    expect(doc.ls).toHaveLength(1);
    expect(doc.ls[0]).toMatchObject({ n: "Roads", c: 3, p: [{ w: "Bo" }] });
    expect(JSON.stringify(doc.ls)).not.toMatch(/Stranger/);
    expect((await split("bo", "pay", { id: 1, w: "Cy", on: true })).status).toBe(403);
    expect((await split("bo", "pay", { id: 1, own: true, on: true })).status).toBe(200);
    expect((await saved(1)).p[0]).toMatchObject({ pd: START, pb: "Bo" });
    expect((await split("bo", "pay", { id: 1, own: true, on: true })).status).toBe(409);
    expect((await split("bo", "pay", { id: 1, own: true, on: false })).status).toBe(200);
    // what an officer noted stays
    await split("ann", "pay", { id: 1, w: "Bo", on: true });
    expect((await split("bo", "pay", { id: 1, own: true, on: false })).status).toBe(403);
  });
  it("changes while nobody was paid, settles a player over all of them, goes after a month", async () => {
    await split("ann", "save", ROADS);
    expect((await split("cy", "save", { ...ROADS, id: 1, t: 20_000_000 })).status).toBe(200);
    expect(await saved(1)).toMatchObject({ t: 20_000_000, by: "Ann" });
    await split("ann", "save", { ...ROADS, n: "Castle" });
    expect(owedByPlayer(await docOf())[0]).toMatchObject({ w: "Stranger", ids: [2, 1], v: 12_080_000 });
    expect((await split("cy", "settle", { w: "Stranger", ids: [2, 1], v: 12_080_000 })).body.did.n).toBe(2);
    expect(owedByPlayer(await docOf()).map((x) => x.w)).toEqual(["Bo", "Cy"]);
    expect((await split("cy", "save", { ...ROADS, id: 1 })).status).toBe(409);
    await split("ann", "pay", { id: 1, on: true });
    time += KEEP_MS + 1;
    await split("ann", "save", { ...ROADS, n: "New" });
    // the one that is not paid stays, however old
    expect((await docOf()).ls.map((s) => s.n)).toEqual(["New", "Castle"]);
    await split("ann", "drop", { id: 2 });
    expect((await docOf()).ls.map((s) => s.n)).toEqual(["New"]);
  });
  it("tells the browser who it is, members too", async () => {
    expect((await api("guild", "bo")).body.info.me).toBe("bo");
    expect((await api("mine", "cy")).body.guild.info.me).toBe("cy");
  });
  it("settles only what the officer saw", async () => {
    await split("ann", "save", ROADS);
    await split("cy", "save", { ...ROADS, n: "Meanwhile" });
    expect((await split("ann", "settle", { w: "Bo", ids: [1], v: 3_240_000 })).body.did.n).toBe(1);
    expect((await saved(2)).p[0].pd).toBeUndefined();
    await split("cy", "save", { ...ROADS, id: 2, t: 20_000_000 });
    expect((await split("ann", "settle", { w: "Bo", ids: [2], v: 3_240_000 })).status).toBe(409);
  });
  it("gives nobody the part of another with the same name", async () => {
    const { code } = (await api("guild", "ann")).body.info;
    await split("ann", "save", ROADS);
    expect((await guildDo("dan", "join", { me: "BO", code })).status).toBe(409);
    expect((await guildDo("dan", "join", { me: "Stranger", code })).status).toBe(200);
    expect((await api("guild", "dan")).body.doc.ls ?? []).toEqual([]);
    expect((await split("dan", "pay", { id: 1, own: true, on: true })).status).toBe(404);
  });
  it("can be changed when only somebody with nothing to get counts as paid", async () => {
    await split("ann", "save", { ...ROADS, p: [{ w: "Bo" }, { w: "Cy", s: 0 }] });
    expect((await split("ann", "save", { ...ROADS, id: 1 })).status).toBe(200);
  });
  it("keeps what somebody who left still gets, without their account", async () => {
    await split("ann", "save", ROADS);
    await guildDo("bo", "leave");
    const { p } = await saved(1);
    expect(p[0]).toEqual({ w: "Bo", s: 100, v: 3_240_000 });
  });
  it("never throws an open one away when the list is full", async () => {
    await split("ann", "save", ROADS);
    const one = await saved(1);
    await put({ ls: Array.from({ length: SPLITS_MAX }, (_, i) => ({ ...structuredClone(one), id: i + 1 })), id: 500 });
    expect((await split("ann", "save", ROADS)).status).toBe(409);
    await split("ann", "pay", { id: 7, on: true });
    expect((await split("ann", "save", ROADS)).status).toBe(200);
    expect((await docOf()).ls.some((s) => s.id === 7)).toBe(false);
  });
  it("stays in the guild's plan as it is, and nothing foreign with it", async () => {
    await split("ann", "save", ROADS);
    const doc = await docOf();
    const clean = cleanGuildDoc({ ...doc, lv: 4, ls: [{ ...doc.ls[0], evil: 1, m: "x" }, null, { n: "no players", p: [] }] });
    expect(clean.ls).toEqual(doc.ls);
    expect(clean.lv).toBe(4);
    expect(clean.id).toBeGreaterThan(doc.ls[0].id);
    expect(cleanGuildDoc({ ...doc, lv: 99 }).lv ?? 6).toBeLessThanOrEqual(6);
  });
});

describe("loot splits on Discord", () => {
  beforeEach(onDiscord);
  it("one message calls who gets something, and changes with it", async () => {
    await split("cy", "save", ROADS);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ do: "send", content: expect.stringContaining("<@22>"), allowed_mentions: { parse: [] } });
    expect((await saved(1)).m).toBe(posts[0].id);
    await split("bo", "pay", { id: 1, own: true, on: true });
    // what each one gets is nobody else's business: no sum changes with a payment
    const sums = (x) => x.embeds[0].description.match(/[\d.]+[km]\b/g);
    expect(sums(posts.at(-1))).toEqual(sums(posts[0]));
    expect(posts.at(-1)).toMatchObject({ do: "edit", content: "" });
    await split("cy", "pay", { id: 1, on: true });
    expect(posts.at(-1).components).toEqual([]);
    await split("cy", "drop", { id: 1 });
    expect(posts.at(-1)).toMatchObject({ do: "cut" });
  });
  it("can be posted again, by officers only", async () => {
    await split("cy", "save", ROADS);
    expect((await split("bo", "post", { id: 1 })).status).toBe(403);
    expect((await split("ann", "post", { id: 1 })).status).toBe(200);
    expect(posts.slice(-2).map((x) => x.do)).toEqual(["send", "cut"]);
  });
  it("a message fits, whatever the names are", () => {
    const p = Array.from({ length: PARTS_MAX }, (_, i) => ({ w: `*_${"x".repeat(20)}${i}`.slice(0, 24), s: 100, v: 1e11 }));
    const { embeds } = splitMessage({ name: "R".repeat(32), region: "eu" }, { id: 1, n: "[evil](https://x.y) @everyone".padEnd(40, "z"), at: START, by: "Ann", t: 1e12, g: 10, gv: 1e11, no: "https://bad.example", p }, []);
    expect(embeds[0].description.length).toBeLessThanOrEqual(4000);
    expect(JSON.stringify(embeds)).not.toMatch(/https:\/\/(x\.y|bad)/);
  });
});

describe("the guild's commands on Discord", () => {
  let calls;
  let me;
  beforeEach(async () => {
    await onDiscord();
    calls = [];
    me = { store: channels, islands: store, regear: deps.regear, now: deps.now, discord: async (method, path, body) => (calls.push({ method, path, body }), null) };
  });
  const press = (id, user, values, channel = "ch1") => handleGuildInteraction({ id: "i", token: "t", application_id: "app", channel_id: channel, data: id.startsWith("/") ? { name: id.slice(1) } : { custom_id: id, values }, member: { user: { id: user } } }, me);
  const said = () => calls.at(-1).body.content;
  const buttons = () => calls.at(-1).body.components.flatMap((r) => r.components);

  it("are known in one place", () => {
    expect([...CHANNEL_NAMES].sort()).toEqual(CHANNEL_COMMANDS.map((c) => c.name).sort());
    for (const name of ["guild", "needs", "loot"]) expect(isGuildInteraction({ name })).toBe(true);
    expect(isGuildInteraction({ name: "toString" })).toBe(false);
    expect(forChannels({ data: { custom_id: "guild:mine" } })).toBe(true);
    expect(forChannels({ data: { custom_id: "other:mine" } })).toBe(false);
  });
  it("/guild says how the guild stands, each what they may see", async () => {
    await split("ann", "save", ROADS);
    await press("/guild", "33");
    expect(said()).toMatch(/^## Reds/);
    expect(said()).toMatch(/\*\*Regears:\*\* 0 to decide/);
    expect(said()).toMatch(/1 open, 9\.10?m for 3 players not paid yet/i);
    expect(said()).toMatch(/\*\*Members:\*\* 3, 3 connected/);
    await press("/guild", "22");
    expect(said()).toMatch(/You get 3\.2m silver/);
    expect(said()).not.toMatch(/not paid yet|to decide/);
    expect(buttons().map((b) => b.label)).toContain("My loot");
  });
  it("/needs: taking something and bringing it", async () => {
    await guildDo("ann", "regear", { do: "order", k: MACE, n: 3 });
    await press("/needs", "22");
    const list = buttons().find((b) => b.custom_id === "guild:take");
    expect(list.options[0].label).toMatch(/^3x Elder's Mace/);
    await press("guild:take", "22", [list.options[0].value]);
    expect(said()).toMatch(/You take care of:\*\* Elder's Mace/);
    await press("/needs", "22");
    expect(said()).toMatch(/taken already/);
    await press("guild:mine", "22");
    const mine = buttons().find((b) => b.custom_id === "guild:bring");
    await press("guild:bring", "22", [mine.options[0].value]);
    expect(said()).toMatch(/Thank you/);
    await press("/needs", "22");
    expect(said()).toMatch(/Nothing is missing/);
  });
  it("/loot: one's part, and that one got it", async () => {
    await split("ann", "save", ROADS);
    await press("/loot", "22");
    expect(said()).toMatch(/\*\*3,240,000 silver\*\* from Roads/);
    // an officer who presses it means their own part, not everybody's
    await press("guild:paid:1", "33");
    expect((await saved(1)).p.map((x) => !!x.pd)).toEqual([false, true, false]);
    await press("guild:part:1", "33");
    expect(said()).toMatch(/paid from \*\*Roads\*\* already/);
    await press("guild:part:1", "11");
    expect(said()).toMatch(/not in this loot split/);
    await press("guild:part:9", "22");
    expect(said()).toMatch(/not on the list any more/);
  });
  it("only in the guild's channel, and only for who is known", async () => {
    await press("/guild", "22", undefined, "other");
    expect(said()).toMatch(/your guild's channel/);
    await press("/guild", "99");
    expect(said()).toMatch(/who you are in the guild/);
  });
});
