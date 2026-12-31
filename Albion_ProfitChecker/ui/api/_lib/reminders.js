// /api/islands/remind*: messages when something on a player's islands is ready, to their browsers
// (webPush.js) and their private channel on our Discord (discordChannels.js), page open or not. The
// browser works out when what is ready and sends the list after every change of the plan.
//   GET  remind         what is connected, for the Reminders tab
//   POST remind-save    { region, discord, made: "<page>:<number>", due: [{ at, city, who, what, img, again }] }
//   POST remind-device  a browser's push subscription; { endpoint, off: true } takes it out
//   POST remind-code    a one-time code for the button on Discord
//   POST remind-test    a test message to everything that is connected
//   POST remind-leave   deletes the Discord channel
//   GET  remind-run     Vercel Cron (CRON_SECRET), every 5 minutes: sends what is due
// deps { store (remindersStore.js), userFromToken, now, cronSecret, keys (webPush.js pushKeys) | null,
//        discord (discordApi.js) | null, lobby?, testers? (account ids that may use Discord before it
//        is open to everyone), push?, post?, limiter? }
import { CHANNELS_LIVE, GUILD, INVITE, LOBBY, deleteChannel, newCode, showCode } from "./discordChannels.js";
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
export const CODE_MS = 15 * 60_000;
const DUE_MAX = 300;
const WHAT_MAX = 16;
const FAR_MS = 60 * 86_400_000;
const DEVICES_MAX = 10;
const RUN_MAX = 500;
const AT_ONCE = 10;
/** A message nobody could be reached with is tried again this long. */
const RETRY_MS = 3600_000;
const LINES_MAX = 12;
const SAVE_TRIES = 4;
const MADE = /^[a-z0-9]{1,16}:\d{1,9}$/;

