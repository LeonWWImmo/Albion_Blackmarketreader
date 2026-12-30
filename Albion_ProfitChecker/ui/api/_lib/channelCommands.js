// Which commands and buttons belong to the private channels, for interactions.js: it answers every command of the bot and
// loads the code of the channels only for these. The commands themselves: CHANNEL_COMMANDS in discordChannels.js.
export const CHANNEL_NAMES = new Set(["invite", "uninvite", "close", "regear", "guild", "needs", "loot"]);
export const forChannels = ({ data }) => CHANNEL_NAMES.has(data?.name) || /^(channel|regear|guild):/.test(data?.custom_id ?? "");
