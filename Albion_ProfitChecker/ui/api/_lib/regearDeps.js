// What the live regears (regearDo.js) work with: the database, Albion's killboard, prices, Discord and browsers.
import { findPlayer, getBattleReport, getKill, getPlayerDeaths } from "./gameinfo.js";
import { postWebhook, webhookMessages } from "./guildDiscord.js";
import { itemKey } from "./itemNames.js";
import { loadValues } from "./itemValue.js";
import { reminderStoreOn } from "./remindersStore.js";
import { trophyStoreOn } from "./trophiesStore.js";
import { pushKeys, sendPush } from "./webPush.js";

const keys = pushKeys(process.env.VAPID_PRIVATE_KEY);

export function regearDeps(db) {
  const trophies = trophyStoreOn(db);
  return {
    channels: reminderStoreOn(db),
    fighterOf: (userId, region) => trophies.fighterOf(userId, region),
    findPlayer,
    playerDeaths: getPlayerDeaths,
    getKill,
    getBattleReport,
    itemKey,
    values: loadValues,
    messages: webhookMessages,
    postOwn: postWebhook,
    push: keys ? (device, message) => sendPush(device, message, keys) : null
  };
}