const fail = (status, error) => ({ status, body: { error }, maxAge: 0 });
const ok = (body) => ({ status: 200, body, maxAge: 0 });
/** A short text without line breaks, Discord's formatting or mentions. */
// eslint-disable-next-line no-control-regex
export const plain = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e*_`~|<>@#[\]\\]/g, "").trim().slice(0, max) : "");

const same = (a, b) => a.at === b.at && a.city === b.city && a.who === b.who;
/**
 * The list from the browser with only what is known and still to come, soonest first. What is past
 * stays only when it is on the stored list too (`waiting`), with its mark `out` once the job took it.
 */
export function readDue(list, now, waiting = []) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, DUE_MAX)
    .flatMap((x) => {
      const at = Math.round(Number(x?.at));
      const what = Array.isArray(x?.what) ? x.what.slice(0, WHAT_MAX).map((w) => plain(w, 60)).filter(Boolean) : [];
      const who = plain(x?.who, 24);
      if (!(at < now + FAR_MS) || !CITY_NAMES.includes(x.city) || !what.length) return [];
      const stored = at <= now && waiting.find((w) => same(w, { at, city: x.city, who }));
      if (at <= now && !stored) return [];
      const again = Math.min(AGAIN_MAX, Math.floor(Number(x.again)));
      return [{ at, city: x.city, who, what, ...(ITEM.test(x.img) && { img: x.img }), ...(again > 0 && { again }), ...(stored?.out && { out: true }) }];
    })
    .sort((a, b) => a.at - b.at);
}
/** A new time for a row, always another one than it had. */
const later = (row, now) => new Date(Math.max(now, Date.parse(row.updated_at) + 1)).toISOString();
const nextAt = (due) => {
  const next = due.find((e) => !e.out);
  return next ? new Date(next.at).toISOString() : null;
};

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
      if (result === "gone") await store.removeDevice(device.endpoint, userId).catch(() => {}); // the next message tries again
      return result;
    }),
    ...(channel
      ? [
          (async () => {
            const result = await post(channel.webhook_url, discordMessage(channel.discord_id));
            if (result === "gone") await store.removeChannel(channel.channel_id).catch(() => {});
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
    const events = row.due.filter((e) => e.at <= now && !e.out);
    const rest = row.due.filter((e) => e.at > now);
    // marked before it is sent: two runs at once never ping twice. The mark goes with the next message
    const claimed = { ...row, due: [...events.map((e) => ({ ...e, out: true })), ...rest], updated_at: later(row, now) };
    if (!(await store.changeReminder(row, { due: claimed.due, next_at: nextAt(rest), updated_at: claimed.updated_at }))) return;
    if (!events.length) return;
    const got = await deliver(row.user_id, { message: readyPush(events), discordMessage: row.to_discord && ((id) => readyMessage(events, row.region, id)) }, deps).catch((error) => {
      console.error("reminder not sent", error);
      return { ok: 0, failed: 1 }; // nobody was reached yet: it goes back on the list
    });
    result.sent += got.ok;
    result.failed += got.failed;
    const again = got.ok ? [] : events.filter((e) => now - e.at < RETRY_MS);
    if (got.failed && again.length) await putBack(claimed, again);
  }
  /** What reached nobody is sent again, unless the player harvested it meanwhile: then their new list is without it. */
  async function putBack(row, events) {
    for (let tries = 0; row && tries < SAVE_TRIES; tries++) {
      const failed = (e) => e.out && events.some((x) => same(x, e));
      if (!row.due.some(failed)) return;
      const due = row.due.map((e) => (failed(e) ? { ...e, out: undefined } : e));
      if (await store.changeReminder(row, { due, next_at: nextAt(due), updated_at: later(row, now) })) return;
      row = await store.getReminder(row.user_id, row.region);
    }
  }
}

/** What the site needs to offer Discord: whether this player can use it already, and the ways there. */
export const discordOffer = (user, { discord, place, lobby = place?.lobby ?? LOBBY, live = CHANNELS_LIVE, testers = [] }) => ({
  ...(discord && lobby && (live || testers.includes(user.id)) ? { discord: true } : { discord: false, soon: !live }),
  invite: place?.invite ?? INVITE,
  lobby: lobby && channelUrl(lobby, place)
});
export const channelUrl = (id, place) => `https://discord.com/channels/${place?.guild ?? GUILD}/${id}`;

const ACTIONS = {
  async remind({ user, deps }) {
    const { store, keys } = deps;
    const [channel, devices] = await Promise.all([store.findChannel({ user_id: user.id }), store.listDevices(user.id)]);
    return ok({
      channel: channel && { name: channel.name, url: channelUrl(channel.channel_id, deps.place) },
      devices: devices.length,
      pushKey: keys?.publicKey ?? null,
      ...discordOffer(user, deps)
    });
  },

  async "remind-save"({ user, body, deps }) {
    if (!isRegionId(body.region)) return fail(400, "Unknown server.");
    const { store } = deps;
    const made = MADE.test(body.made) ? body.made : "";
    const [page, number] = made.split(":");
    for (let tries = 0; tries < SAVE_TRIES; tries++) {
      const now = deps.now().getTime();
      const old = await store.getReminder(user.id, body.region);
      const [oldPage, oldNumber] = (old?.made ?? "").split(":");
      if (made && page === oldPage && +number < +oldNumber) return ok({ due: old.due.length }); // the page's newer list was faster
      const due = readDue(body.due, now, old?.due);
      const row = { made, to_discord: body.discord !== false, due, next_at: nextAt(due), updated_at: old ? later(old, now) : new Date(now).toISOString() };
      if (!old) await store.saveReminder({ user_id: user.id, region: body.region, ...row });
      // the job took something out, or another list came in: look again
      else if (!(await store.changeReminder(old, row))) continue;
      return ok({ due: due.filter((e) => !e.out).length });
    }
    return fail(503, "Try again in a moment.");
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
    return ok({ code: showCode(code), until });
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
