// Private channels on our Discord, made with codes from the site that go into the form behind the
// buttons of the public channel:
// - a player's own (player_channels): reminders and price alerts arrive there through its webhook.
// - a guild island's (guild_channels, api/_lib/guildChannel.js): its leader makes it with a one-time
//   code; the channel then has a code of its own that lets the guild in, as often as it is used,
//   until the leader or an officer makes a new one on the site. Regears are posted there.
// The owner lets people in with /invite, takes them out with /uninvite (out of a guild's channel for
// good: the code does not work for them any more) and removes the channel with /close. The server team
// (administrators) sees every channel, which Discord does not let us change: the site says so.
import { randomInt } from "node:crypto";
import { EPHEMERAL, NO_PINGS, askCode, button, row, say } from "./discordBits.js";

export const GUILD = "1459317201776677174";
/** The Discord server and the bot's role on it; a test bot on a server of its own brings others (deps.place). */
const LIVE = { guild: GUILD, bot: "1566807491222839437" };
export const INVITE = "https://discord.gg/HF2Ctg73m5";
/** The channel with the button (tools/discord/channelsetup.mjs), hidden until it is opened there and with CHANNELS_LIVE. */
export const LOBBY = "1587197292270854227";
/** false: only administrators (on Discord) and the test accounts (on the site) can use it. */
export const CHANNELS_LIVE = false;

const SITE = "https://blackmarketreader.com";
const CATEGORY = "🔔 MY CHANNELS";
const GUILD_CATEGORY = "🛡️ GUILD CHANNELS";
/** Discord allows 50 channels in a category and 500 on a server; the rest stays free for our own. */
const PER_CATEGORY = 50;
const SERVER_MAX = 480;
const UNKNOWN_CHANNEL = 10003;
/** Discord's limit of people and roles with their own rights in one channel. */
const OVERWRITES_MAX = 1000;
/** Codes: no letters or digits that look alike. */
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const VIEW = 1n << 10n;
const TALK = String(VIEW | (1n << 11n) | (1n << 16n)); // see it, write, read what was written before
const TEXT = 0;
const CATEGORY_TYPE = 4;
const ROLE = 0;
const MEMBER = 1;

const PLAYER = [{ type: 6, name: "player", description: "Who?", required: true }];
/** Registered by tools/discord/channelsetup.mjs, for administrators only until it is open to everyone. */
export const CHANNEL_COMMANDS = [
  { name: "invite", description: "Let somebody into your channel", type: 1, options: PLAYER },
  { name: "uninvite", description: "Take somebody out of your channel", type: 1, options: PLAYER },
  { name: "close", description: "Delete your channel and stop its pings", type: 1 },
  { name: "regear", description: "Ask your guild for a regear", type: 1 },
  { name: "guild", description: "How your guild stands: regears, craft and buy, loot, what is yours", type: 1 },
  { name: "needs", description: "What your guild is missing, and take care of something", type: 1 },
  { name: "loot", description: "What you get from your guild's loot splits", type: 1 }
];
const ASK_REGEAR = row(button("regear:ask", "Ask for a regear", 1), button("guild:overview", "How we stand", 2), button("guild:needs", "What is missing", 2));

/** The message with the buttons in the public channel. */
export const lobbyMessage = () => ({
  content: [
    "## 🔔  Your own channel",
    "Get pinged when something on your islands is ready or an item hits your price. The channel is private: only you, the friends you invite and the server team see it.",
    `**1.** Open [Islands](<${SITE}/islands?reminders>), go to Messages, click Discord and copy your code.`,
    "**2.** Click **Create my channel** and paste it. That's all.",
    "## 🛡️  A channel for your guild",
    "A private channel for your whole guild: its regears, what to craft and buy, and its loot splits.",
    "**Got a code from your guild?** Click **Enter a guild code** and paste it: you are in.",
    `**Leading a guild?** Open your guild island on [Islands](<${SITE}/islands?guild>), click Discord channel, and paste the code from there the same way.`
  ].join("\n"),
  components: [row(button("channel:new", "Create my channel", 1), button("channel:guild", "Enter a guild code", 2))],
  allowed_mentions: NO_PINGS
});

