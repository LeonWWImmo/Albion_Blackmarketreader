// A player's own private channel on our Discord: the button in the public channel asks for the
// one-time code from the site, makes the channel and links it to the account (player_channels).
// Reminders and price alerts arrive there through the channel's webhook. Its owner lets friends in
// with /invite, takes them out with /uninvite and removes it with /close. Everybody on the server
// team (administrators) sees every channel, which Discord does not let us change: the site says so.
export const GUILD = "1459317201776677174";
export const INVITE = "https://discord.gg/HF2Ctg73m5";
/** The channel with the button (tools/discord/channelsetup.mjs), hidden until it is opened there and with CHANNELS_LIVE. */
export const LOBBY = "1587197292270854227";
/** false: only administrators (on Discord) and the test accounts (on the site) can use it. */
export const CHANNELS_LIVE = false;

const BOT_ROLE = "1566807491222839437";
const SITE = "https://blackmarketreader.com";
const CATEGORY = "🔔 MY CHANNELS";
/** Discord allows 50 channels in a category and 500 on a server; the rest stays free for our own. */
const PER_CATEGORY = 50;
const SERVER_MAX = 480;
const UNKNOWN_CHANNEL = 10003;

const EPHEMERAL = 1 << 6;
const VIEW = 1n << 10n;
const TALK = String(VIEW | (1n << 11n) | (1n << 16n)); // see it, write, read what was written before
const TEXT = 0;
const CATEGORY_TYPE = 4;
const ROLE = 0;
const MEMBER = 1;

const NO_PINGS = { parse: [] };
const PLAYER = [{ type: 6, name: "player", description: "Who?", required: true }];
/** Registered by tools/discord/channelsetup.mjs, for administrators only until it is open to everyone. */
export const CHANNEL_COMMANDS = [
  { name: "invite", description: "Let a friend into your private channel", type: 1, options: PLAYER },
  { name: "uninvite", description: "Take somebody out of your private channel", type: 1, options: PLAYER },
  { name: "close", description: "Delete your private channel and stop its pings", type: 1 }
];

const row = (...components) => ({ type: 1, components });
const button = (custom_id, label, style) => ({ type: 2, custom_id, label, style });
const say = (content, ...components) => ({ type: 4, data: { content, components, flags: EPHEMERAL, allowed_mentions: NO_PINGS } });

/** The message with the button in the public channel. */
export const lobbyMessage = () => ({
  content: [
    "## 🔔  Your own channel",
    "Get pinged when something on your islands is ready or an item hits your price. The channel is private: only you, the friends you invite and the server team see it.",
    `**1.** Open [Islands](<${SITE}/islands?reminders>), go to Messages, click Discord and copy your code.`,
    "**2.** Click the button below and paste it. That's all."
  ].join("\n"),
  components: [row(button("channel:new", "Create my channel", 1))],
  allowed_mentions: NO_PINGS
});

const askCode = () => ({
  type: 9,
  data: {
    custom_id: "channel:code",
    title: "Create my channel",
    components: [row({ type: 4, custom_id: "code", label: "Your code from the Reminders tab", style: 1, min_length: 8, max_length: 12, placeholder: "ABCD-2345", required: true })]
  }
});

