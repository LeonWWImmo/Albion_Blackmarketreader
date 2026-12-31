// The regears in a guild's Discord channel: /regear and "Ask for a regear", the buttons under the messages of
// regearCards.js and their forms. Who presses is known by the code from the site (discord_links); what they may do
// is decided by their role on the guild island, the same way as on the site (regearDo.js).
import { EPHEMERAL, NO_PINGS, askCode } from "./discordBits.js";
import { button, cardMessage, itemText, link, plain, row, silver } from "./regearCards.js";
import { deathsOf, doRegear } from "./regearDo.js";
import { Refused, countOf, freshDoc, isCrafted, missingOf } from "./regears.js";

const SITE = "https://blackmarketreader.com";
const HAND = "hand";
/** What has no name yet on Discord goes here to get one. */
const WHO_BUTTON = button("regear:me", "I have my code", 1);

export const answers = (interaction) => ({
  /** Discord wants an answer within 3 seconds, the killboard may take longer. type 5: a new answer only they see, 6: the message stays as it is. */
  async wait(discord, type) {
    await discord("POST", `/interactions/${interaction.id}/${interaction.token}/callback`, { type, ...(type === 5 && { data: { flags: EPHEMERAL } }) });
  },
  async put(discord, content, components = []) {
    await discord("PATCH", `/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, { content, components, allowed_mentions: NO_PINGS });
  },
  /** Something only they see, next to a message that stays. */
  async whisper(discord, content, components = []) {
    await discord("POST", `/webhooks/${interaction.application_id}/${interaction.token}`, { content, components, flags: EPHEMERAL, allowed_mentions: NO_PINGS });
  }
});
const field = (custom_id, label, more = {}) => row({ type: 4, custom_id, label, style: 1, required: true, max_length: 40, ...more });
const form = (custom_id, title, ...components) => ({ type: 9, data: { custom_id, title, components } });
const valuesOf = (interaction) => Object.fromEntries((interaction.data.components ?? []).flatMap((r) => r.components ?? []).map((c) => [c.custom_id, c.value]));

const whoAreYou = (region) => [
  "**First tell us who you are in the guild.** It takes a minute, once:\n1. Open your guild island on the site and click **Members and invites**\n2. Under Discord channel, copy your code\n3. Come back and click **I have my code**",
  [row(link("Open the guild island", `${SITE}/islands?guild&server=${region}`), WHO_BUTTON)]
];

/** The guild of this channel and who presses: { guild, member }, or what to say instead. */
export async function meet(interaction, { store, islands }) {
  const channel = await store.findGuildChannel({ channel_id: interaction.channel_id });
  if (!channel) return { sorry: ["Use this in your guild's channel."] };
  const [found, me] = await Promise.all([islands.guildById(channel.guild_id, { plan: true }), store.findLink({ discord_id: interaction.member.user.id })]);
  if (!found) return { sorry: ["This guild island does not exist any more."] };
  found.guild.data = { ...freshDoc(), ...found.guild.data };
  const member = me && found.members.find((m) => m.user_id === me.user_id);
  if (me && !member) return { sorry: [`Your account is not on the guild island of ${plain(found.guild.name, 32)}. Join it with the invite link of your guild.`] };
  return member ? { guild: found.guild, member, members: found.members } : { sorry: whoAreYou(found.guild.region) };
}

/** Discord cuts a line of a list at 100 characters. */
export const cut = (text) => (text.length > 100 ? `${text.slice(0, 97)}...` : text);
function deathList({ name, deaths }) {
  const open = deaths.filter((x) => !x.st);
  const options = open.slice(0, 20).map(({ d, p }) => ({
    value: String(d.e),
    label: cut(`${new Date(d.t).toISOString().slice(5, 16).replace("T", " ")} UTC: ${p[0] ? itemText(p[0].k) : "no gear"}`),
    description: cut(`${d.v ? `${silver(d.v)} silver, ` : ""}killed by ${plain(d.by, 24)}${d.bg ? ` (${plain(d.bg, 40)})` : ""}`)
  }));
  options.push({ value: HAND, label: "Another one", description: "With a link to the killboard, or told by hand" });
  const done = deaths.length - open.length;
  const text = !name
    ? "The killboard does not know your character yet. Pick **Another one** and tell it by hand."
    : `${open.length ? `The last deaths of **${plain(name, 24)}**. Which one?` : `No new deaths of **${plain(name, 24)}** on the killboard.`}${done ? `\n-# ${done} more ${done > 1 ? "were" : "was"} asked for already` : ""}\n-# A death shows up there a few minutes after the fight. Is the newest one missing? Try /regear again a little later.`;
  return [text, [row({ type: 3, custom_id: "regear:pick", placeholder: "Pick a death", options })]];
}
const whereForm = (event) =>
  event === HAND
    ? form("regear:where:hand", "Ask for a regear", field("event", "Link to the kill, if you have one", { required: false, max_length: 200, placeholder: "https://albiononline.com/killboard/kill/..." }), field("pl", "Where did it happen?", { placeholder: "Zone or portal" }), field("no", "When, and what did you lose?", { style: 2, required: false, max_length: 200 }))
    : form(`regear:where:${event}`, "Ask for a regear", field("pl", "Where did it happen?", { placeholder: "Zone or portal" }), field("no", "Anything the officers should know?", { style: 2, required: false, max_length: 200 }));

export const isRegearInteraction = (data) => data?.name === "regear" || /^regear:/.test(data?.custom_id ?? "");

/** What was not possible, in words; anything unexpected is logged. */
export const wordsFor = (error) => {
  if (error instanceof Refused) return error.message;
  console.error("regear button failed", error);
  return "Something went wrong, please try again in a minute.";
};

/** The answer to a button, form or command about regears, or null when it was sent already. deps: { store, islands, discord, now, regear } */
export async function handleRegearInteraction(interaction, deps) {
  const { discord } = deps;
  const { data } = interaction;
  const [, what, arg] = (data.custom_id ?? "regear:ask").split(":");
  const reply = answers(interaction);
  // forms have to be the first answer
  if (what === "me") return askCode("Who you are", "Your code from the site");
  if (what === "pick") return whereForm(String(data.values?.[0] ?? HAND));
  if (what === "say") return form(`regear:said:${arg}`, "Approve the regear", field("say", "A word for the player", { max_length: 200, style: 2, placeholder: "Next time..." }));
  if (what === "no") return form(`regear:why:${arg}`, "Decline the regear", field("why", "Why? The player reads it", { required: false, max_length: 200, style: 2 }));

  const alone = what === "ask" || what === "where" || what === "craft" || what === "crafts";
  await reply.wait(discord, alone ? 5 : 6);
  const tell = (text, components) => (alone ? reply.put(discord, text, components) : reply.whisper(discord, text, components));
  try {
    const at = await meet(interaction, deps);
    if (at.sorry) {
      await tell(...at.sorry);
      return null;
    }
    const { guild, member } = at;
    const act = (name, body) => doRegear(name, body, at, { ...deps, store: deps.islands });
    const id = Number(arg);
    if (what === "ask") await tell(...deathList(await deathsOf(member, guild, deps, { fresh: true })));
    else if (what === "where") {
      const { pl, no, event } = valuesOf(interaction);
      await act("ask", { pl, no, event: arg === HAND ? event : arg });
      await tell("**Sent.** Your officers see it in this channel. You are called here when your gear lies in the chest.");
    } else if (what === "craft") {
      const r = guild.data.rg.find((x) => x.id === id);
      const open = r?.st === "ok" ? missingOf(r).filter((p) => !p.c) : [];
      const free = [...new Set(open.map((p) => p.k))];
      const many = (k) => open.filter((p) => p.k === k).reduce((n, p) => n + countOf(p), 0);
      if (!free.length) await tell("Nothing is left to craft or buy for this one.");
      else await tell("What do you take care of?", [row({ type: 3, custom_id: `regear:crafts:${id}`, placeholder: "Pick one or more", min_values: 1, max_values: free.length, options: free.map((k) => ({ value: k, label: cut(`${many(k) > 1 ? `${many(k)}x ` : ""}${itemText(k)}`), description: isCrafted(guild.data, k) ? "To craft" : "To buy" })) })]);
    } else if (what === "crafts") {
      const taken = [];
      for (const k of data.values ?? []) await act("craft", { k, id, on: true, buy: !isCrafted(guild.data, k) }).then(() => taken.push(itemText(k)));
      await tell(`**You take care of:** ${taken.join(", ")}.\nPut it in a chest of the guild island and say so on the site, under **Craft and buy**.`, [row(link("Materials and more", `${SITE}/islands?guild=hall&server=${guild.region}`))]);
    } else if (what === "yes") await act("yes", { id });
    else if (what === "said") await act("yes", { id, say: valuesOf(interaction).say });
    else if (what === "why") await act("no", { id, why: valuesOf(interaction).why });
    else if (what === "in") {
      const reached = await act("ready", { id });
      if (!reached.ping) await tell("The player is not connected with Discord, so nobody was pinged. Tell them in the game.");
    } else if (what === "got") await act("take", { id, on: true });
    else await tell("This button does nothing any more.");
  } catch (error) {
    await tell(wordsFor(error));
    // its message is out of date: a button of a regear that is gone or was dealt with elsewhere
    if (error instanceof Refused && (error.status === 404 || error.status === 409) && !alone && interaction.message) await renew(interaction, Number(arg), deps).catch(() => {});
  }
  return null;
}
/** Brings an old message up to date; without its regear the buttons go. */
async function renew(interaction, id, { store, islands, regear }) {
  const channel = await store.findGuildChannel({ channel_id: interaction.channel_id });
  const found = channel && (await islands.guildById(channel.guild_id, { plan: true }));
  if (!found) return;
  const r = found.guild.data?.rg?.find((x) => x.id === id);
  const embed = { title: "This regear is not on the list any more", color: 0x6b7280 };
  await regear.messages.edit(channel.webhook_url, interaction.message.id, r ? cardMessage(found.guild, found.members, r) : { content: "", embeds: [embed], components: [] });
}