/** "abcd 2345" -> "ABCD2345": how codes are stored. */
export const plainCode = (text) => String(text ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const newCode = () => Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
/** "ABCD2345" -> "ABCD-2345": how players see them. */
export const showCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

const channelName = (user) => {
  const name = String(user.username ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60);
  return `🔔-${name || "my-channel"}`;
};
const guildChannelName = (guild) => {
  const name = guild.toLowerCase().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 60);
  return `🛡️-${name || "guild"}`;
};

/** The category for one more channel: the first with room, else a new one. */
async function categoryFor(discord, channels, title, place) {
  const mine = channels.filter((c) => c.type === CATEGORY_TYPE && c.name.startsWith(title));
  const free = mine.find((cat) => channels.filter((c) => c.parent_id === cat.id).length < PER_CATEGORY);
  if (free) return free.id;
  const made = await discord("POST", `/guilds/${place.guild}/channels`, {
    name: mine.length ? `${title} ${mine.length + 1}` : title,
    type: CATEGORY_TYPE,
    permission_overwrites: [{ id: place.guild, type: ROLE, allow: "0", deny: String(VIEW) }, { id: place.bot, type: ROLE, allow: TALK, deny: "0" }]
  });
  return made.id;
}

/** Deletes a channel; one that is gone already counts as deleted. */
export async function deleteChannel(discord, channelId) {
  try {
    await discord("DELETE", `/channels/${channelId}`);
  } catch (error) {
    if (error.code !== UNKNOWN_CHANNEL) throw error;
  }
}

/** Makes a channel only `ownerId` sees, with its webhook. `keep` puts it in the books; when that fails the channel goes again. */
async function openChannel({ discord, place = LIVE }, { category, name, topic, ownerId }, keep) {
  const channels = await discord("GET", `/guilds/${place.guild}/channels`);
  if (channels.length >= SERVER_MAX) return null;
  const channel = await discord("POST", `/guilds/${place.guild}/channels`, {
    name,
    type: TEXT,
    parent_id: await categoryFor(discord, channels, category, place),
    topic,
    permission_overwrites: [
      { id: place.guild, type: ROLE, allow: "0", deny: String(VIEW) },
      { id: place.bot, type: ROLE, allow: TALK, deny: "0" },
      { id: ownerId, type: MEMBER, allow: TALK, deny: "0" }
    ]
  });
  try {
    const hook = await discord("POST", `/channels/${channel.id}/webhooks`, { name: "Blackmarket Reader" });
    if (!(await keep({ channel_id: channel.id, webhook_url: `https://discord.com/api/webhooks/${hook.id}/${hook.token}`, name: channel.name ?? name }))) throw new Error("there is a channel already");
  } catch (error) {
    await deleteChannel(discord, channel.id).catch(() => {});
    throw error;
  }
  return channel;
}
const FULL = "All channels are taken right now. Tell us in the support channel and we make room.";
const over = (found, now) => Date.parse(found.expires_at) <= now().getTime();

/** What a code from the site does: a channel for the player, one for a guild, or the way into a guild's. Answers with the text the player reads. */
async function useCode(text, user, deps) {
  const { store, now } = deps;
  const code = plainCode(text);
  const own = await store.findCode(code);
  if (own && !over(own, now)) return createChannel(own, user, deps);
  const guild = await store.findGuildCode(code);
  if (guild && !over(guild, now)) return createGuildChannel(guild, user, deps);
  const link = await store.findLinkCode(code);
  if (link && !over(link, now)) return knowMember(link, user, deps);
  const channel = await store.findGuildChannel({ code });
  if (channel) return joinGuild(channel, user, deps);
  return "This code is not valid any more. Get a new one on the site, or from your guild.";
}

/** A member's own code: from now on the bot knows who they are, and they get into their guild's channel. */
async function knowMember(link, user, deps) {
  const { store } = deps;
  await store.saveLink(link.user_id, user.id);
  const channel = link.guild_id && (await store.findGuildChannel({ guild_id: link.guild_id }));
  return `We know you now: you are called here when your regear is ready.${channel ? ` ${await joinGuild(channel, user, deps)}` : ""}`;
}

