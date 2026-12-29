import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleChannelInteraction } from "../_lib/discordChannels.js";
import { closeGuildChannel, handleGuildChannel, regearMessage } from "../_lib/guildChannel.js";
import { handleIslands } from "../_lib/islandsApi.js";
import { createMemoryIslandsStore } from "../_lib/islandsMemoryStore.js";
import { memoryReminderStore } from "../_lib/remindersStore.js";

const VIEW = "1024";
let time;
let store;
let islands;
let rights;
let gone;
let calls;
let sent;
let deps;
/** Discord with the rights of one channel. */
const discord = async (method, path, body) => {
  calls.push({ method, path, body });
  if (gone && path.startsWith("/channels/ch")) throw Object.assign(new Error("discord"), { status: 404, code: 10003 });
  if (method === "GET") return path.startsWith("/channels/") ? { permission_overwrites: rights } : [];
  if (path.endsWith("/webhooks")) return { id: "123456789012345678", token: "abcdefghijklmnopqrstuvwxyz" };
  if (path.endsWith("/channels")) {
    if (body.type !== 4) rights = body.permission_overwrites;
    return { id: body.type === 4 ? "cat" : "ch1", name: body.name };
  }
  const id = /\/permissions\/(\d+)$/.exec(path)?.[1];
  if (id) rights = [...rights.filter((o) => o.id !== id), { id, ...body }];
  return null;
};
const api = (action, user, body, region = "eu") => handleGuildChannel(action, { method: body ? "POST" : "GET", query: { region }, body: body && { region, ...body }, token: user }, deps);
const guildDo = (user, action, data = {}) =>
  handleIslands("guild-do", { method: "POST", body: { region: "eu", action, ...data }, token: user }, { store: islands, userFromToken: async (id) => ({ id }), now: () => new Date(time), closeChannel: (id) => closeGuildChannel(id, deps) });

const interaction = (data, user, channel = "lobby") => ({ id: "i", token: "t", application_id: "app", channel_id: channel, data, member: { user: { id: user, username: "x" } } });
const enter = async (code, user) => {
  await handleChannelInteraction(interaction({ custom_id: "channel:code", components: [{ components: [{ value: code }] }] }, user), deps);
  return calls.findLast((c) => c.path.endsWith("@original")).body.content;
};
const command = async (name, who, user) =>
  (await handleChannelInteraction(interaction({ name, options: who ? [{ name: "player", value: who }] : [], resolved: { users: { [who]: { id: who } }, members: { [who]: {} } } }, user, "ch1"), deps)).data.content;
const make = async () => enter((await api("channel-code", "ann", {})).body.code, "11");
const sees = (id) => rights.some((o) => o.id === id && BigInt(o.allow) & BigInt(VIEW));

beforeEach(async () => {
  time = Date.parse("2026-12-29T12:00:00Z");
  store = memoryReminderStore();
  islands = createMemoryIslandsStore();
  rights = [];
  gone = false;
  calls = [];
  sent = [];
  deps = { store, islands, userFromToken: async (id) => ({ id }), now: () => new Date(time), discord, live: true, post: async (url, message) => (sent.push({ url, message }), "ok") };
  const { code } = (await guildDo("ann", "create", { me: "Ann", name: "Red Lions!", city: "Martlock" })).body.info;
  await guildDo("bo", "join", { me: "Bo", code });
  await guildDo("cy", "join", { me: "Cy", code });
  await guildDo("ann", "role", { user: "cy", role: "officer" });
});

