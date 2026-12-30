import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleChannelInteraction } from "../_lib/discordChannels.js";
import { closeGuildChannel, handleGuildChannel } from "../_lib/guildChannel.js";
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
  deps = { store, islands, userFromToken: async (id) => ({ id }), now: () => new Date(time), discord, live: true };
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
  it("knows a member by their own code, which lets them in too", async () => {
    await make();
    expect((await api("channel", "ann")).body.linked).toBe(true); // the leader made it with a code of the site
    expect((await api("channel", "bo")).body.linked).toBe(false);
    const { code } = (await api("channel-link", "bo", {})).body;
    expect(await enter(code, "22")).toMatch(/know you now.*You are in: <#ch1>/);
    expect(sees("22")).toBe(true);
    expect((await api("channel", "bo")).body.linked).toBe(true);
    expect(await enter(code, "33")).toMatch(/not valid any more/); // works once
    // the same Discord account with another member's code: it is theirs from then on
    await enter((await api("channel-link", "cy", {})).body.code, "22");
    expect([(await api("channel", "bo")).body.linked, (await api("channel", "cy")).body.linked]).toEqual([false, true]);
    expect((await api("channel-unlink", "cy", {})).body.linked).toBe(false);
    const late = (await api("channel-link", "bo", {})).body.code;
    time += 16 * 60_000;
    expect(await enter(late, "22")).toMatch(/not valid any more/);
  });
  it("still lets everybody in with the guild's code while the links have no table", async () => {
    await make();
    store.findLink = async () => undefined;
    expect((await api("channel", "bo")).body).not.toHaveProperty("linked");
  });
});
