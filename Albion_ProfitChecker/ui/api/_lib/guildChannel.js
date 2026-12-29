// /api/islands/channel*: the private channel of a guild island on our Discord (discordChannels.js makes
// it and lets people in; here is what the site shows and does).
//   GET  channel        ?region: the channel with its code, for everybody on the guild island
//   POST channel-code   { region }: the leader's one-time code that makes it
//   POST channel-renew  { region }: a new code, the old one stops working (leader, officers)
//   POST channel-tell   { region, id? }: posts one regear, or all that wait (leader, officers)
//   POST channel-leave  { region }: deletes it (leader)
// deps { store (remindersStore.js), islands (islandsStore.js), userFromToken, now, discord | null,
//        lobby?, live?, testers?, post?, limiter? }
import { deleteChannel, newCode, showCode } from "./discordChannels.js";
import { postWebhook } from "./guildDiscord.js";
import { CODE_MS, channelUrl, discordOffer, plain } from "./reminders.js";
import { isRegionId } from "./regions.js";

const SITE = "https://blackmarketreader.com";
const LINES_MAX = 25;

const fail = (status, error) => ({ status, body: { error }, maxAge: 0 });
const ok = (body) => ({ status: 200, body, maxAge: 0 });
const isLead = (role) => role === "leader" || role === "officer";
const LEAD_ONLY = "Only leaders and officers can do this.";
const LEADER_ONLY = "Only the leader can do this.";
const GONE = "This channel was deleted on Discord. The leader can make a new one.";

/** "Elder's Mace|1" -> "Elder's Mace .1" */
const itemName = (key) => {
  const [name, step] = key.split("|");
  return plain(name, 60) + (+step ? ` .${step}` : "");
};
/** House and chest of a regear by name, or null when its chest is gone. */
function placeOf(doc, { h, j }) {
  const chest = doc.st?.[h]?.chests?.[j];
  if (!chest) return null;
  return `${h === "bank" ? "Bank" : plain(doc.farm?.[+h.slice(4)]?.n, 24) || "House"}, chest "${plain(chest.n, 24)}"`;
}
const missing = (r) => r.p.filter((p) => !p.h).map((p) => itemName(p.k));

/** The post about one regear, or about all that wait. */
export function regearMessage(guild, region, regears) {
  const doc = guild.data;
  const one = regears.length === 1 ? regears[0] : null;
  const where = (r) => placeOf(doc, r) ?? "ask an officer";
  const line = (r) => `- **${plain(r.w, 24)}** (${plain(r.r, 20)}): ${where(r)}${missing(r).length ? ", not complete yet" : ""}`;
  const rest = regears.length - LINES_MAX;
  const gone = one ? missing(one) : [];
  return {
    username: "Blackmarket Reader",
    avatar_url: `${SITE}/apple-touch-icon.png`,
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: one ? `${plain(one.w, 24)}, your regear is ready` : `${regears.length} regears are ready`,
        color: 0x5cf0c8,
        description: one
          ? [`**Where:** ${where(one)}`, `**Set:** ${one.p.filter((p) => p.h).map((p) => itemName(p.k)).join(", ") || plain(one.r, 20)}`, ...(gone.length ? [`**Still missing:** ${gone.join(", ")}`] : [])].join("\n")
          : regears.slice(0, LINES_MAX).map(line).join("\n") + (rest > 0 ? `\nAnd ${rest} more` : ""),
        footer: { text: `${plain(guild.name, 32)} guild island` }
      }
    ],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: one ? "Show me the way" : "Open the guild island", url: `${SITE}/islands?${one ? `regear=${one.id}` : "guild"}&server=${region}` }] }]
  };
}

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
    return ok({ channel: channel && { name: channel.name, url: channelUrl(channel.channel_id), code: showCode(channel.code) }, ...discordOffer(user, deps) });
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

  async "channel-tell"({ user, region, body, me, channel, deps }) {
    if (!isLead(me.role)) return fail(403, LEAD_ONLY);
    if (!channel) return fail(404, GONE);
    const { guild } = await deps.islands.guildOf(user.id, region, { plan: true });
    const open = (guild.data?.rg ?? []).filter((r) => r.st !== "taken" && (body.id == null || r.id === body.id));
    if (!open.length) return fail(404, body.id == null ? "No regear is waiting." : "This regear is not on the list any more.");
    const result = await (deps.post ?? postWebhook)(channel.webhook_url, regearMessage(guild, region, open));
    if (result === "ok") return ok({ sent: open.length });
    if (result !== "gone") return fail(502, "Discord did not take the message. Try again in a minute.");
    await deps.store.removeGuildChannel(channel.channel_id);
    return fail(410, GONE);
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