/** "abcd 2345" -> "ABCD2345": how codes are stored. */
export const plainCode = (text) => String(text ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

const channelName = (user) => {
  const name = String(user.username ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60);
  return `🔔-${name || "my-channel"}`;
};

/** The category for one more channel: the first with room, else a new one. */
async function categoryFor(discord, channels) {
  const mine = channels.filter((c) => c.type === CATEGORY_TYPE && c.name.startsWith(CATEGORY));
  const free = mine.find((cat) => channels.filter((c) => c.parent_id === cat.id).length < PER_CATEGORY);
  if (free) return free.id;
  const made = await discord("POST", `/guilds/${GUILD}/channels`, {
    name: mine.length ? `${CATEGORY} ${mine.length + 1}` : CATEGORY,
    type: CATEGORY_TYPE,
    permission_overwrites: [{ id: GUILD, type: ROLE, allow: "0", deny: String(VIEW) }, { id: BOT_ROLE, type: ROLE, allow: TALK, deny: "0" }]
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

/** Makes the channel for a code. Answers with the text the player reads. */
export async function createChannel(code, user, { store, discord, now }) {
  const found = await store.findCode(plainCode(code));
  if (!found || Date.parse(found.expires_at) <= now().getTime()) return "This code is not valid any more. Get a new one in the Reminders tab on the site.";
  const old = (await store.findChannel({ discord_id: user.id })) ?? (await store.findChannel({ user_id: found.user_id }));
  if (old) return old.discord_id === user.id ? `You have a channel already: <#${old.channel_id}>. Use /close there first to start over.` : "This site account has a channel already. Disconnect it in the Reminders tab first.";
  const channels = await discord("GET", `/guilds/${GUILD}/channels`);
  if (channels.length >= SERVER_MAX) return "All channels are taken right now. Tell us in the support channel and we make room.";
  const channel = await discord("POST", `/guilds/${GUILD}/channels`, {
    name: channelName(user),
    type: TEXT,
    parent_id: await categoryFor(discord, channels),
    topic: "Your reminders and price alerts. /invite lets a friend in, /uninvite takes them out, /close deletes this channel.",
    permission_overwrites: [
      { id: GUILD, type: ROLE, allow: "0", deny: String(VIEW) },
      { id: BOT_ROLE, type: ROLE, allow: TALK, deny: "0" },
      { id: user.id, type: MEMBER, allow: TALK, deny: "0" }
    ]
  });
  try {
    const hook = await discord("POST", `/channels/${channel.id}/webhooks`, { name: "Blackmarket Reader" });
    const added = await store.addChannel({
      user_id: found.user_id,
      discord_id: user.id,
      channel_id: channel.id,
      webhook_url: `https://discord.com/api/webhooks/${hook.id}/${hook.token}`,
      name: channel.name ?? channelName(user)
    });
    if (!added) throw new Error("this player has a channel already");
  } catch (error) {
    await deleteChannel(discord, channel.id).catch(() => {});
    throw error;
  }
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

async function letIn(interaction, channel, { discord }) {
  const id = interaction.data.options?.find((o) => o.name === "player")?.value;
  const { users, members } = interaction.data.resolved ?? {};
  if (!users?.[id]) return say("Pick a player.");
  if (interaction.data.name === "uninvite") {
    if (id === channel.discord_id) return say("This is your own channel. /close deletes it.");
    await discord("DELETE", `/channels/${channel.channel_id}/permissions/${id}`).catch((error) => {
      if (error.status !== 404) throw error;
    });
    return say(`<@${id}> can no longer see this channel.`);
  }
  if (users[id].bot) return say("Bots can't be invited.");
  if (!members?.[id]) return say(`<@${id}> is not on this server yet. Send them ${INVITE}, then invite them again.`);
  if (id === channel.discord_id) return say("You are in already.");
  await discord("PUT", `/channels/${channel.channel_id}/permissions/${id}`, { type: MEMBER, allow: TALK, deny: "0" });
  // seen by everyone in the channel, and the friend finds it through the ping
  return { type: 4, data: { content: `<@${id}> was invited to this channel.`, allowed_mentions: { users: [id] } } };
}

/** The answer to a button, form or command of this file, or null when it was sent already. deps: { store, discord, now } */
export async function handleChannelInteraction(interaction, deps) {
  const { store, discord } = deps;
  const { user } = interaction.member;
  const id = interaction.data.custom_id;
  if (id === "channel:new") {
    const old = await store.findChannel({ discord_id: user.id });
    return old ? say(`You have a channel already: <#${old.channel_id}>`) : askCode();
  }
  if (id === "channel:code") {
    const code = interaction.data.components?.[0]?.components?.[0]?.value;
    return answerLater(interaction, discord, () => createChannel(code, user, deps));
  }
  const channel = await store.findChannel({ channel_id: interaction.channel_id });
  if (!channel || channel.discord_id !== user.id) return say(channel ? "Only the owner of this channel can do that." : "Use this in your own private channel.");
  if (id === "channel:close") {
    await deleteChannel(discord, channel.channel_id); // first: when Discord fails, /close still works
    await store.removeChannel(channel.channel_id);
    return say("Your channel is deleted.");
  }
  if (interaction.data.name === "close") return say("Delete this channel with everything in it? Your reminders and price alerts stop coming to Discord.", row(button("channel:close", "Delete it", 4)));
  return letIn(interaction, channel, deps);
}
