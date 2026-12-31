import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNEL_COMMANDS, GUILD, handleChannelInteraction, lobbyMessage, plainCode } from "../_lib/discordChannels.js";
import { handleAlerts, memoryAlertStore } from "../_lib/priceAlerts.js";
import { handleReminders, readDue, readyMessage, readyPush } from "../_lib/reminders.js";
import { memoryReminderStore } from "../_lib/remindersStore.js";
import { pushKeys, readDevice, sendPush } from "../_lib/webPush.js";

const MIN = 60_000;
const START = Date.parse("2026-12-28T12:00:00Z");
let time;
let store;
let sent;
let calls;
let failing;
let deps;
const discord = async (method, path, body) => {
  calls.push({ method, path, body });
  if (failing && path.includes(failing)) throw Object.assign(new Error("discord"), { status: 500 });
  if (method === "GET") return [];
  if (path.endsWith("/webhooks")) return { id: "123456789012345678", token: "abcdefghijklmnopqrstuvwxyz" };
  if (path.endsWith("/channels")) return { id: body.type === 4 ? "cat" : `ch${calls.length}`, name: body.name };
  return null;
};
beforeEach(() => {
  time = START;
  store = memoryReminderStore();
  sent = [];
  calls = [];
  failing = "";
  deps = {
    store,
    userFromToken: async (token) => (token === "bad" ? null : { id: token }),
    now: () => new Date(time),
    cronSecret: "cron",
    keys: pushKeys(randomBytes(32).toString("base64url")),
    discord,
    push: async (device, message) => (sent.push({ to: device.endpoint, message }), "ok"),
    post: async (url, message) => (sent.push({ to: url, message }), "ok")
  };
});
const call = (action, user, body) => handleReminders(action, { method: body ? "POST" : "GET", body: body ?? null, token: user }, deps);
/** What is still to be sent to ann. */
const waiting = async () => (await store.getReminder("ann", "eu")).due.filter((e) => !e.out);
const run = () => handleReminders("remind-run", { method: "GET", token: "cron" }, deps);
const event = (minutes, what = ["Carrots"], city = "Lymhurst") => ({ at: START + minutes * MIN, city, who: "", what });

function browser(endpoint = "https://fcm.googleapis.com/fcm/send/abc") {
  const pair = createECDH("prime256v1");
  pair.generateKeys();
  const auth = randomBytes(16);
  return { pair, auth, body: { endpoint, keys: { p256dh: pair.getPublicKey("base64url"), auth: auth.toString("base64url") } } };
}
const interaction = (data, { user = "77", channel = "lobby" } = {}) => ({ id: "i", token: "t", application_id: "app", channel_id: channel, data, member: { user: { id: user, username: "Leon.B" } } });
const press = (custom_id, opts) => handleChannelInteraction(interaction({ custom_id }, opts), deps);
const command = (name, value, opts, known = true) =>
  handleChannelInteraction(interaction({ name, options: value ? [{ name: "player", value }] : [], resolved: { users: { [value]: { id: value } }, members: known ? { [value]: {} } : {} } }, opts), deps);
const enter = (code, opts) => handleChannelInteraction(interaction({ custom_id: "channel:code", components: [{ components: [{ custom_id: "code", value: code }] }] }, opts), deps);
const answer = () => calls.findLast((c) => c.path.endsWith("@original")).body.content;
async function connect(user = "ann", id = "77") {
  const { code } = (await call("remind-code", user, {})).body;
  await enter(code.toLowerCase(), { user: id });
  return store.findChannel({ user_id: user });
}