async function createChannel(found, user, deps) {
  const { store, discord } = deps;
  const old = (await store.findChannel({ discord_id: user.id })) ?? (await store.findChannel({ user_id: found.user_id }));
  if (old) return old.discord_id === user.id ? `You have a channel already: <#${old.channel_id}>. Use /close there first to start over.` : "This site account has a channel already. Disconnect it in the Reminders tab first.";
  const channel = await openChannel(
    deps,
    { category: CATEGORY, name: channelName(user), topic: "Your reminders and price alerts. /invite lets a friend in, /uninvite takes them out, /close deletes this channel.", ownerId: user.id },
    (made) => store.addChannel({ user_id: found.user_id, discord_id: user.id, ...made })
  );
  if (!channel) return FULL;
  // linked now: a greeting that fails must not undo it
  await store.removeCode(found.user_id).catch(() => {});
  await discord("POST", `/channels/${channel.id}/messages`, {
    content: [
      `## Welcome, <@${user.id}>`,
      "Your islands ping you here when something is ready, and your price alerts from the site arrive here too.",
      "- **/invite** lets a friend in, **/uninvite** takes them out",
      "- **/close** deletes this channel",
      `-# Private: only you, the people you invite and the server team see it. Settings: <${SITE}/islands>, the bell.`
    ].join("\n"),
    allowed_mentions: { users: [user.id] }
  }).catch(() => {});
  return `Your channel is ready: <#${channel.id}>`;
}

async function createGuildChannel(found, user, deps) {
  const { store, discord, islands } = deps;
  const old = await store.findGuildChannel({ guild_id: found.guild_id });
  if (old) return "Your guild has a channel already. Its code is on the guild island on the site.";
  const code = newCode();
  const channel = await openChannel(
    deps,
    { category: GUILD_CATEGORY, name: guildChannelName(found.name), topic: "Your guild's channel. The code on the guild island lets people in, /uninvite takes them out.", ownerId: user.id },
    (made) => store.addGuildChannel({ guild_id: found.guild_id, owner_discord: user.id, code, ...made })
  );
  if (!channel) return FULL;
  await store.removeGuildCode(found.guild_id).catch(() => {});
  // only the leader gets this code
  const leader = (await islands?.guildById(found.guild_id).catch(() => null))?.members.find((m) => m.role === "leader");
  if (leader) await store.saveLink(leader.user_id, user.id).catch(() => {});
  await discord("POST", `/channels/${channel.id}/messages`, {
    content: [
      `## Your guild's channel is ready, <@${user.id}>`,
      `**Let your guild in:** copy the ready-made invitation from your guild island on the site and send it to them: <${SITE}/islands?guild>`,
      "**Regears:** a member asks with the button below, you decide right here, and they are called when it lies in the chest.",
      "**Loot splits:** everybody who gets something is called, and sees their own part with one click.",
      "- **/guild** shows how you stand and what is yours",
      "- **/needs** shows what is missing, take something right there",
      "- **/loot** shows what you still get from loot splits",
      "- **/regear** asks for a regear, any time",
      "- **/invite** lets one person in without the code",
      "- **/uninvite** takes somebody out, the code does not work for them any more",
      "- **/close** deletes this channel",
      "-# Private: only the people you let in and the server team see it."
    ].join("\n"),
    components: [ASK_REGEAR],
    allowed_mentions: { users: [user.id] }
  }).catch(() => {});
  return `Your guild's channel is ready: <#${channel.id}>`;
}

/** Lets somebody with the guild's code in, unless the owner took them out before. */
async function joinGuild(channel, user, { store, discord }) {
  let now;
  try {
    now = await discord("GET", `/channels/${channel.channel_id}`);
  } catch (error) {
    if (error.code !== UNKNOWN_CHANNEL) throw error;
    await store.removeGuildChannel(channel.channel_id);
    return "This channel does not exist any more. Your guild leader can make a new one.";
  }
  const rights = now.permission_overwrites ?? [];
  const mine = rights.find((o) => o.id === user.id);
  if (mine && BigInt(mine.deny) & VIEW) return "You were taken out of this channel. Only its owner can let you in again, with /invite.";
  if (mine && BigInt(mine.allow) & VIEW) return `You are in already: <#${channel.channel_id}>`;
  if (rights.length >= OVERWRITES_MAX) return "This channel is full.";
  await discord("PUT", `/channels/${channel.channel_id}/permissions/${user.id}`, { type: MEMBER, allow: TALK, deny: "0" });
  await discord("POST", `/channels/${channel.channel_id}/messages`, { content: `<@${user.id}> joined.`, components: [ASK_REGEAR], allowed_mentions: { users: [user.id] } }).catch(() => {});
  return `You are in: <#${channel.channel_id}>`;
}

