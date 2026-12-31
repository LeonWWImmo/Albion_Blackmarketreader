import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanGuildDoc } from "../_lib/islandPlan.js";
import { handleIslands } from "../_lib/islandsApi.js";
import { createMemoryIslandsStore } from "../_lib/islandsMemoryStore.js";
import { itemKey, itemType } from "../_lib/itemNames.js";
import { handleRegearInteraction, isRegearInteraction } from "../_lib/regearButtons.js";
import { cardMessage } from "../_lib/regearCards.js";
import { remindRegears } from "../_lib/regearDo.js";
import { KEEP_MS, REGEARS_MAX, doubtsOf, fillRegears, freshDoc, gotLately, needsOf, readKill, slotOf } from "../_lib/regears.js";
import { memoryReminderStore } from "../_lib/remindersStore.js";

const DAY = 86_400_000;
const G_ID = "AbCdEfGhIjKlMnOpQrStUv";
const START = Date.parse("2026-12-30T12:00:00Z");
const MACE = "Elder's Mace|1";
const SHIELD = "Elder's Shield|0";
const CAPE = "Elder's Cape|0";
const BAG = "Elder's Bag|0";

/** A death as gameinfo.js gives it. */
const death = (id, name = "Bo", gear = { MainHand: "T8_MAIN_MACE@1", OffHand: "T8_OFF_SHIELD", Cape: "T8_CAPE", Bag: "T8_BAG" }) => ({
  id,
  time: "2026-12-30T11:30:00.123456700Z",
  fame: 1000,
  participants: 3,
  killer: { id: "k", name: "Grim", guildName: "Bad Guys", itemPower: 1400, gear: {} },
  victim: { id: `id-${name}`, name, guildName: "Reds", itemPower: 1300, gear: Object.fromEntries(Object.entries(gear).map(([s, type]) => [s, { type, quality: 2, count: 1 }])) }
});

let time;
let store;
let channels;
let deaths;
let down;
let posts;
let pushed;
let deps;
let guildId;
const api = (action, user, body, query = {}) => handleIslands(action, { method: body ? "POST" : "GET", query: { region: "eu", ...query }, body: body && { region: "eu", ...body }, token: user }, deps);
const act = (user, what, data = {}) => api("guild-do", user, { action: "regear", do: what, ...data });
const guildDo = (user, action, data = {}) => api("guild-do", user, { action, ...data });
const docOf = async () => (await store.guildById(guildId, { plan: true })).guild.data;
const regear = async (id) => (await docOf()).rg.find((r) => r.id === id);
/** Puts these things in the guild's chests. */
async function stock(items, more = {}) {
  const { guild } = await store.guildById(guildId, { plan: true });
  await store.saveGuildDoc(guildId, guild.v, { ...freshDoc(), ...guild.data, st: { farm0: { chests: [{ id: "a", n: "Regear box", items, seen: [] }] } }, ...more });
}
const last = () => posts.at(-1);

beforeEach(async () => {
  time = START;
  store = createMemoryIslandsStore();
  channels = memoryReminderStore();
  deaths = [death(500001), death(500002)];
  down = false;
  posts = [];
  pushed = [];
  const board = async (answer) => {
    if (down) throw new Error("502");
    return answer;
  };
  let message = 0;
  deps = {
    store,
    userFromToken: async (id) => ({ id }),
    now: () => new Date(time),
    regear: {
      channels,
      fighterOf: async () => null,
      findPlayer: (_, name) => board(/^(Ann|Bo|Cy)$/.test(name) ? { id: `id-${name}`, name } : null),
      playerDeaths: (_, id) => board(deaths.filter((d) => d.victim.id === id)),
      getBattleReport: (_, id) => board({ battle: { id, players: [{ guildId: "g1", guildName: "Reds" }, { guildId: "g2", guildName: "Bad Guys" }] }, events: deaths, complete: true }),
      getKill: (_, id) => board(deaths.find((d) => d.id === id) ?? null),
      itemKey,
      values: async () => ({ table: new Map([["T8_MAIN_MACE@1", new Map([[1, 900_000]])]]) }),
      messages: {
        send: async (url, payload) => (posts.push({ do: "send", id: String(10 ** 17 + ++message), ...payload }), { status: "ok", id: posts.at(-1).id }),
        edit: async (url, id, payload) => (posts.push({ do: "edit", id, ...payload }), { status: "ok" }),
        cut: async (url, id) => (posts.push({ do: "cut", id }), { status: "ok" })
      },
      push: async (device, text) => (pushed.push({ to: device.endpoint, ...text }), "ok"),
      postOwn: async (url, payload) => (posts.push({ do: "own", url, ...payload }), "ok")
    }
  };
  const { info } = (await guildDo("ann", "create", { me: "Ann", name: "Reds", city: "Martlock" })).body;
  guildId = info.id;
  await guildDo("bo", "join", { me: "Bo", code: info.code });
  await guildDo("cy", "join", { me: "Cy", code: info.code });
  await guildDo("ann", "role", { user: "cy", role: "officer" });
});
/** The guild's channel on Discord, with who is known there. */
async function onDiscord() {
  await channels.addGuildChannel({ guild_id: guildId, owner_discord: "11", channel_id: "ch1", webhook_url: "hook", name: "reds", code: "AAAA2222" });
  for (const [user, id] of [["ann", "11"], ["bo", "22"], ["cy", "33"]]) await channels.saveLink(user, id);
}

