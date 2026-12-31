// What the pages of the guild hall share: item pictures with their quality, and doing something about a regear.
import { QUALITY_NAMES, countOf, keyName, slotOf } from "../../../../api/_lib/regears.js";
import { esc, fmtInt, icon } from "../core/format.js";
import { doRegear, doSplit, guild, lookGuild, me } from "../core/guild.js";
import { loadNames } from "../core/items.js";
import { itemOf, itemPrice, matchNames } from "../core/market.js";
import { ui } from "../core/state.js";
import { q } from "./actions.js";
import { $, toast } from "./kit.js";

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
/** The picture of a piece with how many of it. */
export const pieceHTML = (p, size = 96) => `<span class="n12" title="${esc(`${countOf(p) > 1 ? `${countOf(p)}x ` : ""}${nameOf(p.k)}${p.q > 1 ? `, ${qualityOf(p.q)}` : ""}`)}">${pic(p.k, p.q, size)}${countOf(p) > 1 ? `<i>${countOf(p)}</i>` : ""}</span>`;
/** "Head", "Potion"…: where an item is worn; "" for anything else. */
export const slotName = (key) => slotOf(itemOf(key).id);
/**
 * Items for what somebody typed ("elder mace .1") as lines into #${into}; a click calls the registered `go`(…args, key).
 * `only`: just items of this slot.
 */
export async function findItems(text, into, go, { max = 6, only = "", args = "" } = {}) {
  await loadNames().catch(() => {});
  const el = $(`#${into}`);
  if (!el) return;
  const e = /\s?[.@]([1-4])\s*$/.exec(text);
  const names = matchNames(e ? text.slice(0, e.index) : text, only ? 400 : max);
  const keys = names.map((n) => `${n}|${e ? e[1] : 0}`).filter((k) => !only || slotName(k) === only).slice(0, max);
  el.innerHTML = keys.map((k) => `<button class="ln" data-click="${go}(${args}${q(k)})"><img src="${icon(itemOf(k).img, 64)}" alt=""><span class="tx"><b>${esc(keyName(k))}</b></span><span class="ms">add</span></button>`).join("") || (text.trim().length > 2 ? '<p class="nn9">No item with this name.</p>' : "");
  if (keys.length) el.scrollIntoView({ block: "nearest" }); // else they come up behind the buttons at the panel's bottom
}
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
  const said = typeof data === "object" && data.say && what === "yes" && !isMine(r);
  if (did.example) return { ready: `<b>In your own guild ${many ? `${n} players get` : `${who} gets`} a ping now.</b> Here on the example nobody does.`, ping: "<b>In your own guild a ping goes out now.</b>", list: "<b>In your own guild this goes into your Discord channel.</b>", yes: many ? `<b>${plural(n, "regear")} approved.</b>` : said ? `<b>In your own guild ${who} reads your comment now.</b>` : "", fight: `<b>${plural(n, "regear")} approved.</b>` }[step] ?? "";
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

/** Does something about loot splits; answers what came of it, or null when it was refused. */
export async function actSplit(what, data) {
  if (busy) return null;
  busy = true;
  try {
    return await doSplit(what, data);
  } catch (error) {
    if (ui.root) toast(esc(error.message), 6000);
    if (!guild.info?.example) await lookGuild().catch(() => {});
    return null;
  } finally {
    busy = false;
    if (ui.root) hall.draw();
  }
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