describe("messages to a browser", () => {
  it("are readable for that browser only and signed with our key", async () => {
    const b = browser();
    const fetched = vi.fn(async () => ({ ok: true, status: 201 }));
    vi.stubGlobal("fetch", fetched);
    expect(await sendPush(readDevice(b.body), { title: "Hi" }, deps.keys, START)).toBe("ok");
    vi.unstubAllGlobals();
    const [, { headers, body }] = fetched.mock.calls[0];
    // the browser's side of RFC 8291
    const h = (key, ...parts) => createHmac("sha256", key).update(Buffer.concat(parts.map((p) => Buffer.from(p)))).digest();
    const [salt, theirs, data] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
    const prk = h(salt, h(h(b.auth, b.pair.computeSecret(theirs)), "WebPush: info\0", b.pair.getPublicKey(), theirs, [1]));
    const open = createDecipheriv("aes-128-gcm", h(prk, "Content-Encoding: aes128gcm\0", [1]).subarray(0, 16), h(prk, "Content-Encoding: nonce\0", [1]).subarray(0, 12));
    open.setAuthTag(data.subarray(-16));
    expect(Buffer.concat([open.update(data.subarray(0, -16)), open.final()]).toString()).toBe('{"title":"Hi"}\u0002');
    const [, jwt, key] = /^vapid t=(.+), k=(.+)$/.exec(headers.Authorization);
    const [head, claims, signature] = jwt.split(".");
    const raw = Buffer.from(key, "base64url");
    const pub = createPublicKey({ key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url"))).toMatchObject({ aud: "https://fcm.googleapis.com" });
  });
  it("only go to the push services of browsers", () => {
    for (const endpoint of ["https://evil.example/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/", "https://fcm.googleapis.com:8443/x", "https://127.0.0.1/"]) expect(readDevice(browser(endpoint).body)).toBeNull();
    for (const endpoint of ["https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-db5p.notify.windows.com/w/?token=x", "https://web.push.apple.com/x"]) expect(readDevice(browser(endpoint).body)).not.toBeNull();
    expect(pushKeys(undefined)).toBeNull();
  });
});

describe("the list of what gets ready", () => {
  it("keeps only what is known and still to come, soonest first", () => {
    const list = [event(30), event(5, ["A *b* @everyone"]), event(-5), event(5, []), event(5, ["x"], "Atlantis"), null, { at: "x" }, event(60 * 24 * 90)];
    expect(readDue(list, START).map((e) => [(e.at - START) / MIN, e.what])).toEqual([[5, ["A b everyone"]], [30, ["Carrots"]]]);
    expect(readDue("no", START)).toEqual([]);
  });
});

describe("reminders", () => {
  it("need an account, and the job its secret", async () => {
    expect((await call("remind", null)).status).toBe(401);
    expect((await call("remind", "bad")).status).toBe(401);
    expect((await handleReminders("remind-run", { method: "GET", token: "ann" }, deps)).status).toBe(401);
    expect((await call("remind-save", "ann")).status).toBe(405);
    expect((await call("remind-nope", "ann", {})).status).toBe(404);
  });
  it("go out once when due, to the browser and the Discord channel, with a ping for the owner", async () => {
    await call("remind-device", "ann", browser().body);
    const channel = await connect();
    await call("remind-save", "ann", { region: "eu", discord: true, due: [event(3), event(4, ["Chickens"], "Martlock"), event(60, ["Wheat"])] });
    expect((await run()).body).toMatchObject({ due: 0 });
    time = START + 5 * MIN;
    expect((await run()).body).toEqual({ due: 1, sent: 2, failed: 0 });
    expect(sent.find((s) => s.to.includes("fcm")).message).toEqual({ title: "Lymhurst and Martlock islands are ready", body: "Lymhurst: Carrots\nMartlock: Chickens", image: "/picture/islands/ready.jpg", tag: "islands-Lymhurst-Martlock", url: "/islands?reminders" });
    const ping = sent.find((s) => s.to === channel.webhook_url).message;
    expect(ping.content).toBe("<@77> **Lymhurst and Martlock islands are ready**");
    expect(ping.embeds[0].fields.map((f) => [f.name, f.value])).toEqual([["Lymhurst", "- Carrots"], ["Martlock", "- Chickens"]]);
    expect(ping.components[0].components[0]).toMatchObject({ style: 5, url: "https://blackmarketreader.com/islands?reminders" });
    expect(ping.allowed_mentions).toEqual({ users: ["77"] });
    expect((await run()).body.due).toBe(0);
    time = START + 61 * MIN;
    expect((await run()).body.sent).toBe(2);
  });
  it("show the item, and say when something was not harvested yet", async () => {
    const [plain, late] = readDue([{ ...event(5), img: "T1_CARROT" }, { ...event(35), img: "../x", again: 99 }], START);
    expect(plain).toMatchObject({ img: "T1_CARROT" });
    expect(late).toEqual({ ...event(35), again: 5 });
    expect(readyPush([plain])).toMatchObject({ title: "Lymhurst island is ready", icon: expect.stringContaining("/T1_CARROT.png") });
    expect(readyPush([late]).title).toBe("Still waiting: Lymhurst");
    expect(readyPush([plain, late]).title).toBe("Lymhurst island is ready");
    expect(readyMessage([late], "eu", "77").content).toBe("<@77> **Still waiting: Lymhurst**");
  });
  it("send a test that looks like a real one", async () => {
    await call("remind-device", "ann", browser().body);
    const channel = await connect();
    expect((await call("remind-test", "ann", {})).status).toBe(200);
    expect(sent.find((s) => s.to.includes("fcm")).message).toMatchObject({ title: "Lymhurst island is ready", image: expect.any(String) });
    expect(sent.find((s) => s.to === channel.webhook_url).message.embeds[0].title).toBe("Time to harvest");
  });
  it("offer Discord to the testers before it is open", async () => {
    deps.lobby = "1";
    deps.live = false;
    expect((await call("remind", "ann")).body).toMatchObject({ discord: false, soon: true });
    deps.testers = ["ann"];
    expect((await call("remind", "ann")).body.discord).toBe(true);
    expect((await call("remind", "bo")).body.discord).toBe(false);
    deps.live = true;
    expect((await call("remind", "bo")).body.discord).toBe(true);
  });
  it("stay off Discord when switched off there", async () => {
    await connect();
    await call("remind-save", "ann", { region: "eu", discord: false, due: [event(1)] });
    time = START + 5 * MIN;
    await run();
    expect(sent).toEqual([]);
  });
  it("are tried again for an hour when Discord does not answer", async () => {
    await connect();
    await call("remind-save", "ann", { region: "eu", due: [event(1), event(200)] });
    deps.post = async () => "failed";
    time = START + 5 * MIN;
    expect((await run()).body).toEqual({ due: 1, sent: 0, failed: 1 });
    expect((await store.getReminder("ann", "eu")).due).toHaveLength(2);
    time = START + 70 * MIN;
    await run();
    expect(await waiting()).toEqual([event(200)]);
    expect((await run()).body.due).toBe(0);
  });
  it("are not lost when the plan is saved between ready and sent, and not sent twice", async () => {
    await connect();
    const save = (...due) => call("remind-save", "ann", { region: "eu", due });
    await save(event(1), event(2, ["Wheat"], "Martlock"), event(60));
    time = START + 3 * MIN;
    // Martlock was harvested meanwhile: its old time is no longer in the list; nobody can add what was never planned
    await save(event(1), event(-30, ["Made up"]), event(60));
    expect((await run()).body.sent).toBe(1);
    expect(sent.at(-1).message.embeds[0].fields.map((f) => f.name)).toEqual(["Lymhurst"]);
    await save(event(1), event(60)); // the page still sees it unharvested
    time = START + 8 * MIN;
    expect((await run()).body.sent).toBe(0);
    expect(await waiting()).toEqual([event(60)]);
    await save(event(60));
    expect((await store.getReminder("ann", "eu")).due).toEqual([event(60)]);
  });
  it("wait for the job when both change the list at once", async () => {
    await connect();
    await call("remind-save", "ann", { region: "eu", due: [event(1), event(60)] });
    time = START + 5 * MIN;
    const { getReminder } = store;
    store.getReminder = async (...args) => {
      const row = await getReminder(...args);
      store.getReminder = getReminder;
      await run();
      return row;
    };
    expect((await call("remind-save", "ann", { region: "eu", due: [event(1), event(60)] })).body).toEqual({ due: 1 });
    expect((await run()).body.due).toBe(0);
    expect(sent).toHaveLength(1);
  });
  it("stay on the list when sending fails while the player saves", async () => {
    await connect();
    const list = (more = {}) => ({ region: "eu", due: [event(1), event(60)], ...more });
    await call("remind-save", "ann", list());
    time = START + 5 * MIN;
    const { post } = deps;
    deps.post = async () => (await call("remind-save", "ann", list()), "failed");
    await run();
    expect(await waiting()).toEqual([event(1), event(60)]);
    // harvested meanwhile: no ping for it any more
    deps.post = async () => (await call("remind-save", "ann", list({ due: [event(60)] })), "failed");
    await run();
    expect((await store.getReminder("ann", "eu")).due).toEqual([event(60)]);
    expect((await run()).body.due).toBe(0);
    deps.post = post;
  });
  it("never go back to an older list of the same page", async () => {
    const save = (made, ...due) => call("remind-save", "ann", { region: "eu", made, due });
    await save("a:2", event(60));
    await save("a:1", event(5));
    expect((await store.getReminder("ann", "eu")).due).toEqual([event(60)]);
    await save("b:1", event(7));
    expect((await store.getReminder("ann", "eu")).due).toEqual([event(7)]);
    // both at once: the newer one gets in while the older one is being saved
    const { changeReminder } = store;
    store.changeReminder = async (...args) => {
      store.changeReminder = changeReminder;
      await save("b:3", event(90));
      return changeReminder(...args);
    };
    await save("b:2", event(8));
    expect((await store.getReminder("ann", "eu")).due).toEqual([event(90)]);
  });
  it("go back on the list when the database does not answer while sending", async () => {
    await connect();
    await call("remind-save", "ann", { region: "eu", due: [event(1)] });
    time = START + 5 * MIN;
    const { findChannel } = store;
    store.findChannel = async () => Promise.reject(new Error("timeout"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect((await run()).body).toEqual({ due: 1, sent: 0, failed: 1 });
    store.findChannel = findChannel;
    expect((await run()).body.sent).toBe(1);
  });
  it("forget a browser and a channel that are gone", async () => {
    await call("remind-device", "ann", browser().body);
    await connect();
    deps.push = deps.post = async () => "gone";
    expect((await call("remind-test", "ann", {})).status).toBe(502);
    expect((await call("remind", "ann")).body).toMatchObject({ channel: null, devices: 0 });
  });
  it("move a browser to the account that uses it now", async () => {
    const b = browser();
    await call("remind-device", "ann", b.body);
    await call("remind-device", "bo", b.body);
    expect((await call("remind", "ann")).body.devices).toBe(0);
    await call("remind-device", "ann", { endpoint: b.body.endpoint, off: true });
    expect((await call("remind", "bo")).body.devices).toBe(1);
  });
});

describe("a player's own Discord channel", () => {
  it("is made from a code, seen by its owner only, and named without secrets on the site", async () => {
    expect(await press("channel:new")).toMatchObject({ type: 9 });
    const channel = await connect();
    const made = calls.find((c) => c.path === `/guilds/${GUILD}/channels` && c.body?.type === 0).body;
    expect(made.parent_id).toBe("cat");
    expect(made.permission_overwrites[0]).toEqual({ id: GUILD, type: 0, allow: "0", deny: "1024" });
    expect(made.permission_overwrites.filter((o) => o.type === 1).map((o) => o.id)).toEqual(["77"]);
    expect(answer()).toBe(`Your channel is ready: <#${channel.channel_id}>`);
    const { body } = await call("remind", "ann");
    expect(body.channel).toEqual({ name: "🔔-leonb", url: `https://discord.com/channels/${GUILD}/${channel.channel_id}` });
    expect(JSON.stringify(body)).not.toMatch(/webhook|abcdefghij/);
    expect((await press("channel:new")).data.content).toMatch(/already/);
  });
  it("needs a code that is right, unused and not older than 15 minutes", async () => {
    await enter("AAAA-AAAA");
    expect(answer()).toMatch(/not valid/);
    const { code } = (await call("remind-code", "ann", {})).body;
    expect(plainCode(code)).toHaveLength(8);
    time += 16 * MIN;
    await enter(code);
    expect(answer()).toMatch(/not valid/);
    const channel = await connect();
    expect(channel).not.toBeNull();
    expect((await call("remind-code", "ann", {})).status).toBe(409);
  });
  it("is one per Discord account and leaves nothing behind when it fails", async () => {
    await connect("ann", "77");
    await connect("bo", "77");
    expect(answer()).toMatch(/already/);
    expect(await store.findChannel({ user_id: "bo" })).toBeNull();
    vi.spyOn(console, "error").mockImplementation(() => {});
    failing = "/webhooks";
    calls = [];
    const { code } = (await call("remind-code", "cy", {})).body;
    await handleChannelInteraction(interaction({ custom_id: "channel:code", components: [{ components: [{ value: code }] }] }, { user: "88" }), deps).catch(() => {});
    expect(calls.some((c) => c.method === "DELETE" && /^\/channels\/ch/.test(c.path))).toBe(true);
    expect(await store.findChannel({ user_id: "cy" })).toBeNull();
    vi.restoreAllMocks();
  });
  it("opens for friends through its owner only", async () => {
    const { channel_id: channel } = await connect();
    expect((await command("invite", "99")).data.content).toMatch(/your own private channel/);
    expect((await command("invite", "99", { user: "55", channel })).data.content).toMatch(/Only the owner/);
    expect((await command("invite", "99", { channel }, false)).data.content).toMatch(/not on this server/);
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    expect((await command("invite", "99", { channel })).data.content).toBe("<@99> was invited to this channel.");
    expect(calls.at(-1)).toMatchObject({ method: "PUT", path: `/channels/${channel}/permissions/99`, body: { type: 1, deny: "0" } });
    await command("uninvite", "99", { channel });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: `/channels/${channel}/permissions/99` });
    expect((await command("uninvite", "77", { channel })).data.content).toMatch(/your own/);
  });
  it("is deleted from Discord after a question, or from the site", async () => {
    const { channel_id: channel } = await connect();
    expect((await command("close", null, { channel })).data.components[0].components[0].custom_id).toBe("channel:close");
    expect(await store.findChannel({ user_id: "ann" })).not.toBeNull();
    expect((await press("channel:close", { user: "55", channel })).data.content).toMatch(/Only the owner/);
    failing = `/channels/${channel}`;
    await expect(press("channel:close", { channel })).rejects.toThrow();
    expect(await store.findChannel({ user_id: "ann" })).not.toBeNull(); // still theirs: /close works again
    failing = "";
    await press("channel:close", { channel });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: `/channels/${channel}` });
    expect(await store.findChannel({ user_id: "ann" })).toBeNull();
    await connect();
    expect((await call("remind-leave", "ann", {})).status).toBe(200);
    expect(await store.findChannel({ user_id: "ann" })).toBeNull();
  });
  it("has its buttons and commands", () => {
    expect(lobbyMessage().components[0].components[0].custom_id).toBe("channel:new");
    expect(CHANNEL_COMMANDS.map((c) => c.name)).toEqual(["invite", "uninvite", "close", "regear", "guild", "needs", "loot"]);
  });
});