describe("asking for a regear", () => {
  it("shows the last deaths with what was lost", async () => {
    const { body } = await api("deaths", "bo");
    expect(body.name).toBe("Bo");
    expect(body.deaths[0]).toEqual({
      d: { e: 500001, t: Date.parse("2026-12-30T11:30:00.123Z"), n: "Bo", by: "Grim", bg: "Bad Guys", ip: 1300, v: 900_000, f: 1000, c: 3, kip: 1400 },
      p: [{ k: MACE, s: "MainHand", q: 2, v: 900_000 }, { k: SHIELD, s: "OffHand", q: 2 }, { k: CAPE, s: "Cape", q: 2 }, { k: BAG, s: "Bag", q: 2 }]
    });
    expect((await api("deaths", "cy")).body).toEqual({ name: "Cy", deaths: [] });
    expect((await api("deaths", "dan")).status).toBe(404);
  });
  it("takes a death from the killboard, not what the browser says it was", async () => {
    const { body } = await act("bo", "ask", { event: 500001, pl: "  Mase\nKnoll ", no: "zvz", d: { v: 1e9 }, items: ["Gold|0"] });
    expect(body.did).toMatchObject({ id: 1 });
    expect(body.doc.rg).toEqual([expect.objectContaining({ id: 1, w: "Bo", u: "bo", st: "asked", pl: "Mase Knoll", no: "zvz", r: "Elder's Mace", d: expect.objectContaining({ e: 500001, v: 900_000 }) })]);
    // the bag is not replaced unless the guild says so
    expect(body.doc.rg[0].p.filter((p) => p.x).map((p) => p.k)).toEqual([BAG]);
    expect((await api("deaths", "bo")).body.deaths.map((x) => x.st)).toEqual(["asked", undefined]);
  });
  it("knows the slots a guild replaces", async () => {
    await stock({}, { sl: ["MainHand"] });
    const { body } = await act("bo", "ask", { event: 500001, pl: "Mists" });
    expect(body.doc.rg[0].p.filter((p) => !p.x).map((p) => p.k)).toEqual([MACE]);
  });
  it("takes a death once, whoever asks and however it ended", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    expect((await act("bo", "ask", { event: 500001, pl: "Mists" })).body.error).toMatch(/asked for this death already/);
    await act("cy", "no", { id: 1, why: "no zvz" });
    expect((await act("bo", "ask", { event: 500001, pl: "Mists" })).body.error).toBe("This death was declined by Cy: no zvz.");
    await stock({}, { rg: [] }); // the list was cleared
    expect((await act("bo", "ask", { event: 500001, pl: "Mists" })).status).toBe(409);
  });
  it("can be taken back while nobody decided, and asked again", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    expect((await act("cy", "withdraw", { id: 1 })).status).toBe(403);
    expect((await act("bo", "withdraw", { id: 1 })).body.doc.rg).toEqual([]);
    expect((await act("bo", "ask", { event: 500001, pl: "Mists" })).status).toBe(200);
    await act("cy", "yes", { id: 2 });
    expect((await act("bo", "withdraw", { id: 2 })).status).toBe(409);
  });
  it("works with a pasted link, and says when it is no good", async () => {
    const link = "https://albiononline.com/killboard/kill/500002?server=live_ams";
    expect((await api("deaths", "bo", null, { kill: link })).body.deaths[0].d.e).toBe(500002);
    expect((await act("bo", "ask", { event: link, pl: "Mists" })).status).toBe(200);
    expect((await act("bo", "ask", { event: link.replace("ams", "us"), pl: "Mists" })).body.error).toMatch(/another server/);
    expect((await act("bo", "ask", { event: "https://evil.example/", pl: "Mists" })).status).toBe(400);
    expect((await act("bo", "ask", { event: 999999, pl: "Mists" })).status).toBe(404);
    expect(readKill("123456789", "eu")).toEqual({ e: 123456789, other: false });
  });
  it("goes on by hand while the killboard is down", async () => {
    down = true;
    expect((await api("deaths", "bo")).status).toBe(502);
    expect((await act("bo", "ask", { event: 500001, pl: "Mists" })).status).toBe(502);
    expect((await act("bo", "ask", { pl: "Mists" })).status).toBe(400);
    expect((await act("bo", "ask", { items: [MACE], no: "19:30" })).status).toBe(400); // where is missing
    const { body } = await act("bo", "ask", { pl: "Mists", no: "19:30", items: [MACE, "<b>", 5] });
    expect(body.doc.rg[0]).toMatchObject({ p: [{ k: MACE }], no: "19:30" });
    expect(body.doc.rg[0].d).toBeUndefined();
  });
  it("stops somebody who asks for everything at once", async () => {
    for (let i = 0; i < 10; i++) expect((await act("bo", "ask", { pl: "Mists", no: "x" })).status).toBe(200);
    expect((await act("bo", "ask", { pl: "Mists", no: "x" })).status).toBe(409);
    expect((await act("cy", "ask", { pl: "Mists", no: "x" })).status).toBe(200);
  });
});