/**
 * Tells Discord that the answer takes longer than its 3 seconds, works, then puts the answer in.
 * Returns null: the request itself is answered already.
 */
async function answerLater(interaction, discord, work) {
  await discord("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, { type: 5, data: { flags: EPHEMERAL } });
  const content = await work().catch((error) => {
    console.error("player channel failed", error);
    return "Something went wrong, please try again in a minute.";
  });
  await discord("PATCH", `/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, { content, components: [], allowed_mentions: NO_PINGS });
  return null;
}

/** /invite and /uninvite. `owner`: the Discord account the channel belongs to. */
async function letIn(interaction, { channel_id: channelId, owner, guild }, { discord }) {
  const id = interaction.data.options?.find((o) => o.name === "player")?.value;
  const { users, members } = interaction.data.resolved ?? {};
  if (!users?.[id]) return say("Pick a player.");
  if (interaction.data.name === "uninvite") {
    if (id === owner) return say("This is your own channel. /close deletes it.");
    if (guild) {
      // shut out by name: they still know the code
      await discord("PUT", `/channels/${channelId}/permissions/${id}`, { type: MEMBER, allow: "0", deny: String(VIEW) });
      return say(`<@${id}> can no longer see this channel, also not with the code. /invite lets them in again.`);
    }
    await discord("DELETE", `/channels/${channelId}/permissions/${id}`).catch((error) => {
      if (error.status !== 404) throw error;
    });
    return say(`<@${id}> can no longer see this channel.`);
  }
  if (users[id].bot) return say("Bots can't be invited.");
  if (!members?.[id]) return say(`<@${id}> is not on this server yet. Send them ${INVITE}, then invite them again.`);
  if (id === owner) return say("You are in already.");
  await discord("PUT", `/channels/${channelId}/permissions/${id}`, { type: MEMBER, allow: TALK, deny: "0" });
  // seen by everyone in the channel, and the friend finds it through the ping
  return { type: 4, data: { content: `<@${id}> was invited to this channel.`, allowed_mentions: { users: [id] } } };
}

/** The answer to a button, form or command of this file, or null when it was sent already. deps: { store, discord, now, islands?, place? } */
export async function handleChannelInteraction(interaction, deps) {
  const { store, discord } = deps;
  const { user } = interaction.member;
  const id = interaction.data.custom_id;
  if (id === "channel:new") {
    const old = await store.findChannel({ discord_id: user.id });
    return old ? say(`You have a channel already: <#${old.channel_id}>`) : askCode("Create my channel", "Your code from the Reminders tab");
  }
  if (id === "channel:guild") return askCode("Enter a guild code", "The code of your guild");
  if (id === "channel:code") {
    const code = interaction.data.components?.[0]?.components?.[0]?.value;
    return answerLater(interaction, discord, () => useCode(code, user, deps));
  }
  const here = { channel_id: interaction.channel_id };
  const own = await store.findChannel(here);
  const guild = own ? null : await store.findGuildChannel(here);
  if (!own && !guild) return say("Use this in your own private channel or your guild's.");
  const channel = { ...here, guild: !!guild, owner: own ? own.discord_id : guild.owner_discord };
  if (channel.owner !== user.id) return say("Only the owner of this channel can do that.");
  if (id === "channel:close") {
    await deleteChannel(discord, channel.channel_id); // first: when Discord fails, /close still works
    await (guild ? store.removeGuildChannel(channel.channel_id) : store.removeChannel(channel.channel_id));
    return say("Your channel is deleted.");
  }
  if (interaction.data.name === "close") return say(`Delete this channel with everything in it? ${guild ? "It is gone for the whole guild." : "Your reminders and price alerts stop coming to Discord."}`, row(button("channel:close", "Delete it", 4)));
  return letIn(interaction, channel, deps);
}
