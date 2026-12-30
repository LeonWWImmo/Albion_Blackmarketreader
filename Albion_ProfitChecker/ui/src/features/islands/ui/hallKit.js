// What the pages of the guild hall share: item pictures with their quality, and doing something about a regear.
import { QUALITY_NAMES } from "../../../../api/_lib/regears.js";
import { esc, fmtInt } from "../core/format.js";
import { doRegear, guild, lookGuild, me } from "../core/guild.js";
import { itemOf, itemPrice } from "../core/market.js";
import { ui } from "../core/state.js";
import { toast } from "./kit.js";

/** Draws the hall again; set by guildHall.js. */
export const hall = { draw() {} };

export const plural = (n, one, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;
export const price = (key) => itemPrice(key) || 0;
export const nameOf = (key) => {
  const o = itemOf(key);
  return o.n + (o.e ? ` .${o.e}` : "");
};
/** "8.1" for a tier 8 item at enchantment 1; "" for one without a tier. */
export const tierOf = (key) => {
  const { id, e } = itemOf(key);
  const tier = /^T(\d)_/.exec(id ?? "")?.[1];
  return tier ? `${tier}${e ? `.${e}` : ""}` : "";
};
export const qualityOf = (q) => QUALITY_NAMES[q] ?? "";
/** An item as the game draws it: enchantment and the frame of its quality included. */
export const pic = (key, q = 1, size = 96) => {
  const { id, img } = itemOf(key);
  return `<img src="https://render.albiononline.com/v1/item/${encodeURIComponent(id ?? img)}.png?size=${size}${q > 1 ? `&quality=${+q}` : ""}" alt="" loading="lazy">`;
};
export const isMine = (r) => (r.u ? r.u === me().id : r.w.toLowerCase() === me().name.toLowerCase());
export const lookOf = (name) => guild.info.members.find((m) => m.name.toLowerCase() === name.toLowerCase())?.look;
/** Time since, short: "5 m", "3 h", "2 d". */
export const since = (t) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60e3));
  return m < 1 ? "now" : m < 60 ? `${m} m` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
};

/** Who heard of it, in words. */
function reached(what, data, did, r) {
  const who = r ? esc(r.w) : "";
  const many = what === "many";
  const step = many ? data.what : what;
  const n = did.n ?? 1;
  if (did.example) return { ready: `<b>In your own guild ${many ? `${n} players get` : `${who} gets`} a ping now.</b> Here on the example nobody does.`, ping: "<b>In your own guild a ping goes out now.</b>", list: "<b>In your own guild this goes into your Discord channel.</b>", yes: many ? `<b>${plural(n, "regear")} approved.</b>` : "", fight: `<b>${plural(n, "regear")} approved.</b>` }[step] ?? "";
  if (what === "list") return "<b>Posted in your Discord channel.</b>";
  if (what === "fight" || (many && step !== "ready")) return `<b>${plural(n, "regear")} ${{ no: "declined", take: "picked up" }[step] ?? "approved"}.</b>${did.post ? " Your Discord channel says so, too." : ""}`;
  if (many || (what === "ping" && !r)) return did.ping ? `<b>${many ? plural(n, "player") : "Everybody waiting"} got a ping.</b> Who has not connected Discord is named there without one.` : did.post ? "<b>Posted in your Discord channel.</b> Nobody of them has connected their Discord yet, so nobody was pinged." : `<b>${plural(n, "regear")} ready.</b> Your guild has no Discord channel, so tell the players yourself.`;
  if (what !== "ready" && what !== "ping") return "";
  if (did.ping) return `<b>${who} got a ping in your Discord channel.</b>`;
  if (did.own) return `<b>${who} got a message in their own Discord channel.</b>`;
  if (did.push) return `<b>${who} got a message on their device.</b>`;
  if (r && isMine(r)) return "";
  return `<b>${did.post ? `Posted, but ${who} was not pinged` : `Tell ${who} yourself`}.</b> ${who} has not connected Discord. <button class="tl8" data-click="copyRegear(${r.id},this)">Copy a message for them</button>`;
}

let busy = false;
/** Does something about regears and says who heard of it; false when it was refused. */
export async function act(what, data) {
  if (busy) return false;
  busy = true;
  try {
    const did = await doRegear(what, data);
    if (!ui.root) return true;
    const { id } = typeof data === "function" ? {} : data;
    const said = reached(what, data, did, guild.doc?.rg.find((r) => r.id === (id ?? did.id)));
    if (said) toast(said, 9000);
    return true;
  } catch (error) {
    if (ui.root) toast(esc(error.message), 6000);
    if (!guild.info?.example) await lookGuild().catch(() => {}); // it was decided on an old state
    return false;
  } finally {
    busy = false;
    if (ui.root) hall.draw();
  }
}
/** Tells a player that their regear lies in the chest, from the form for one by hand (regears.js). */
export const sayReady = (data) => act("ready", data);