describe("putting a regear together", () => {
  const ask = (event = 500001) => act("bo", "ask", { event, pl: "Mists" });
  it("is decided by leaders and officers, once", async () => {
    await ask();
    expect((await act("bo", "yes", { id: 1 })).status).toBe(403);
    expect((await act("bo", "no", { id: 1 })).status).toBe(403);
    expect((await act("cy", "yes", { id: 1 })).body.doc.rg[0]).toMatchObject({ st: "ok", ab: "Cy", ot: START });
    expect((await act("ann", "yes", { id: 1 })).body.error).toBe("Cy approved this already.");
    expect((await act("ann", "yes", { id: 9 })).status).toBe(404);
  });
  it("keeps what lies in the chests, and lists the rest", async () => {
    await stock({ [MACE]: 1, [CAPE]: 5 });
    await ask();
    const { body } = await act("ann", "yes", { id: 1 });
    expect(body.doc.rg[0].p).toEqual([expect.objectContaining({ k: MACE, h: "farm0", j: 0 }), { k: SHIELD, s: "OffHand", q: 2 }, expect.objectContaining({ k: CAPE, h: "farm0" }), { k: BAG, s: "Bag", q: 2, x: true }]);
    expect(needsOf(body.doc)).toEqual([{ k: SHIELD, c: "", cu: "", buy: true, f: "", n: 1, who: ["Bo"], own: 0, q: { 2: 1 }, no: [], up: false }]);
    // the only mace is taken: the next one has to be made
    await ask(500002);
    expect(needsOf((await act("ann", "yes", { id: 2 })).body.doc)).toEqual([expect.objectContaining({ k: SHIELD, n: 2, who: ["Bo"] }), expect.objectContaining({ k: MACE, n: 1 })]);
    // declined after all: its mace goes to the other one
    const doc = (await act("ann", "no", { id: 1 })).body.doc;
    expect(doc.rg[1].p[0]).toMatchObject({ k: MACE, h: "farm0" });
  });
  it("gives other pieces, or a set of the guild", async () => {
    await ask();
    await ask(500002);
    const own = await act("ann", "yes", { id: 1, off: [1, 2] });
    expect(own.body.doc.rg[0].p.map((p) => !!p.x)).toEqual([false, true, true, false]);
    expect((await act("ann", "yes", { id: 2, off: [0, 1, 2, 3] })).status).toBe(400);
    expect((await act("ann", "yes", { id: 2, set: "Nope" })).status).toBe(404);
    expect((await act("ann", "yes", { id: 2, set: "Healer" })).body.doc.rg[1]).toMatchObject({ r: "Healer", gs: true, p: [{ k: "Elder's Great Holy Staff|0" }, {}, {}, {}, { k: "Major Energy Potion|0", n: 10 }, { n: 5 }] });
  });
  it("needs pieces when it was told without any", async () => {
    await act("bo", "ask", { pl: "Mists", no: "all gone" });
    expect((await act("ann", "yes", { id: 1 })).body.error).toBe("Pick what the player gets.");
    expect((await act("ann", "yes", { id: 1, set: "Tank" })).status).toBe(200);
  });
  it("is crafted by whoever says so, and only once", async () => {
    await ask();
    await ask(500002);
    await act("ann", "yes", { id: 1 });
    await act("ann", "yes", { id: 2 });
    const { body } = await act("bo", "craft", { k: MACE, on: true });
    expect(needsOf(body.doc).find((x) => x.k === MACE)).toMatchObject({ c: "Bo", cu: "bo", n: 2 });
    expect((await act("cy", "craft", { k: MACE, on: true })).status).toBe(409);
    expect((await act("bo", "craft", { k: "Gold|0", on: true })).status).toBe(409);
    expect((await act("bo", "craft", { k: "<x>", on: true })).status).toBe(400);
    expect((await act("bo", "bring", { k: SHIELD })).status).toBe(403); // bought: officers say so
    expect((await act("bo", "bring", { k: MACE, cu: "bo" })).body.doc.rg.map((r) => r.p[0].y)).toEqual(["Bo", "Bo"]);
    // given back
    await act("bo", "craft", { k: SHIELD, on: true });
    expect(needsOf((await act("bo", "craft", { k: SHIELD, on: false })).body.doc).find((x) => x.k === SHIELD).c).toBe("");
    // for one of the two only
    const one = (await act("bo", "craft", { k: CAPE, id: 2, on: true })).body.doc;
    expect(needsOf(one).filter((x) => x.k === CAPE).map((x) => [x.c, x.n])).toEqual([["", 1], ["Bo", 1]]);
  });
  it("also lists what the guild needs besides", async () => {
    expect((await act("bo", "order", { k: BAG, n: 5 })).status).toBe(403);
    await act("ann", "order", { k: BAG, n: 5 });
    await act("ann", "order", { k: BAG, n: 7.9 });
    expect(needsOf(await docOf())).toEqual([{ k: BAG, c: "", cu: "", buy: true, f: "", n: 7, who: [], own: 7, q: {}, no: [], up: false }]);
    await act("bo", "craft", { k: BAG, on: true });
    await act("ann", "order", { k: BAG, n: 2 }); // more of it, next to the ones Bo makes
    expect(needsOf(await docOf()).map((x) => [x.c, x.n])).toEqual([["", 2], ["Bo", 7]]);
    await act("bo", "bring", { k: BAG, cu: "bo" });
    await act("ann", "order", { k: BAG, n: 0 });
    expect(needsOf(await docOf())).toEqual([]);
  });
  it("finds a chest for it by itself, also on an island without one", async () => {
    await ask();
    expect((await act("ann", "ready", { id: 1 })).status).toBe(409);
    await act("ann", "yes", { id: 1 });
    expect((await act("bo", "ready", { id: 1 })).status).toBe(403);
    const { doc } = (await act("ann", "ready", { id: 1 })).body;
    expect(doc.rg[0]).toMatchObject({ st: "open", h: "farm0", j: 0, rt: START });
    expect(doc.st.farm0.chests).toEqual([{ n: "Regears", items: {}, seen: [] }]);
    expect(doc.rc).toEqual({ h: "farm0", j: 0 });
    expect((await act("ann", "ready", { id: 1 })).body.error).toMatch(/already/);
  });
  it("is picked up by its player or for them, and that can be undone", async () => {
    await ask();
    expect((await act("bo", "take", { id: 1, on: true })).body.error).toMatch(/not in a chest yet/);
    await act("ann", "yes", { id: 1 });
    await act("ann", "ready", { id: 1 });
    await guildDo("dan", "join", { me: "Dan", code: (await guildDo("ann", "code")).body.info.code });
    expect((await act("dan", "take", { id: 1, on: true })).status).toBe(403);
    expect((await act("bo", "take", { id: 1, on: true })).body.doc.rg[0]).toMatchObject({ st: "taken", tk: START });
    expect((await act("ann", "take", { id: 1, on: true })).status).toBe(409);
    expect((await act("ann", "take", { id: 1, on: false })).body.doc.rg[0]).toMatchObject({ st: "open" });
  });
  it("survives everything a save of an officer cleans", async () => {
    await stock({ [MACE]: 1 });
    await ask();
    await act("ann", "yes", { id: 1 });
    await act("bo", "craft", { k: SHIELD, on: true });
    await act("ann", "order", { k: BAG, n: 3 });
    const doc = await docOf();
    expect(cleanGuildDoc(doc)).toEqual({ ...doc, farm: expect.anything() });
    const evil = { ...doc.rg[0], u: "<x>", m: "abc", d: { e: "x" }, st: "hacked", p: [{ k: MACE, s: "constructor", c: "" }] };
    expect(cleanGuildDoc({ ...doc, rg: [evil], ev: ["x", -1, 7], sl: ["Bag", "Bag", "toString"] })).toMatchObject({ rg: [{ st: "open", p: [{ k: MACE }] }], ev: [7], sl: ["Bag"] });
  });
  it("forgets the requests of somebody who left, and what they crafted", async () => {
    await ask();
    await ask(500002);
    await act("ann", "yes", { id: 2 });
    await act("bo", "craft", { k: MACE, on: true });
    await guildDo("bo", "leave");
    const doc = await docOf();
    expect(doc.rg.map((r) => r.id)).toEqual([2]);
    expect(needsOf(doc).every((x) => !x.c)).toBe(true);
  });
  it("two changes at the same time both count", async () => {
    await Promise.all([act("bo", "ask", { event: 500001, pl: "A" }), act("bo", "ask", { event: 500002, pl: "B" }), act("ann", "order", { k: BAG, n: 1 })]);
    const doc = await docOf();
    expect(doc.rg.map((r) => r.pl).sort()).toEqual(["A", "B"]);
    expect(new Set([...doc.rg, ...doc.od].map((x) => x.id)).size).toBe(3);
  });
});

