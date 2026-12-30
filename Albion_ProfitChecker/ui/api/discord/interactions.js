// POST /api/discord/interactions  ->  Discord interactions endpoint of the "Blackmarket Reader" bot.
// - buttons "region:<id>" (#get-your-role, ids of regions.js) give that role and remove the other
//   ones, clicking your own region again removes it; a server without a role here is not set up yet
// - button "alerts:gold" switches the Gold Alerts role on and off
// - slash commands /gold and /bonus (api/_lib/discordCommands.js), answered in every channel while
//   COMMANDS_LIVE, else only in the private tester channel
// - a player's own private channel and a guild's: button, form and /invite, /uninvite, /close
//   (api/_lib/discordChannels.js), regears with /regear and their buttons (api/_lib/regearButtons.js);
//   CHANNELS_LIVE false: only for the server team
// Every request must carry a valid Ed25519 signature from Discord. The bot token comes from
// DISCORD_BOT_TOKEN (Vercel env).
import { forChannels } from "../_lib/channelCommands.js";
import { createPublicKey, verify } from "node:crypto";
import { REGIONS as REGION_LIST, isRegionId } from "../_lib/regions.js";

const PUBLIC_KEY = "66829a8b5c7324ca8acf38263580002695fd2a2c92e963f42def6bd820e884b8";
const GUILD = "1459317201776677174";
/** The Discord role and daily channel of each server; null until it exists on the Discord server. */
const DISCORD = {
  eu: { role: "1566853201263861870", channel: "1566853435104436356" },
  us: { role: "1566853202404573245", channel: "1566853515840856240" },
  asia: { role: "1583555654159700078", channel: "1583555735961477120" }
};
const REGIONS = Object.fromEntries(REGION_LIST.map((r) => [r.id, { role: null, channel: null, ...DISCORD[r.id], flag: r.flag, name: r.name }]));
const GOLD_ALERT_ROLE = "1567454898612600857";
const GOLD_SIGNALS_CHANNEL = "1567578257170239508";
const TESTER_CHANNEL = "1567453537372344360";
// false: commands only answer in the tester channel (for trying out new ones)
const COMMANDS_LIVE = true;
const ADMINISTRATOR = 1n << 3n;
const EPHEMERAL = 1 << 6;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** True when `signature` (hex) signs timestamp + body with the hex Ed25519 public key. */
export function isValidSignature(publicKeyHex, signature, timestamp, body) {
  if (!/^[0-9a-f]{128}$/i.test(signature ?? "") || !timestamp) return false;
  const key = createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(publicKeyHex, "hex")]),
    format: "der",
    type: "spki"
  });
  return verify(null, Buffer.concat([Buffer.from(timestamp), body]), key, Buffer.from(signature, "hex"));
}

async function discord(method, path) {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    method,
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "X-Audit-Log-Reason": "Region button" }
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}`);
}

const reply = (content) => ({ type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });

/** Gives or removes the region role for the clicking member and says what changed. */
export async function pickRegion(region, member) {
  const pick = REGIONS[region];
  if (!pick.role) return reply(`${pick.flag} ${pick.name} is not set up on this Discord yet, it's coming soon.`);
  const roles = member.roles ?? [];
  const rolesPath = `/guilds/${GUILD}/members/${member.user.id}/roles`;
  if (roles.includes(pick.role)) {
    await discord("DELETE", `${rolesPath}/${pick.role}`);
    return reply(`Removed ${pick.flag} ${pick.name}. You no longer get its daily update. Click a button any time to pick again.`);
  }
  // both calls at once: Discord wants the answer within 3 seconds
  const other = Object.values(REGIONS).find((r) => r !== pick && r.role && roles.includes(r.role));
  await Promise.all([
    discord("PUT", `${rolesPath}/${pick.role}`),
    other && discord("DELETE", `${rolesPath}/${other.role}`)
  ]);
  return reply(`${pick.flag} ${other ? "Switched to" : "You picked"} ${pick.name}. Your daily update is in <#${pick.channel}>.`);
}