describe("price alerts in that channel", () => {
  const HOOK = "https://discord.com/api/webhooks/999999999999999999/zyxwvutsrqponmlkjihgfedcba";
  const row = (sell) => ({ item_id: "T6_BAG", city: "Lymhurst", quality: 1, sell_price_min: sell, sell_price_min_date: "2026-12-28T11:50:00", buy_price_max: 0, buy_price_max_date: "2026-12-28T11:50:00" });
  let alerts;
  let posted;
  const market = (action, body, token = "ann") =>
    handleAlerts(action, { method: body ? "POST" : "GET", body, token }, {
      store: alerts, userFromToken: deps.userFromToken, premium: async () => true, now: deps.now, actionsSecret: "job",
      fetchRows: async () => [row(100)], discord: { check: async () => "my-server", post: async (url, message) => (posted.push({ url, message }), "ok") }
    });
  beforeEach(async () => {
    alerts = memoryAlertStore(store);
    posted = [];
    await market("alert-save", { region: "eu", itemId: "T6_BAG", itemName: "Bag", path: "/prices/bag", quality: 1, market: "ANY", side: "below", price: 200 });
  });
  it("arrive there with a ping when the player has no webhook", async () => {
    const channel = await connect();
    expect((await market("alerts")).body.hook).toEqual({ name: channel.name, ours: true });
    await market("alerts-run", null, "job");
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ url: channel.webhook_url, message: { content: "<@77>", allowed_mentions: { users: ["77"] } } });
  });
  it("keep going to a webhook of the player's own, unchanged, until they switch", async () => {
    await market("alert-hook", { url: HOOK });
    expect((await market("alert-hook", { ours: true })).status).toBe(409);
    await connect();
    posted = [];
    await market("alerts-run", null, "job");
    expect(posted[0].url).toBe(HOOK);
    expect(posted[0].message.content).toBeUndefined();
    expect((await market("alert-hook", { ours: true })).body.hook.ours).toBe(true);
    // switching again must not take the channel away
    expect((await market("alert-hook", { ours: true })).body.hook.ours).toBe(true);
  });
});