describe("potions and food", () => {
  const HEAL = "Major Healing Potion|1";
  const STEW = "Beef Stew|0";
  const drunk = { MainHand: "T8_MAIN_MACE@1", Potion: "T6_POTION_HEAL@1", Food: "T8_MEAL_STEW" };
  const ask = () => act("bo", "ask", { event: 500001, pl: "Mists" });
  it("belong to a regear, in the amount the guild gives", async () => {
    deaths = [death(500001, "Bo", drunk)];
    await ask();
    expect((await regear(1)).p).toEqual([expect.objectContaining({ k: MACE }), { k: HEAL, s: "Potion", q: 2, n: 10 }, { k: STEW, s: "Food", q: 2, n: 5 }]);
    await stock({ [HEAL]: 9, [STEW]: 5 });
    const { doc } = (await act("ann", "yes", { id: 1 })).body;
    // nine are not ten: the whole lot is missing
    expect(needsOf(doc).map((x) => [x.k, x.n])).toEqual([[HEAL, 10], [MACE, 1]]);
    await stock({ [HEAL]: 10, [STEW]: 5 });
    await act("ann", "order", { k: BAG, n: 1 });
    expect(needsOf({ ...(await docOf()), od: [] }).map((x) => x.k)).toEqual([HEAL, MACE]); // nothing filled them yet
    const later = await docOf();
    fillRegears(later);
    expect(needsOf(later).map((x) => x.k)).toEqual([BAG, MACE]);
  });
  it("are given when they were used up before the death", async () => {
    await stock({}, { ru: { pk: HEAL, fk: STEW, po: 5, fo: 1 } });
    await ask();
    expect((await regear(1)).p.slice(-2)).toEqual([{ k: HEAL, s: "Potion", n: 5 }, { k: STEW, s: "Food" }]);
    await stock({}, { sl: ["MainHand"], ru: { pk: HEAL } });
    await act("bo", "ask", { event: 500002, pl: "Mists" });
    expect((await regear(2)).p.some((p) => p.k === HEAL)).toBe(false);
  });
  it("can be changed and added by the officer", async () => {
    await ask();
    await act("ann", "yes", { id: 1, qty: { 2: 3, 9: 5 }, add: [{ k: HEAL, n: 7 }, { k: "<b>", n: 1 }] });
    expect((await regear(1)).p.map((p) => [p.k, p.n])).toEqual([[MACE, undefined], [SHIELD, undefined], [CAPE, 3], [BAG, undefined], [HEAL, 7]]);
    expect((await regear(1)).p.at(-1).s).toBe("Potion");
  });
  it("are told by hand, too", async () => {
    await act("bo", "ask", { pl: "Mists", items: [MACE, HEAL, BAG] });
    expect((await regear(1)).p).toEqual([{ k: MACE, s: "MainHand" }, { k: HEAL, s: "Potion", n: 10 }, { k: BAG, s: "Bag", x: true }]);
  });
  it("knows the slot of an item", () => {
    expect(["T8_2H_BOW@1", "T4_OFF_SHIELD", "T8_CAPEITEM_FW_MARTLOCK", "T6_POTION_HEAL", "T8_MEAL_STEW_AVALON@2", "T5_MOUNT_HORSE", "T4_BAG", "T4_METALBAR", null].map(slotOf)).toEqual(["MainHand", "OffHand", "Cape", "Potion", "Food", "Mount", "Bag", "", ""]);
  });
});

describe("a word, a set, a list for the crafters", () => {
  const ask = (event = 500001) => act("bo", "ask", { event, pl: "Mists" });
  it("says something when it is approved, and forgets it when it is declined after all", async () => {
    await ask();
    expect((await act("ann", "yes", { id: 1, say: " Next time\nbring food " })).body.doc.rg[0].say).toBe("Next time bring food");
    const { doc } = (await act("ann", "no", { id: 1, why: "wrong gear" })).body;
    expect([doc.rg[0].say, doc.rg[0].why]).toEqual([undefined, "wrong gear"]);
    await act("ann", "many", { ids: [1], what: "yes", why: "All fine" });
    expect((await regear(1)).say).toBe("All fine");
  });
  it("gives a set for an approved one, with its amounts, and keeps its place in the queue", async () => {
    await stock({}, { sets: [{ n: "Brawl", items: [MACE, "Beef Stew|0"], c: { "Beef Stew|0": 3 } }] });
    await ask();
    await act("ann", "yes", { id: 1 });
    time += DAY;
    expect((await act("cy", "yes", { id: 1, set: "Brawl" })).status).toBe(409);
    expect((await act("cy", "yes", { id: 1, set: "Brawl", again: true })).status).toBe(200);
    expect(await regear(1)).toMatchObject({ r: "Brawl", gs: true, ot: START, st: "ok", p: [{ k: MACE }, { k: "Beef Stew|0", n: 3 }] });
    await act("cy", "ready", { id: 1 });
    expect((await act("cy", "yes", { id: 1, again: true })).status).toBe(409);
    // the player says that they have it; an officer who does it for them is named
    await act("cy", "take", { id: 1, on: true });
    expect((await regear(1)).tb).toBe("Cy");
    await act("cy", "take", { id: 1, on: false });
    await act("bo", "take", { id: 1, on: true });
    expect((await regear(1)).tb).toBeUndefined();
  });
  it("splits a big order between crafters", async () => {
    await act("ann", "order", { k: BAG, n: 10, f: "bm" });
    await act("bo", "craft", { k: BAG, f: "bm", n: 4, on: true });
    await act("cy", "craft", { k: BAG, f: "bm", n: 5, on: true });
    expect(needsOf(await docOf()).map((x) => [x.c, x.n, x.f, x.buy])).toEqual([["", 1, "bm", false], ["Cy", 5, "bm", false], ["Bo", 4, "bm", false]]);
    await act("bo", "bring", { k: BAG, cu: "bo", f: "bm", n: 3 });
    await act("bo", "craft", { k: BAG, f: "bm", on: false });
    const doc = await docOf();
    expect(needsOf(doc).map((x) => [x.c, x.n])).toEqual([["", 2], ["Cy", 5]]);
    expect(doc.dn).toEqual([{ k: BAG, n: 3, w: "Bo", u: "bo", f: "bm", at: START }]);
    // the rest and what was given back are one order again
    await act("ann", "order", { k: BAG, n: 6, f: "bm", no: "for Friday", up: true });
    expect((await docOf()).od.filter((o) => !o.c)).toEqual([expect.objectContaining({ n: 6, no: "for Friday", up: true })]);
  });
  it("keeps what is bought and what is crafted apart", async () => {
    await act("ann", "order", { k: BAG, n: 2 });
    expect((await act("bo", "side", { k: BAG, on: true })).status).toBe(403);
    await act("ann", "side", { k: BAG, on: true });
    expect(needsOf(await docOf())[0]).toMatchObject({ buy: false });
    await act("bo", "craft", { k: BAG, on: true, buy: true });
    expect(needsOf(await docOf())[0]).toMatchObject({ buy: true, c: "Bo" });
    await act("ann", "order", { k: MACE, n: 1, craft: true });
    expect(needsOf(await docOf()).find((x) => x.k === MACE).buy).toBe(false);
    const doc = await docOf();
    expect(cleanGuildDoc(doc)).toEqual({ ...doc, farm: expect.anything() });
  });
});

