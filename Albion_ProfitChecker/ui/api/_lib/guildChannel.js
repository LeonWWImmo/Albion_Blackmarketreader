// /api/islands/channel*: the private channel of a guild island on our Discord (discordChannels.js makes
// it and lets people in; here is what the site shows and does).
//   GET  channel        ?region: the channel with its code, for everybody on the guild island
//   POST channel-code   { region }: the leader's one-time code that makes it
//   POST channel-renew  { region }: a new code, the old one stops working (leader, officers)
//   POST channel-link   { region }: a member's one-time code that says who they are on Discord, and lets them in
//   POST channel-unlink { region }: forgets it again
//   POST channel-leave  { region }: deletes it (leader)
// deps { store (remindersStore.js), islands (islandsStore.js), userFromToken, now, discord | null,
//        lobby?, live?, testers?, limiter? }. Regears are posted by regearDo.js.
import { deleteChannel, newCode, showCode } from "./discordChannels.js";
import { CODE_MS, channelUrl, discordOffer } from "./reminders.js";
import { isRegionId } from "./regions.js";

const fail = (status, error) => ({ status, body: { error }, maxAge: 0 });
const ok = (body) => ({ status: 200, body, maxAge: 0 });
const isLead = (role) => role === "leader" || role === "officer";
const LEAD_ONLY = "Only leaders and officers can do this.";
const LEADER_ONLY = "Only the leader can do this.";
const GONE = "This channel was deleted on Discord. The leader can make a new one.";

/** Deletes a guild's channel on Discord and from the books. */
export async function closeGuildChannel(guildId, { store, discord }) {
  const channel = await store.findGuildChannel({ guild_id: guildId });
  if (!channel) return;
  if (!discord) throw new Error("Discord can't be reached from here");
  await deleteChannel(discord, channel.channel_id);
  await store.removeGuildChannel(channel.channel_id);
}

const ACTIONS = {
  async channel({ user, channel, deps }) {
    // undefined: links are not possible yet, everybody gets in with the guild's code
    const link = await deps.store.findLink({ user_id: user.id });
    return ok({ ...(link !== undefined && { linked: !!link }), channel: channel && { name: channel.name, url: channelUrl(channel.channel_id, deps.place), code: showCode(channel.code) }, ...discordOffer(user, deps) });
  },

  async "channel-code"({ user, guild, me, channel, deps }) {
    if (me.role !== "leader") return fail(403, LEADER_ONLY);
    if (channel) return fail(409, "Your guild has a channel already.");
    if (!discordOffer(user, deps).discord) return fail(503, "Discord channels are not open yet.");
    const code = newCode();
    const until = deps.now().getTime() + CODE_MS;
    await deps.store.saveGuildCode({ guild_id: guild.id, name: guild.name, code, expires_at: new Date(until).toISOString() });
    return ok({ code: showCode(code), until });
  },

  async "channel-renew"(ctx) {
    const { guild, me, channel, deps } = ctx;
    if (!isLead(me.role)) return fail(403, LEAD_ONLY);
    if (!channel) return fail(404, GONE);
    const code = newCode();
    await deps.store.setGuildCode(guild.id, code);
    return ACTIONS.channel({ ...ctx, channel: { ...channel, code } });
  },

  /** The member's own code: with it the bot knows them, and they get into the channel. */
  async "channel-link"({ user, guild, deps }) {
    if (!discordOffer(user, deps).discord) return fail(503, "Discord channels are not open yet.");
    const code = newCode();
    const until = deps.now().getTime() + CODE_MS;
    await deps.store.saveLinkCode({ user_id: user.id, code, guild_id: guild.id, expires_at: new Date(until).toISOString() });
    return ok({ code: showCode(code), until });
  },

  async "channel-unlink"(ctx) {
    await ctx.deps.store.removeLink(ctx.user.id);
    return ACTIONS.channel(ctx);
  },

  async "channel-leave"(ctx) {
    const { guild, me, channel, deps } = ctx;
    if (me.role !== "leader") return fail(403, LEADER_ONLY);
    if (channel && !deps.discord) return fail(503, "Discord can't be reached from here right now.");
    await closeGuildChannel(guild.id, deps);
    return ACTIONS.channel({ ...ctx, channel: null });
  }
};

export const isChannelAction = (action) => Object.hasOwn(ACTIONS, action);

export async function handleGuildChannel(action, req, deps) {
  try {
    if (!deps.store || !deps.islands) return fail(503, "Discord channels are not available right now.");
    if (!isChannelAction(action)) return fail(404, "unknown action");
    const method = action === "channel" ? "GET" : "POST";
    if (req.method !== method) return fail(405, `${method} only`);
    const user = req.token ? await deps.userFromToken(req.token) : null;
    if (!user) return fail(401, "Sign in to use your guild's channel.");
    if (method === "POST" && deps.limiter && !deps.limiter.take(user.id)) return fail(429, "Too fast. Wait a minute and try again.");
    const body = req.body !== null && typeof req.body === "object" ? req.body : {};
    const { region } = method === "GET" ? (req.query ?? {}) : body;
    if (!isRegionId(region)) return fail(400, "Unknown server.");
    const found = await deps.islands.guildOf(user.id, region);
    if (!found) return fail(404, "You are not on a guild island any more.");
    const me = found.members.find((m) => m.user_id === user.id);
    const channel = await deps.store.findGuildChannel({ guild_id: found.guild.id });
    return await ACTIONS[action]({ user, region, body, guild: found.guild, me, channel, deps });
  } catch (error) {
    console.error(`islands ${action}`, error);
    return fail(500, "Something went wrong, try again.");
  }
}