/** Switches the Gold Alerts role for the clicking member. */
export async function toggleGoldAlerts(member) {
  const rolePath = `/guilds/${GUILD}/members/${member.user.id}/roles/${GOLD_ALERT_ROLE}`;
  if ((member.roles ?? []).includes(GOLD_ALERT_ROLE)) {
    await discord("DELETE", rolePath);
    return reply("🔕 Gold alerts off. Click again any time to turn them back on.");
  }
  await discord("PUT", rolePath);
  return reply(`🚨 Gold alerts on. You get a ping in <#${GOLD_SIGNALS_CHANNEL}> when gold breaks its 30-day low or high, on either server. Only the big moves.`);
}

async function runCommand(interaction) {
  if (!COMMANDS_LIVE && interaction.channel_id !== TESTER_CHANNEL) return reply("This command is still being tested, it's coming soon.");
  // loaded only for commands, so nothing in it can ever break the role buttons
  const { bonusAnswer, goldAnswer, regionsFor } = await import("../_lib/discordCommands.js");
  const regions = regionsFor(interaction, Object.fromEntries(Object.entries(REGIONS).map(([id, r]) => [id, r.role])));
  if (interaction.data.name === "gold") return goldAnswer(regions);
  if (interaction.data.name === "bonus") return bonusAnswer(regions);
  return reply("Unknown command.");
}

/** The buttons, forms and commands of the private channels; null when it answered Discord itself. */
async function playerChannel(interaction) {
  const [{ CHANNELS_LIVE, handleChannelInteraction }, { handleRegearInteraction, isRegearInteraction }, { handleGuildInteraction, isGuildInteraction }, { regearDeps }, { discordClient }, { liveIslandsStore }] = await Promise.all([
    import("../_lib/discordChannels.js"),
    import("../_lib/regearButtons.js"),
    import("../_lib/guildButtons.js"),
    import("../_lib/regearDeps.js"),
    import("../_lib/discordApi.js"),
    import("../_lib/islandsStore.js")
  ]);
  const admin = (BigInt(interaction.member.permissions ?? 0) & ADMINISTRATOR) !== 0n;
  if (!CHANNELS_LIVE && !admin) return reply("Your own channel is still being tested, it's coming soon.");
  const live = liveIslandsStore();
  if (!live) return reply("This is not available right now.");
  const regear = regearDeps(live.db);
  const deps = { store: regear.channels, islands: live.store, regear, discord: discordClient(process.env.DISCORD_BOT_TOKEN), now: () => new Date() };
  const handle = isRegearInteraction(interaction.data) ? handleRegearInteraction : isGuildInteraction(interaction.data) ? handleGuildInteraction : handleChannelInteraction;
  return handle(interaction, deps);
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");
  const body = await readBody(req);
  const valid = isValidSignature(
    process.env.DISCORD_PUBLIC_KEY || PUBLIC_KEY,
    req.headers["x-signature-ed25519"],
    req.headers["x-signature-timestamp"],
    body
  );
  if (!valid) return res.status(401).send("Invalid request signature");

  const interaction = JSON.parse(body.toString("utf8"));
  if (interaction.type === 1) return res.status(200).json({ type: 1 });

  if (interaction.guild_id !== GUILD || !interaction.member) return res.status(200).json(reply("This only works on the Blackmarket Reader server."));

  if (forChannels(interaction)) {
    try {
      const answer = await playerChannel(interaction);
      return answer ? res.status(200).json(answer) : res.status(202).send("");
    } catch (err) {
      console.error("discord channel failed", err);
      return res.status(200).json(reply("Something went wrong, please try again in a minute."));
    }
  }

  if (interaction.type === 2) {
    try {
      return res.status(200).json(await runCommand(interaction));
    } catch (err) {
      console.error("discord command failed", err);
      return res.status(200).json(reply("Something went wrong, please try again in a minute."));
    }
  }

  const customId = interaction.data?.custom_id ?? "";
  const region = [/^region:([a-z]+)$/.exec(customId)?.[1]].find(isRegionId);
  if (interaction.type !== 3 || (!region && customId !== "alerts:gold")) {
    return res.status(200).json(reply("This button does nothing here."));
  }
  try {
    return res.status(200).json(region ? await pickRegion(region, interaction.member) : await toggleGoldAlerts(interaction.member));
  } catch (err) {
    console.error("discord button failed", err);
    return res.status(200).json(reply("Something went wrong, please check your roles and try again in a minute."));
  }
}