describe("what a member sees of the others", () => {
  it("is what lies in the chests and what is missing, not who asked for what and why", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists", no: "secret" });
    await act("bo", "ask", { event: 500002, pl: "Mists" });
    await act("ann", "yes", { id: 1, say: "well done" });
    await guildDo("ann", "role", { user: "cy", role: "member" });
    const { doc } = (await api("guild", "cy")).body;
    expect(doc.rg).toEqual([{ id: 1, w: "Bo", u: "bo", r: "Elder's Mace", p: expect.any(Array), at: START, ot: START, st: "ok" }]);
    expect(needsOf(doc)).toHaveLength(3);
    expect((await api("guild", "bo")).body.doc.rg.map((r) => [r.id, r.no, r.say])).toEqual([[1, "secret", "well done"], [2, undefined, undefined]]);
    expect((await api("guild", "ann")).body.doc.rg).toHaveLength(2);
  });
});

describe("what the chests hold for regears", () => {
  const r = (id, st, p, more) => ({ id, w: "Bo", r: "x", at: id, st, p, ...more });
  const docWith = (items, rg) => ({ ...freshDoc(), st: { bank: { chests: [{ n: "A", items, seen: [] }] } }, rg });
  it("goes to the one approved first, and never twice", () => {
    const doc = docWith({ [MACE]: 1 }, [r(1, "ok", [{ k: MACE }], { ot: 9 }), r(2, "ok", [{ k: MACE }], { ot: 5 }), r(3, "asked", [{ k: MACE }])]);
    fillRegears(doc);
    fillRegears(doc);
    expect(doc.rg.map((x) => x.p[0].h)).toEqual([undefined, "bank", undefined]);
  });
  it("is missing again when somebody took it out", () => {
    const doc = docWith({ [MACE]: 0 }, [r(1, "ok", [{ k: MACE, h: "bank", j: 0 }]), r(2, "open", [{ k: MACE, h: "bank", j: 0 }], { h: "bank", j: 0 }), r(3, "ok", [{ k: BAG, h: "farm3", j: 2 }])]);
    fillRegears(doc);
    expect(doc.rg.map((x) => !!x.p[0].h)).toEqual([false, true, false]);
  });
  it("comes to the one waiting when it is brought, crafter or not", () => {
    const doc = docWith({ [MACE]: 1 }, [r(1, "ok", [{ k: MACE, c: "Cy", cu: "cy" }])]);
    fillRegears(doc);
    expect(doc.rg[0].p[0]).toEqual({ k: MACE, h: "bank", j: 0 });
  });
});

