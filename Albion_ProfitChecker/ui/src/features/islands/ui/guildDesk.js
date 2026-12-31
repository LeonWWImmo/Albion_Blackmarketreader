// The guild's work at a glance: how much waits at each place of its island, for the signs on the map and the panel.
import { openSplits, owedTo } from "../../../../api/_lib/lootSplits.js";
import { needsOf } from "../../../../api/_lib/regears.js";
import { canEdit, guild, me } from "../core/guild.js";
import { inGuild } from "../core/state.js";
import { myReady } from "./regearMine.js";

/** What waits: { regears, needs, splits }, for officers what they decide, for members what is theirs. */
export function desk() {
  const { doc } = guild;
  const lead = canEdit();
  return {
    regears: lead ? doc.rg.filter((r) => r.st === "asked").length : myReady().length,
    needs: needsOf(doc).reduce((n, x) => n + x.n, 0),
    splits: lead ? openSplits(doc).length : owedTo(doc, me()).length
  };
}
const AT = { GUILD_HALL: "regears", GUILD_MARKET: "needs", GUILD_HARBOUR: "splits" };
/** The number on the sign of a place, 0 for none. */
export const deskAt = (poi) => (inGuild() && guild.doc && AT[poi] ? desk()[AT[poi]] : 0);
/** Regears that lie ready in a house: officers all, members their own. */
export const readyIn = (key) => (guild.doc?.rg ?? []).filter((r) => (r.st === "open" || r.st === "wrong") && r.h === key && (canEdit() || r.u === me().id)).length;