describe("a guild's Discord channel", () => {
  it("is made by the leader with a one-time code", async () => {
    expect((await api("channel-code", "bo", {})).status).toBe(403);
    expect((await api("channel-code", "cy", {})).status).toBe(403);
    expect((await api("channel", "dan")).status).toBe(404);
    const { code } = (await api("channel-code", "ann", {})).body;
    expect(await enter(code, "11")).toBe("Your guild's channel is ready: <#ch1>");
    const made = calls.find((c) => c.path.endsWith("/channels") && c.body?.type === 0).body;
    expect(made.name).toBe("🛡️-red-lions");
    expect(made.permission_overwrites[0]).toMatchObject({ allow: "0", deny: VIEW });
    const seen = (await api("channel", "bo")).body;
    expect(seen.channel).toMatchObject({ name: "🛡️-red-lions", code: expect.stringMatching(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/) });
    expect(JSON.stringify(seen)).not.toMatch(/webhook|abcdefgh/);
    expect(await enter(code, "12")).toMatch(/not valid any more/);
    expect((await api("channel-code", "ann", {})).status).toBe(409);
  });
  it("does not take a code that ran out", async () => {
    const { code } = (await api("channel-code", "ann", {})).body;
    time += 16 * 60_000;
    expect(await enter(code, "11")).toMatch(/not valid any more/);
    expect(calls.some((c) => c.path.endsWith("/channels"))).toBe(false);
  });
  it("lets the guild in with its code, until there is a new one", async () => {
    await make();
    const { code } = (await api("channel", "bo")).body.channel;
    expect(await enter(code.toLowerCase(), "22")).toBe("You are in: <#ch1>");
    expect(sees("22")).toBe(true);
    expect(await enter(code, "22")).toMatch(/in already/);
    expect((await api("channel-renew", "bo", {})).status).toBe(403);
    const next = (await api("channel-renew", "cy", {})).body.channel.code;
    expect(await enter(code, "33")).toMatch(/not valid any more/);
    expect(await enter(next, "33")).toMatch(/You are in/);
  });
  it("keeps out who was taken out, until the owner invites them", async () => {
    await make();
    const { code } = (await api("channel", "bo")).body.channel;
    await enter(code, "22");
    expect(await command("uninvite", "22", "33")).toMatch(/Only the owner/);
    expect(await command("uninvite", "11", "11")).toMatch(/your own/);
    await command("uninvite", "22", "11");
    expect(sees("22")).toBe(false);
    expect(await enter(code, "22")).toMatch(/taken out/);
    expect(sees("22")).toBe(false);
    await command("invite", "22", "11");
    expect(sees("22")).toBe(true);
  });
  it("goes with /close, from the site and with the guild island", async () => {
    await make();
    const press = (user) => handleChannelInteraction(interaction({ custom_id: "channel:close" }, user, "ch1"), deps);
    expect(await command("close", null, "11")).toMatch(/whole guild/);
    expect((await press("22")).data.content).toMatch(/Only the owner/);
    await press("11");
    expect((await api("channel", "ann")).body.channel).toBeNull();
    await make();
    expect((await api("channel-leave", "cy", {})).status).toBe(403);
    expect((await api("channel-leave", "ann", {})).body.channel).toBeNull();
    await make();
    const { id } = (await islands.guildOf("ann", "eu")).guild;
    expect((await guildDo("ann", "delete")).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/channels/ch1" });
    expect(await store.findGuildChannel({ guild_id: id })).toBeNull();
  });
  it("stays with its guild island when Discord cannot be reached", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await make();
    deps.discord = null;
    expect((await guildDo("ann", "delete")).status).toBe(500);
    expect((await api("channel", "ann")).body.channel).not.toBeNull();
    vi.restoreAllMocks();
  });
  it("that was deleted by hand can be made again", async () => {
    await make();
    const { code } = (await api("channel", "bo")).body.channel;
    gone = true;
    expect(await enter(code, "22")).toMatch(/does not exist any more/);
    expect((await api("channel", "ann")).body.channel).toBeNull();
  });
  it("gets the regears, posted by leaders and officers", async () => {
    await make();
    const doc = {
      farm: [{ type: "house", t: 8, n: "Regears" }],
      st: { farm0: { chests: [{ n: "Tanks", items: {} }] } },
      rg: [
        { id: 1, w: "Bo", r: "Tank", p: [{ k: "Elder's Mace|1", h: "farm0", j: 0 }, { k: "Elder's Shield|0" }], h: "farm0", j: 0, at: 1, st: "open" },
        { id: 2, w: "@everyone", r: "DPS", p: [], h: "farm0", j: 5, at: 1, st: "open" },
        { id: 3, w: "Cy", r: "DPS", p: [], h: "bank", j: 0, at: 1, st: "taken" }
      ]
    };
    const { guild } = await islands.guildOf("ann", "eu");
    await islands.saveGuildDoc(guild.id, 1, doc);
    expect((await api("channel-tell", "bo", {})).status).toBe(403);
    expect((await api("channel-tell", "cy", {})).body).toEqual({ sent: 2 });
    expect(sent[0].message.embeds[0].description).toBe('- **Bo** (Tank): Regears, chest "Tanks", not complete yet\n- **everyone** (DPS): ask an officer');
    expect(sent[0].message.allowed_mentions).toEqual({ parse: [] });
    expect((await api("channel-tell", "cy", { id: 1 })).body).toEqual({ sent: 1 });
    expect(sent[1].message.embeds[0]).toMatchObject({ title: "Bo, your regear is ready", description: expect.stringContaining("Elder's Mace .1") });
    expect(sent[1].message.components[0].components[0].url).toMatch(/regear=1&server=eu$/);
    expect((await api("channel-tell", "cy", { id: 3 })).status).toBe(404);
    deps.post = async () => "gone";
    expect((await api("channel-tell", "cy", {})).status).toBe(410);
    expect((await api("channel", "cy")).body.channel).toBeNull();
  });
  it("lists at most 25 regears in one post", () => {
    const rg = Array.from({ length: 30 }, (_, i) => ({ id: i, w: "Bo", r: "Tank", p: [] }));
    expect(regearMessage({ name: "x", data: {} }, "eu", rg).embeds[0].description).toMatch(/And 5 more$/);
  });
});