describe("a guild with many of them", () => {
  const G = { g: { id: "g1", n: "Reds", s: "reds" } };
  const inGuild = (id, name, more = {}) => {
    const e = death(id, name);
    return { ...e, battleId: 77, victim: { ...e.victim, guildId: "g1", ...more } };
  };
  it("decides about many at once, and leaves out what does not fit any more", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("bo", "ask", { event: 500002, pl: "Mists" });
    expect((await act("bo", "many", { ids: [1, 2], what: "yes" })).status).toBe(403);
    expect((await act("ann", "many", { ids: [1, 2], what: "constructor" })).status).toBe(400);
    expect((await act("ann", "many", { ids: [], what: "yes" })).status).toBe(400);
    expect((await act("ann", "many", { ids: [1, 2, 2, 99], what: "yes" })).body.did.n).toBe(2);
    expect((await act("ann", "many", { ids: [1], what: "yes" })).status).toBe(409);
    await stock({ [MACE]: 2 });
    const { doc } = (await act("ann", "many", { ids: [1, 2], what: "ready" })).body;
    expect(doc.rg.map((r) => r.st)).toEqual(["open", "open"]);
  });
  it("gives regears for a whole fight, also to who did not ask and is not on the island", async () => {
    deaths = [inGuild(500001, "Bo"), inGuild(500002, "Zed"), inGuild(500003, "Foe", { guildId: "g2" })];
    const look = () => api("fight", "ann", null, { battle: "77" });
    expect((await look()).status).toBe(409); // no guild connected
    await stock({}, G);
    expect((await api("fight", "bo", null, { battle: "77" })).status).toBe(403);
    await act("bo", "ask", { event: 500001, pl: "Castle" });
    const { body } = await look();
    expect([body.enemy, body.complete, body.deaths.map((x) => [x.d.n, x.st])]).toEqual(["Bad Guys", true, [["Bo", "asked"], ["Zed", undefined]]]);
    expect((await act("bo", "fight", { battle: 77, events: [500002] })).status).toBe(403);
    const did = await act("ann", "fight", { battle: 77, events: [500001, 500002, 500003] });
    expect(did.body.did.n).toBe(2);
    expect(did.body.doc.rg.map((r) => [r.w, r.u, r.st, r.pl])).toEqual([["Bo", "bo", "ok", "Castle"], ["Zed", undefined, "ok", "Fight against Bad Guys"]]);
    expect((await act("ann", "fight", { battle: 77, events: [500001, 500002] })).status).toBe(409);
  });
  it("shows both sides of a kill", async () => {
    deaths = [{ ...death(500001), helpers: [{ name: "Grim", guildName: "Bad Guys", itemPower: 1400, damage: 900, heal: 0 }] }];
    deaths[0].killer.gear = { MainHand: { type: "T8_MAIN_MACE@1", quality: 4, count: 1 } };
    deaths[0].victim.inventory = [{ type: "T8_BAG", quality: 0, count: 2 }];
    const { body } = await api("kill", null, null, { e: "500001" });
    expect(body).toMatchObject({ v: { n: "Bo", ip: 1300 }, k: { n: "Grim", ip: 1400, p: [{ k: MACE, s: "MainHand", q: 4 }] }, bag: [{ k: BAG, q: 1, n: 2 }], by: [{ n: "Grim", d: 900 }] });
    expect((await api("kill", null, null, { e: "500009" })).status).toBe(404);
    expect((await api("kill", null, null, { e: "x" })).status).toBe(400);
  });
  it("marks what an officer should look at", () => {
    const p = [{ k: MACE }];
    const doc = { ...freshDoc(), ru: { ip: 1300, wk: 1 }, rg: [{ id: 1, w: "Bo", st: "taken", at: START - DAY, ot: START - DAY, p: [{ k: MACE, v: 5 }] }] };
    const of = (r) => doubtsOf(doc, { id: 9, st: "asked", p, ...r }, START);
    expect(of({ w: "Cy", d: { n: "Cy", ip: 1300 } })).toEqual([]);
    expect(of({ w: "bo", d: { n: "Ann", ip: 1200 } })).toEqual(["Death of Ann", "Under 1300 IP", "1 in 7 days already"]);
    expect(of({ w: "Cy", p: [] })).toEqual(["Told by hand", "No gear picked"]);
    expect(gotLately(doc, { id: 9, w: "Bo" }, START)).toEqual({ n: 1, v: 5 });
    expect(gotLately(doc, { id: 9, w: "Bo" }, START + KEEP_MS).n).toBe(0);
  });
  it("makes room by itself: finished ones go, open ones stay", async () => {
    const one = (id, st, at) => ({ id, w: "Cy", r: "Tank", st, at, p: [{ k: MACE }] });
    await stock({}, { id: 2000, rg: [one(1, "taken", START - KEEP_MS - DAY), one(2, "asked", START - KEEP_MS - DAY), ...Array.from({ length: REGEARS_MAX - 1 }, (_, i) => one(i + 3, "taken", START - DAY + i))] });
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    const doc = await docOf();
    expect([doc.rg.length, doc.rg[0].id, doc.rg[1].id, doc.rg.at(-1).w]).toEqual([REGEARS_MAX, 2, 4, "Bo"]);
  });
  it("keeps the rules and the guild an officer picked, and nothing else in them", () => {
    const doc = cleanGuildDoc({ ...freshDoc(), ru: { ip: 1300, wk: -1, x: 1 }, g: { id: G_ID, n: "Reds", s: "reds", x: 1 } });
    expect(cleanGuildDoc({ ...freshDoc(), g: { id: "<b>", n: "Reds", s: "reds" } }).g).toBeUndefined();
    expect([doc.ru, doc.g]).toEqual([{ ip: 1300 }, { id: G_ID, n: "Reds", s: "reds" }]);
  });
});

