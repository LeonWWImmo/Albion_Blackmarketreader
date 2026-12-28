// /api/islands/remind*: messages when something on a player's islands is ready, to their browsers
// (webPush.js) and their private channel on our Discord (discordChannels.js), page open or not. The
// browser works out when what is ready and sends the list after every change of the plan.
//   GET  remind         what is connected, for the Reminders tab
//   POST remind-save    { region, discord, due: [{ at, city, who, what, img, again }] }
//   POST remind-device  a browser's push subscription; { endpoint, off: true } takes it out
//   POST remind-code    a one-time code for the button on Discord
//   POST remind-test    a test message to everything that is connected
//   POST remind-leave   deletes the Discord channel
//   GET  remind-run     Vercel Cron (CRON_SECRET), every 5 minutes: sends what is due
// deps { store (remindersStore.js), userFromToken, now, cronSecret, keys (webPush.js pushKeys) | null,
//        discord (discordApi.js) | null, lobby?, testers? (account ids that may use Discord before it
//        is open to everyone), push?, post?, limiter? }
import { randomInt } from "node:crypto";
import { CHANNELS_LIVE, GUILD, INVITE, LOBBY, deleteChannel } from "./discordChannels.js";
import { postWebhook } from "./guildDiscord.js";
import { CITY_NAMES } from "./islandData.js";
import { isRegionId, REGIONS } from "./regions.js";
import { readDevice, sendPush } from "./webPush.js";

const SITE = "https://blackmarketreader.com";
const ICON = `${SITE}/apple-touch-icon.png`;
const PICTURE = `${SITE}/picture/islands/ready.jpg`;
const ITEM = /^[A-Z0-9_]{2,60}(@[1-4])?$/;
const itemIcon = (id) => `https://render.albiononline.com/v1/item/${id}.png?size=128`;
/** A spot nobody harvested is told again a few times (core/due.js). */
const AGAIN_MAX = 5;
const REGION_NAME = Object.fromEntries(REGIONS.map((r) => [r.id, r.name]));
const CODE_MS = 15 * 60_000;
/** No letters or digits that look alike. */
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const DUE_MAX = 300;
const WHAT_MAX = 16;
const FAR_MS = 60 * 86_400_000;
const DEVICES_MAX = 10;
const RUN_MAX = 500;
const AT_ONCE = 10;
/** A message nobody could be reached with is tried again this long. */
const RETRY_MS = 3600_000;
const LINES_MAX = 12;

