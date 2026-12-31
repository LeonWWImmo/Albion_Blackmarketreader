// /api/islands/<action> (vercel.json rewrites it to /api/islands?action=<action>): the Islands
// tool's server, see api/_lib/islandsApi.js, its reminders (remind*, api/_lib/reminders.js), the
// guild's Discord channel (channel*, api/_lib/guildChannel.js) and its battle trophies (trophies, fighter-*, kills-*, api/_lib/trophies.js).
// Env (Vercel): SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY; CRON_SECRET (remind-run, kills-run),
// VAPID_PRIVATE_KEY (reminders to browsers) and DISCORD_BOT_TOKEN (deleting a channel).
import { sendResult } from "./_lib/aodp.js";
import { discordClient } from "./_lib/discordApi.js";
import { findPlayer, getPlayerFame, getPlayerKillFame, getPlayerTopKills } from "./_lib/gameinfo.js";
import { closeGuildChannel, handleGuildChannel, isChannelAction } from "./_lib/guildChannel.js";
import { userFromToken } from "./_lib/guildStore.js";
import { handleIslands } from "./_lib/islandsApi.js";
import { islandsAsleep } from "./_lib/islandsOpen.js";
import { liveIslandsStore } from "./_lib/islandsStore.js";
import { loadItemList } from "./_lib/itemList.js";
import { loadValues } from "./_lib/itemValue.js";
import { clientAddress, createRateLimiter } from "./_lib/rateLimit.js";
import { handleReminders } from "./_lib/reminders.js";
import { remindRegears } from "./_lib/regearDo.js";
import { regearDeps } from "./_lib/regearDeps.js";
import { reminderStoreOn } from "./_lib/remindersStore.js";
import { handleTrophies, isTrophyAction, trophiesOf } from "./_lib/trophies.js";
import { createValuer } from "./_lib/storedValue.js";
import { trophyStoreOn } from "./_lib/trophiesStore.js";
import { pushKeys } from "./_lib/webPush.js";

const limiter = createRateLimiter({ limit: 90, windowMs: 60_000 });
const writeLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
const remindLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const valueOf = createValuer(loadValues);
const vapid = pushKeys(process.env.VAPID_PRIVATE_KEY);
/** Each try to link a character asks the killboard a few times. */
const fighterLimiter = createRateLimiter({ limit: 8, windowMs: 10 * 60_000 });
/** Looks at a member's deaths: a new answer of the killboard each time. */
const killLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });
const findLimiter = createRateLimiter({ limit: 12, windowMs: 10 * 60_000 });
const testers = String(process.env.PREMIUM_TESTERS ?? "").split(",").map((id) => id.trim());

function readBody(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : raw;
  if (typeof text !== "string") return raw ?? null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The two jobs Vercel starts by itself (vercel.json). */
const JOBS = ["remind-run", "kills-run"];

export default async function handler(req, res) {
  const { action, ...query } = req.query ?? {};
  const name = String(action ?? "");
  // before the launch they do nothing on the live site: nobody is reminded, no killboard is asked, no table is needed
  if (JOBS.includes(name) && islandsAsleep()) return sendResult(res, { status: 200, body: { skipped: "Islands is not open yet" } }, req);
  const live = liveIslandsStore();
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const discord = botToken ? discordClient(botToken) : null;
  const channels = live ? reminderStoreOn(live.db) : null;
  if (name.startsWith("remind")) {
    const answer = await handleReminders(
      name,
      { method: req.method, body: readBody(req.body), token: String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null },
      {
        store: channels,
        userFromToken: (token) => userFromToken(live.db, token),
        now: () => new Date(),
        cronSecret: process.env.CRON_SECRET,
        keys: vapid,
        discord,
        testers,
        limiter: remindLimiter
      }
    );
    return sendResult(res, answer, req);
  }
  if (isChannelAction(name)) {
    const answer = await handleGuildChannel(
      name,
      { method: req.method, query, body: readBody(req.body), token: String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null },
      { store: channels, islands: live?.store ?? null, userFromToken: (token) => userFromToken(live.db, token), now: () => new Date(), discord, testers, limiter: remindLimiter }
    );
    return sendResult(res, answer, req);
  }
  const trophies = live ? trophyStoreOn(live.db) : null;
  if (isTrophyAction(name)) {
    const answer = await handleTrophies(
      name,
      { method: req.method, query, body: readBody(req.body), token: String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null, client: clientAddress(req) },
      { store: trophies, userFromToken: (token) => userFromToken(live.db, token), now: () => new Date(), cronSecret: process.env.CRON_SECRET, findPlayer, playerFame: getPlayerFame, killFame: getPlayerKillFame, noteDays: () => live.store.noteDays(), remindRegears: () => remindRegears({ store: live.store, now: () => new Date(), regear: regearDeps(live.db) }), topKills: getPlayerTopKills, values: loadValues, limiter: fighterLimiter, findLimiter }
    );
    return sendResult(res, answer, req);
  }
  const result = await handleIslands(
    name,
    { method: req.method, query, body: readBody(req.body), token: String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || null, client: clientAddress(req) },
    {
      store: live?.store ?? null,
      userFromToken: (token) => userFromToken(live.db, token),
      now: () => new Date(),
      valueOf,
      trophiesOf: (userId, region) => trophiesOf(trophies, userId, region),
      looksOf: (userIds, region) => trophies.looks(userIds, region),
      itemList: loadItemList,
      closeChannel: (guildId) => closeGuildChannel(guildId, { store: channels, discord }),
      regear: live && regearDeps(live.db),
      killLimiter,
      limiter,
      writeLimiter
    }
  );
  sendResult(res, result, req);
}