describe("on Discord", () => {
  beforeEach(onDiscord);
  const ids = (message) => message.components.flatMap((r) => r.components).flatMap((c) => c.custom_id ?? []);

  it("one message goes with the regear from the question to the pick-up", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    expect(last()).toMatchObject({ do: "send", content: "<@11> <@33> **Bo asks for a regear**", allowed_mentions: { parse: [], users: ["11", "33"] } });
    expect(last().embeds[0].description).toMatch(/Grim \(Bad Guys\), 3 players[\s\S]*1300 against 1400[\s\S]*900k silver[\s\S]*Elder's Mace \.1 \(Good\), Elder's Shield \(Good\), Elder's Cape \(Good\)$/);
    expect(ids(last())).toEqual(["regear:yes:1", "regear:say:1", "regear:no:1"]);
    const first = last().id;
    expect((await regear(1)).m).toBe(first);
    await act("cy", "yes", { id: 1 });
    expect(last()).toMatchObject({ do: "edit", id: first, content: "" });
    expect(ids(last())).toEqual(["regear:in:1", "regear:craft:1"]);
    const { did } = (await act("cy", "ready", { id: 1 })).body;
    expect(did).toMatchObject({ ping: true, post: true });
    // a new one, because a changed one does not ring; the old one goes
    expect(posts.at(-2)).toMatchObject({ do: "send", content: "<@22> **Bo, your regear is ready**", allowed_mentions: { users: ["22"] } });
    expect(last()).toEqual({ do: "cut", id: first });
    expect(posts.at(-2).components[0].components.at(-1).url).toMatch(/\/islands\?regear=1&server=eu$/);
    await act("bo", "take", { id: 1, on: true });
    expect(last()).toMatchObject({ do: "edit", components: [], embeds: [{ title: "Bo has their regear" }] });
  });
  it("calls the officers once for many deaths of one fight", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("bo", "ask", { event: 500002, pl: "Mists" });
    expect(posts.filter((p) => p.do === "send").map((p) => p.allowed_mentions.users)).toEqual([["11", "33"], []]);
  });
  it("says why it was declined, to the player", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("cy", "no", { id: 1, why: "**not** @everyone https://x.y" });
    expect(posts.at(-2)).toMatchObject({ do: "send", content: "<@22> **Bo's regear was declined**" });
    expect(posts.at(-2).embeds[0].description).toBe("**Why:** not everyone x.y\n-# Declined by Cy");
  });
  it("tells who approved it once everything is there", async () => {
    await stock({ [MACE]: 9, [CAPE]: 9 });
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("cy", "yes", { id: 1 });
    await act("bo", "craft", { k: SHIELD, on: true });
    expect(last().embeds[0].description).toMatch(/\*\*Bo crafts:\*\* Elder's Shield/);
    await act("bo", "bring", { k: SHIELD, cu: "bo" });
    expect(posts.at(-2)).toMatchObject({ content: "<@33> **Everything for Bo's regear is there**" });
  });
  it("warns when it is somebody else's death", async () => {
    deaths.push(death(500003, "Zed"));
    await act("bo", "ask", { event: 500003, pl: "Mists" });
    expect(last().embeds[0].description).toMatch(/this is a death of Zed, not of Bo/);
  });
  it("reaches the browser, and the player's own channel when the guild has none", async () => {
    await channels.saveDevice({ user_id: "bo", endpoint: "phone" });
    await channels.removeGuildChannel("ch1");
    await channels.addChannel({ user_id: "bo", discord_id: "22", channel_id: "own", webhook_url: "own-hook" });
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("cy", "yes", { id: 1 });
    expect((await act("cy", "ready", { id: 1 })).body.did).toMatchObject({ ping: false, own: true, push: 1 });
    expect(last()).toMatchObject({ do: "own", url: "own-hook", content: "<@22> **Bo, your regear is ready**" });
    expect(pushed.at(-1)).toMatchObject({ to: "phone", title: "Your regear is ready", url: "/islands?regear=1&server=eu" });
  });
  it("a change stays when Discord does not answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    deps.regear.messages.send = async () => {
      throw new Error("down");
    };
    expect((await act("bo", "ask", { event: 500001, pl: "Mists" })).status).toBe(200);
    vi.restoreAllMocks();
  });
  it("follows what an officer saves: a pasted log, a regear taken off the list", async () => {
    const saved = async (change) => {
      const { body } = await api("guild", "cy");
      change(body.doc);
      expect((await api("guild-save", "cy", { v: body.v, data: body.doc })).status).toBe(200);
    };
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("ann", "yes", { id: 1 });
    const before = posts.length;
    await saved((doc) => (doc.craft = { T4_BAG: 1 }));
    expect(posts.length).toBe(before); // nothing about a regear
    const log = (items) => (doc) => (doc.st.farm0 = { chests: [{ id: "a", n: "A", items, seen: [] }] });
    await saved(log({ [MACE]: 1 }));
    expect(last()).toMatchObject({ do: "edit" });
    await saved(log({ [MACE]: 1, [SHIELD]: 1, [CAPE]: 1 }));
    expect(posts.at(-2)).toMatchObject({ do: "send", content: "<@11> **Everything for Bo's regear is there**" });
    const { m } = await regear(1);
    await saved((doc) => (doc.rg = []));
    expect(last()).toEqual({ do: "cut", id: m });
  });
  it("calls one again, or everybody who waits", async () => {
    for (const e of [500001, 500002]) await act("bo", "ask", { event: e, pl: "Mists" });
    for (const id of [1, 2]) for (const what of ["yes", "ready"]) await act("cy", what, { id });
    expect((await act("bo", "ping", {})).status).toBe(403);
    await act("cy", "ping", {});
    expect(last()).toMatchObject({ content: "<@22>", embeds: [{ title: "2 regears are ready" }] });
    expect((await act("cy", "ping", { id: 1 })).body.did).toMatchObject({ ping: true });
    await act("cy", "take", { id: 1, on: true });
    expect((await act("cy", "ping", { id: 1 })).status).toBe(404);
  });
  it("posts what is missing", async () => {
    expect((await act("cy", "list")).status).toBe(404);
    await act("cy", "order", { k: BAG, n: 3 });
    await act("cy", "list");
    expect(last().embeds[0].description).toBe("**To buy**\n- 3x **Elder's Bag**");
    await act("cy", "order", { k: MACE, n: 2, f: "bm", up: true, no: "before reset" });
    await act("bo", "craft", { k: MACE, f: "bm", on: true });
    await act("cy", "list");
    expect(last().embeds[0].description).toBe("**To buy**\n- 3x **Elder's Bag**\n\n**To craft for the Black Market**\n- **Urgent** 2x **Elder's Mace .1** (before reset), Bo crafts it");
  });
  it("reminds once of a regear nobody picked up", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("cy", "yes", { id: 1 });
    await act("cy", "ready", { id: 1 });
    expect(await remindRegears(deps)).toBe(0);
    time += 2 * DAY + 1;
    expect(await remindRegears(deps)).toBe(1);
    expect(posts.at(-2)).toMatchObject({ content: "<@22> **Bo, your regear is ready**" });
    expect(await remindRegears(deps)).toBe(0);
  });
  it("keeps every message inside Discord's limits", () => {
    const long = "x".repeat(24);
    const p = Array.from({ length: 14 }, (_, i) => ({ k: `${"Elder's Very Long Name ".repeat(3)}${i}|4`, c: long }));
    for (const st of ["asked", "ok", "open", "wrong", "taken", "no"]) {
      const message = cardMessage({ name: long, region: "eu", data: freshDoc() }, [], { id: 1e9, w: long, r: "x", p, st, at: 1, pl: "y".repeat(40), no: "z".repeat(200), why: "z".repeat(200), by: long, ab: long, d: { e: 1e12, t: 1, n: "q", by: long, bg: long, ip: 1, v: 1e9, c: 9 } }, ["1"]);
      expect(message.embeds[0].title.length).toBeLessThan(256);
      expect(message.embeds[0].description.length).toBeLessThanOrEqual(4000);
      for (const r of message.components) expect(r.components.length).toBeLessThanOrEqual(5);
    }
  });
});