const fail = (status, error) => ({ status, body: { error }, maxAge: 0 });
const ok = (body) => ({ status: 200, body, maxAge: 0 });
/** A short text without line breaks, Discord's formatting or mentions. */
// eslint-disable-next-line no-control-regex
const plain = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e*_`~|<>@#[\]\\]/g, "").trim().slice(0, max) : "");

/** The list from the browser with only what is known and still to come, soonest first. */
export function readDue(list, now) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, DUE_MAX)
    .flatMap((x) => {
      const at = Math.round(Number(x?.at));
      const what = Array.isArray(x?.what) ? x.what.slice(0, WHAT_MAX).map((w) => plain(w, 60)).filter(Boolean) : [];
      if (!(at > now && at < now + FAR_MS) || !CITY_NAMES.includes(x.city) || !what.length) return [];
      const again = Math.min(AGAIN_MAX, Math.floor(Number(x.again)));
      return [{ at, city: x.city, who: plain(x.who, 24), what, ...(ITEM.test(x.img) && { img: x.img }), ...(again > 0 && { again }) }];
    })
    .sort((a, b) => a.at - b.at);
}
const nextAt = (due) => (due.length ? new Date(due[0].at).toISOString() : null);

const title = (events) => {
  const cities = [...new Set(events.map((e) => e.city))];
  if (events.every((e) => e.again)) return `Still waiting: ${cities.length > 2 ? `${cities.length} islands` : cities.join(" and ")}`;
  return cities.length > 2 ? `${cities.length} islands are ready` : `${cities.join(" and ")} ${cities.length > 1 ? "islands are" : "island is"} ready`;
};
const place = (e) => (e.who ? `${e.city}, ${e.who}` : e.city);

/** The message for a browser. */
export const readyPush = (events) => {
  const img = events.find((e) => e.img)?.img;
  return {
    title: title(events),
    body: events.slice(0, 4).map((e) => (events.length > 1 ? `${place(e)}: ` : "") + e.what.join(", ")).join("\n"),
    ...(img && { icon: itemIcon(img) }),
    image: "/picture/islands/ready.jpg",
    // the same islands again replace the message that is still there, other islands get their own
    tag: `islands-${[...new Set(events.map((e) => e.city))].sort().join("-")}`,
    url: "/islands?reminders"
  };
};

/** The message for the player's channel. The first line is what a phone shows. */
export function readyMessage(events, region, discordId) {
  const img = events.find((e) => e.img)?.img;
  const rest = events.length - LINES_MAX;
  return {
    username: "Blackmarket Reader",
    avatar_url: ICON,
    content: `<@${discordId}> **${title(events)}**`,
    allowed_mentions: { users: [discordId] },
    embeds: [
      {
        title: events.every((e) => e.again) ? "Not harvested yet" : "Time to harvest",
        url: `${SITE}/islands?reminders`,
        color: 0x5cf0c8,
        fields: events.slice(0, LINES_MAX).map((e) => ({ name: place(e), value: e.what.map((w) => `- ${w}`).join("\n").slice(0, 1000), inline: events.length > 1 })),
        ...(rest > 0 && { description: `And ${rest} more` }),
        ...(img && { thumbnail: { url: itemIcon(img) } }),
        image: { url: PICTURE },
        footer: { text: `${REGION_NAME[region]} · Press Harvested on the site and the next round starts` }
      }
    ],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: "Open my islands", url: `${SITE}/islands?reminders` }] }]
  };
}

/** The test is a real message about made-up fields. */
export const SAMPLE = [{ at: 0, city: "Lymhurst", who: "", what: ["9x Carrots", "3x Chicken pasture"], img: "T1_CARROT" }];

/** Sends to the player's devices and channel, forgets the ones that are gone; how many got it and how many could later. */
async function deliver(userId, { message, discordMessage }, deps) {
  const { store, keys, push = sendPush, post = postWebhook } = deps;
  const [devices, channel] = await Promise.all([message && keys ? store.listDevices(userId) : [], discordMessage ? store.findChannel({ user_id: userId }) : null]);
  const sent = await Promise.all([
    ...devices.map(async (device) => {
      const result = await push(device, message, keys);
      if (result === "gone") await store.removeDevice(device.endpoint, userId);
      return result;
    }),
    ...(channel
      ? [
          (async () => {
            const result = await post(channel.webhook_url, discordMessage(channel.discord_id));
            if (result === "gone") await store.removeChannel(channel.channel_id);
            return result;
          })()
        ]
      : [])
  ]);
  return { ok: sent.filter((r) => r === "ok").length, failed: sent.filter((r) => r === "failed").length };
}

/** Sends everything that is due. */
export async function runReminders(deps) {
  const { store } = deps;
  const now = deps.now().getTime();
  const result = { due: 0, sent: 0, failed: 0 };
  const rows = await store.dueReminders(new Date(now).toISOString(), RUN_MAX);
  result.due = rows.length;
  for (let i = 0; i < rows.length; i += AT_ONCE) await Promise.all(rows.slice(i, i + AT_ONCE).map((row) => one(row).catch(() => (result.failed += 1))));
  return result;

  async function one(row) {
    const events = row.due.filter((e) => e.at <= now);
    const rest = row.due.filter((e) => e.at > now);
    // taken out before it is sent: two runs at once never ping twice
    const claimed = { ...row, updated_at: new Date(Math.max(now, Date.parse(row.updated_at) + 1)).toISOString() };
    if (!(await store.changeReminder(row, { due: rest, next_at: nextAt(rest), updated_at: claimed.updated_at }))) return;
    if (!events.length) return;
    const got = await deliver(row.user_id, { message: readyPush(events), discordMessage: row.to_discord && ((id) => readyMessage(events, row.region, id)) }, deps);
    result.sent += got.ok;
    result.failed += got.failed;
    const again = got.ok ? [] : events.filter((e) => now - e.at < RETRY_MS);
    if (got.failed && again.length) await store.changeReminder(claimed, { due: [...again, ...rest], next_at: nextAt(again) });
  }
}

const newCode = () => Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");

const ACTIONS = {
  async remind({ user, deps: { store, keys, discord, lobby = LOBBY, live = CHANNELS_LIVE, testers = [] } }) {
    const [channel, devices] = await Promise.all([store.findChannel({ user_id: user.id }), store.listDevices(user.id)]);
    return ok({
      channel: channel && { name: channel.name, url: `https://discord.com/channels/${GUILD}/${channel.channel_id}` },
      devices: devices.length,
      pushKey: keys?.publicKey ?? null,
      ...(discord && lobby && (live || testers.includes(user.id)) ? { discord: true } : { discord: false, soon: !live }),
      invite: INVITE,
      lobby: lobby && `https://discord.com/channels/${GUILD}/${lobby}`
    });
  },

  async "remind-save"({ user, body, deps }) {
    if (!isRegionId(body.region)) return fail(400, "Unknown server.");
    const now = deps.now();
    const due = readDue(body.due, now.getTime());
    await deps.store.saveReminder({ user_id: user.id, region: body.region, to_discord: body.discord !== false, due, next_at: nextAt(due), updated_at: now.toISOString() });
    return ok({ due: due.length });
  },

  async "remind-device"({ user, body, deps: { store, now } }) {
    if (body.off) {
      await store.removeDevice(String(body.endpoint ?? ""), user.id);
      return ok({ on: false });
    }
    const device = readDevice(body);
    if (!device) return fail(400, "This browser's messages can't be reached.");
    await store.saveDevice({ ...device, user_id: user.id, created_at: now().toISOString() });
    for (const old of (await store.listDevices(user.id)).slice(DEVICES_MAX)) await store.removeDevice(old.endpoint, user.id);
    return ok({ on: true });
  },

  async "remind-code"({ user, deps: { store, now } }) {
    if (await store.findChannel({ user_id: user.id })) return fail(409, "You have a channel already.");
    const code = newCode();
    const until = now().getTime() + CODE_MS;
    await store.saveCode({ user_id: user.id, code, expires_at: new Date(until).toISOString() });
    return ok({ code: `${code.slice(0, 4)}-${code.slice(4)}`, until });
  },

  async "remind-test"({ user, deps }) {
    const got = await deliver(user.id, { message: { ...readyPush(SAMPLE), body: `${SAMPLE[0].what.join(", ")}\nA test. A real one looks just like this.` }, discordMessage: (id) => readyMessage(SAMPLE, "eu", id) }, deps);
    return got.ok ? ok({ sent: got.ok }) : fail(502, "Nothing could be sent. Check that a device or your Discord channel is connected.");
  },

  async "remind-leave"({ user, deps: { store, discord } }) {
    const channel = await store.findChannel({ user_id: user.id });
    if (channel) {
      if (!discord) return fail(503, "Discord can't be reached from here right now.");
      await deleteChannel(discord, channel.channel_id);
      await store.removeChannel(channel.channel_id);
    }
    return ok({ channel: null });
  }
};

export async function handleReminders(action, req, deps) {
  try {
    if (!deps.store) return fail(503, "Reminders are not available right now.");
    if (action === "remind-run") {
      if (!deps.cronSecret || req.token !== deps.cronSecret) return fail(401, "not allowed");
      return ok(await runReminders(deps));
    }
    if (!Object.hasOwn(ACTIONS, action)) return fail(404, "unknown action");
    const method = action === "remind" ? "GET" : "POST";
    if (req.method !== method) return fail(405, `${method} only`);
    const user = req.token ? await deps.userFromToken(req.token) : null;
    if (!user) return fail(401, "Sign in to use reminders.");
    if (method === "POST" && deps.limiter && !deps.limiter.take(user.id)) return fail(429, "Too fast. Wait a minute and try again.");
    const body = req.body !== null && typeof req.body === "object" ? req.body : {};
    return await ACTIONS[action]({ user, body, deps });
  } catch (error) {
    console.error(`islands ${action}`, error);
    return fail(500, "Something went wrong, try again.");
  }
}