describe("the buttons on Discord", () => {
  let calls;
  let me;
  beforeEach(async () => {
    await onDiscord();
    calls = [];
    me = { store: channels, islands: store, regear: deps.regear, now: deps.now, discord: async (method, path, body) => (calls.push({ method, path, body }), null) };
  });
  const press = (custom_id, user, more = {}, channel = "ch1") => handleRegearInteraction({ id: "i", token: "t", application_id: "app", channel_id: channel, data: { ...(custom_id === "/regear" ? { name: "regear" } : { custom_id }), ...more }, member: { user: { id: user } }, message: { id: "9" } }, me);
  const said = () => calls.at(-1).body.content;
  const filled = (values) => ({ components: Object.entries(values).map(([custom_id, value]) => ({ components: [{ custom_id, value }] })) });

  it("/regear leads from the deaths to the request", async () => {
    expect(isRegearInteraction({ name: "regear" })).toBe(true);
    expect(await press("/regear", "22")).toBeNull();
    expect(calls[0].body).toMatchObject({ type: 5 });
    const { options } = calls.at(-1).body.components[0].components[0];
    expect(options.map((o) => o.value)).toEqual(["500001", "500002", "hand"]);
    expect(options[0]).toEqual({ value: "500001", label: "12-30 11:30 UTC: Elder's Mace .1", description: "900k silver, killed by Grim (Bad Guys)" });
    const form = await press("regear:pick", "22", { values: ["500001"] });
    expect(form).toMatchObject({ type: 9, data: { custom_id: "regear:where:500001" } });
    await press("regear:where:500001", "22", filled({ pl: "Mists", no: "" }));
    expect(said()).toMatch(/^\*\*Sent\./);
    expect(await regear(1)).toMatchObject({ u: "bo", pl: "Mists", d: { e: 500001 } });
    await press("/regear", "22");
    expect(said()).toMatch(/1 more was asked for already/);
  });
  it("another death by link or by hand", async () => {
    expect((await press("regear:pick", "22", { values: ["hand"] })).data.components).toHaveLength(3);
    await press("regear:where:hand", "22", filled({ event: "", pl: "Mists", no: "lost all" }));
    expect(await regear(1)).toMatchObject({ no: "lost all", p: [] });
    // nothing to approve yet: the gear is picked on the site
    expect(last().components[0].components[0]).toMatchObject({ style: 5, label: "Pick the gear" });
    await press("regear:where:hand", "22", filled({ event: "https://nope", pl: "Mists", no: "" }));
    expect(said()).toMatch(/not a link to a kill/);
  });
  it("asks who somebody is first, and only works in the guild's channel", async () => {
    await press("/regear", "99");
    expect(said()).toMatch(/who you are in the guild/);
    expect(await press("regear:me", "99")).toMatchObject({ type: 9, data: { custom_id: "channel:code" } });
    await press("/regear", "22", {}, "other");
    expect(said()).toMatch(/your guild's channel/);
    await channels.saveLink("dan", "44");
    await press("/regear", "44");
    expect(said()).toMatch(/not on the guild island of Reds/);
  });
  it("lets officers decide, members not", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await press("regear:yes:1", "22");
    expect(said()).toBe("Only leaders and officers can do this.");
    expect((await regear(1)).st).toBe("asked");
    await press("regear:yes:1", "33");
    expect(calls.at(-1).body).toEqual({ type: 6 }); // nothing more to say, the message shows it
    expect((await regear(1)).st).toBe("ok");
    await press("regear:yes:1", "11");
    expect(said()).toBe("Cy approved this already.");
    expect(last()).toMatchObject({ do: "edit", id: "9" }); // the old message is brought up to date
  });
  it("approves with a word for the player", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    expect(await press("regear:say:1", "33")).toMatchObject({ type: 9, data: { custom_id: "regear:said:1" } });
    await press("regear:said:1", "33", filled({ say: "Next time bring food" }));
    expect(await regear(1)).toMatchObject({ st: "ok", say: "Next time bring food", ab: "Cy" });
    expect(posts.findLast((x) => x.do === "send")).toMatchObject({ content: "<@22> **Bo's regear is being put together**", embeds: [{ description: expect.stringContaining("**Cy says:** Next time bring food") }] });
  });
  it("declines with a reason", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    expect(await press("regear:no:1", "33")).toMatchObject({ type: 9, data: { custom_id: "regear:why:1" } });
    await press("regear:why:1", "33", filled({ why: "solo" }));
    expect(await regear(1)).toMatchObject({ st: "no", why: "solo", ab: "Cy" });
  });
  it("takes crafters, the chest and the pick-up", async () => {
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("cy", "yes", { id: 1 });
    await press("regear:craft:1", "22");
    expect(calls.at(-1).body.components[0].components[0].options.map((o) => o.value)).toEqual([MACE, SHIELD, CAPE]);
    await press("regear:crafts:1", "22", { values: [MACE, CAPE] });
    expect(said()).toMatch(/You take care of:\*\* Elder's Mace \.1, Elder's Cape/);
    expect((await regear(1)).p[0]).toMatchObject({ c: "Bo", cb: true });
    await press("regear:in:1", "33");
    expect((await regear(1)).st).toBe("open");
    await press("regear:got:1", "22");
    expect((await regear(1)).st).toBe("taken");
    await press("regear:got:77", "22");
    expect(said()).toBe("This regear is not on the list any more.");
    expect(last().embeds[0].title).toMatch(/not on the list any more/);
  });
  it("says so when a player could not be called", async () => {
    await channels.removeLink("bo");
    await act("bo", "ask", { event: 500001, pl: "Mists" });
    await act("cy", "yes", { id: 1 });
    await press("regear:in:1", "33");
    expect(said()).toMatch(/nobody was pinged/);
  });
});

describe("item names", () => {
  it("go from the killboard to the chests and back", () => {
    expect(itemKey("T8_MAIN_MACE@1")).toBe(MACE);
    expect(itemType(MACE)).toBe("T8_MAIN_MACE@1");
    expect(itemKey("T8_SOMETHING_NEW@2")).toBe("T8_SOMETHING_NEW|2");
    expect(itemType("T8_SOMETHING_NEW|2")).toBe("T8_SOMETHING_NEW@2");
    expect(itemType("What is this|0")).toBeNull();
  });
});
