// "Craft and buy" in the guild hall: on the left what has to be bought, on the right what has to be crafted, for the regears
// and for what somebody ordered: for the guild, or to sell on the Black Market. Who takes something sees it on top with its materials.
import { isCrafted, needsOf } from "../../../../api/_lib/regears.js";
import { esc, fmt, fmtInt, icon, nm } from "../core/format.js";
import { canEdit, editGuild, guild, me } from "../core/guild.js";
import { bestOf, loadBmCraft } from "../core/bmCraft.js";
import { loadRecipes, materialsFor } from "../core/items.js";
import { idPrice, itemOf } from "../core/market.js";
import { S, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { places } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { channelOf } from "./guildChannel.js";
import { act, findItems, hall, nameOf, pic, plural, price, qualityOf, tierOf } from "./hallKit.js";
import { $, copyTxt, inf, later, toast } from "./kit.js";

const ROWS = 15;
const IDEAS = 12;
/** Crafting has to cost less than this part of the price to be worth the way to the station. */
const CHEAPER = 0.95;
const MONTH_MS = 30 * 86_400_000;
/** all: whole lists; mats: the materials of everything are open; order: what is being ordered { k, n, f, no, up }; ideas: what is worth crafting is open; tier: only this one. */
const FRESH = { all: { buy: false, make: false }, mats: false, order: null, ideas: false, tier: 0 };
const view = structuredClone(FRESH);
let recipes = null;
/** What the Black Market pays: the table of a server, "load" or "gone". */
let market = null;
let marketOf = "";
export const resetCraft = () => Object.assign(view, structuredClone(FRESH));
/** Escape: closes what is open in it; false when there is nothing to close. */
export function craftBack() {
  if (!view.order && !view.ideas) return false;
  Object.assign(view, view.order ? { order: null } : { ideas: false });
  hall.draw();
  return true;
}

/** Everything that is missing: { mine, buy, make, sell }. */
export function needs() {
  const { id } = me();
  const rows = needsOf(guild.doc);
  const mine = rows.filter((x) => x.c && x.cu === id);
  const rest = rows.filter((x) => !mine.includes(x));
  return { rows, mine, buy: rest.filter((x) => x.buy), make: rest.filter((x) => !x.buy && !x.f), sell: rest.filter((x) => !x.buy && x.f) };
}
export const craftKeys = () => needsOf(guild.doc).map((x) => x.k);
const mayOrder = () => canEdit() || !!guild.doc.ru?.oa;

function wantRecipes() {
  if (!recipes) loadRecipes().then((r) => ((recipes = r), ui.root && hall.draw()), () => toast("The recipes did not load. Try again in a moment."));
  return recipes;
}
function wantMarket() {
  if (marketOf !== ui.region) {
    const { region } = ui;
    marketOf = region;
    market = "load";
    const put = (x) => {
      if (marketOf !== region) return;
      market = x;
      if (ui.root) hall.draw();
    };
    loadBmCraft(region).then(put, () => {
      put("gone");
      marketOf = ""; // tried again with the next look
    });
  }
  return market?.table ? market : null;
}
/** What crafting one costs, when it is known and less than buying it. */
function savedBy(x) {
  const cost = wantMarket()?.costOf(itemOf(x.k).id);
  const each = price(x.k);
  return cost && each && cost < each * CHEAPER ? each - cost : 0;
}

// ---- one line

/** Who waits for it: officers read the names, the others only how many. */
function forWhom(x) {
  const names = x.who.slice(0, 3).map(esc).join(", ") + (x.who.length > 3 ? ` and ${x.who.length - 3} more` : "");
  const regears = x.who.length ? `Regear for ${canEdit() ? names : plural(x.who.length, "player")}` : "";
  const own = x.f ? "To sell on the Black Market" : x.own ? (x.who.length ? `${fmtInt(x.own)} for the guild` : "For the guild") : "";
  return [regears, own].filter(Boolean).join(", ");
}
/** Which qualities were lost, when one was better than normal. */
function lostAs(x) {
  const better = Object.entries(x.q).filter(([n]) => +n > 1).sort((a, b) => b[0] - a[0]);
  return better.length ? `Lost as ${better.map(([n, m]) => `${m > 1 ? `${m}x ` : ""}${qualityOf(n)}`).join(", ")}` : "";
}
function moneyHTML(x) {
  const bm = x.f ? wantMarket()?.table.get(itemOf(x.k).id) : null;
  if (bm?.gain) return `<b class="num">${fmt(bm.bm * x.n)}</b><small class="${bm.gain > 0 ? "up" : "wrn"}">${bm.gain > 0 ? "+" : "-"}${fmt(Math.abs(bm.gain) * x.n)}</small>`;
  const each = price(x.k);
  const saved = x.c ? 0 : savedBy(x);
  return each ? `<b class="num">${fmt(each * x.n)}</b>${saved ? `<small class="up">Crafting saves ${fmt(saved * x.n)}</small>` : x.n > 1 ? `<small>${fmt(each)} each</small>` : ""}` : "";
}
/** The number of the field of a line, for its buttons. */
const fieldOf = (x) => `nd-${x.buy ? "b" : "c"}${x.f}-${x.cu}-${x.k}`.replace(/[^\w-]/g, "_");
function needHTML(x, mine) {
  const { lead } = me();
  const at = `${q(x.k)},${q(x.cu)},${q(x.f)},${x.buy}`;
  const field = fieldOf(x);
  const some = (mine || !x.c) && x.n > 1 ? `<input class="qt10" id="${field}" type="number" min="1" max="${x.n}" value="${x.n}" aria-label="How many of them">` : "";
  const links = [];
  if (!mine && lead) {
    if (x.c) links.push(`<button class="tl8" data-click="ndDone(${at},'')">It is there</button><button class="tl8" data-click="ndFree(${at})">Free it</button>`);
    else {
      links.push(`<button class="tl8" data-click="ndDone(${at},'${field}')">It is there</button>`);
      if (!x.f) links.push(`<button class="tl8" data-click="ndSide(${q(x.k)},${x.buy})">${x.buy ? "Craft it instead" : "Buy it instead"}</button>`);
      if (x.own) links.push(`<button class="tl8" data-click="odOpen(${q(x.k)},${x.own},${q(x.f)})">Change the order</button>`);
    }
  }
  const button = mine
    ? `<button class="btn primary" data-click="ndDone(${at},'${field}')">It is in a chest</button>`
    : x.c ? `<span class="who12">${esc(x.c)} ${x.buy ? "buys" : "crafts"} it</span>` : `<button class="btn" data-click="ndTake(${at},'${field}')">${x.buy ? "I buy it" : "I craft it"}</button>`;
  if (mine) links.push(`<button class="tl8" data-click="ndFree(${at})">Give it back</button>`);
  const lost = lostAs(x);
  return `<div class="nd12 ${x.up ? "up12" : ""} ${x.c && !mine ? "off" : ""}"><span class="n12">${pic(x.k)}<i>${tierOf(x.k)}</i></span><span class="tx"><b><span class="num">${fmtInt(x.n)}×</span> ${esc(nameOf(x.k))}</b><small>${x.up ? '<em class="wrn">Urgent.</em> ' : ""}${forWhom(x)}</small>${x.no.map((t) => `<small>“${esc(t)}”</small>`).join("")}${lost ? `<small>${lost}</small>` : ""}</span><span class="pr">${moneyHTML(x)}</span><span class="ac">${some}${button}</span>${links.length ? `<span class="lk12">${links.join("")}</span>` : ""}</div>`;
}
function columnHTML(key, title, tip, groups, empty) {
  const rows = groups.flatMap((g) => g.rows);
  const sum = rows.filter((x) => !x.f).reduce((n, x) => n + x.n * price(x.k), 0);
  let left = view.all[key] ? Infinity : ROWS;
  const body = groups.map(({ name, rows: list }) => {
    const some = list.slice(0, Math.max(0, left));
    left -= some.length;
    return some.length ? `${name ? `<h4>${name}</h4>` : ""}${some.map((x) => needHTML(x, false)).join("")}` : "";
  });
  return `<div class="co12"><div class="hd10"><h3>${title} <i>${fmtInt(rows.reduce((n, x) => n + x.n, 0))}</i> ${inf(tip)}</h3><span>${key === "buy" && sum ? fmt(sum) : ""}</span></div>${body.join("") || `<p class="nn9">${empty}</p>`}${!view.all[key] && rows.length > ROWS ? `<button class="btn wide" data-click="ndAll('${key}')">Show all ${fmtInt(rows.length)}</button>` : ""}</div>`;
}

// ---- materials

/** What the crafting of these takes: what the guild has of it and what to buy. */
function matsHTML(rows, title) {
  if (!wantRecipes()) return '<p class="nn9" role="status">Loading the recipes</p>';
  const want = {};
  for (const x of rows) if (!x.buy) want[itemOf(x.k).id] = (want[itemOf(x.k).id] ?? 0) + x.n;
  const list = Object.entries(materialsFor(recipes, want)).sort((a, b) => b[1] - a[1]);
  if (!list.length) return "";
  const stock = {};
  for (const h of places()) for (const c of h.chests) for (const x of c.items) stock[x.id] = (stock[x.id] ?? 0) + Math.max(0, x.n);
  const line = ([id, n]) => {
    const have = Math.min(n, stock[id] ?? 0);
    const cost = (n - have) * (idPrice(id) || 0);
    return `<div class="mt12"><img src="${icon(id, 96)}" alt="" loading="lazy"><span class="tx"><b><span class="num">${fmtInt(n)}×</span> ${nm(id)}</b><small>${have >= n ? '<span class="up">All in your chests</span>' : `${have ? `${fmtInt(have)} in your chests, ` : ""}${fmtInt(n - have)} to buy${cost ? `, ${fmt(cost)}` : ""}`}</small></span></div>`;
  };
  return `<h4>${title} ${inf("The full amount. What the station gives back comes on top.")}</h4><div class="mg12">${list.map(line).join("")}</div>`;
}
let priced = "";
/** Prices of the materials on the page. */
function priceMats(rows) {
  if (!recipes) return;
  const ids = Object.keys(materialsFor(recipes, Object.fromEntries(rows.map((x) => [itemOf(x.k).id, 1])))).filter((id) => !idPrice(id));
  const key = ids.sort().join();
  if (!ids.length || key === priced) return;
  priced = key;
  void fillChestPrices(ids.map((id) => [nm(id.split("@")[0].replace(/_LEVEL\d$/, "")), id.split("@")[1] ?? 0].join("|"))).then(() => ui.root && hall.draw());
}

// ---- ordering

function orderHTML() {
  if (!mayOrder()) return "";
  const { order } = view;
  if (order) wantRecipes(); // says whether a station makes it
  if (!order)
    return `<div class="or12"><div class="fi12"><input class="search" type="search" id="odQ" autocomplete="off" aria-label="Order something" placeholder="Order something: Elder's Bag .1, Healing Potion" data-input="odFind(this.value)"><div class="lst" id="odHits"></div></div><button class="btn" aria-expanded="${view.ideas}" data-click="odIdeas()">What sells on the Black Market?</button></div>`;
  const bm = order.f ? wantMarket()?.table.get(itemOf(order.k).id) : null;
  const says = !order.f ? "" : bm ? `The Black Market pays <b>${fmt(bm.bm)}</b> and takes about ${fmtInt(Math.round(bm.sold))} a day.${bm.cost ? ` The materials cost ${fmt(bm.cost)}, so one leaves <b class="${bm.gain > 0 ? "up" : "wrn"}">${bm.gain < 0 ? "-" : ""}${fmt(Math.abs(bm.gain))}</b> after tax.` : ""}` : market === "load" ? "Looking up what the Black Market pays" : "The Black Market did not buy this lately.";
  const old = (guild.doc.od ?? []).some((o) => o.k === order.k && !o.c && (o.f ?? "") === order.f);
  return `<div class="od12"><div class="wh12">${pic(order.k)}<span class="tx"><b>${esc(nameOf(order.k))}</b><small>${price(order.k) ? `${fmt(price(order.k))} each` : ""}</small></span></div>
    <label>How many<input class="qt10" id="odN" type="number" min="1" max="999" value="${order.n}" data-input="odSet('n',this.value)"></label>
    <div class="seg" role="group" aria-label="What for">${[["", "For the guild"], ["bm", "For the Black Market"]].map(([f, text]) => `<button class="${order.f === f ? "on" : ""}" aria-pressed="${order.f === f}" data-click="odFor('${f}')">${text}</button>`).join("")}</div>
    <input class="inp" id="odNo" maxlength="60" autocomplete="off" aria-label="Note" placeholder="Note, like: before Friday's fight" value="${esc(order.no)}" data-input="odSet('no',this.value)" data-enter="odSend()">
    <button class="ur12 ${order.up ? "on" : ""}" role="switch" aria-checked="${order.up}" data-click="odUp()"><i class="sw11"></i>Urgent</button>
    <span class="ac12"><button class="btn primary" data-click="odSend()">${old ? "Save the order" : "Put it on the list"}</button><button class="tl8" data-click="odClose()">Back</button>${old ? `<button class="tl8 rm" data-click="odDrop()">Take it off the list</button>` : ""}</span>${says ? `<p class="nn9">${says}</p>` : ""}</div>`;
}
function ideasHTML() {
  if (!view.ideas || !mayOrder()) return "";
  const table = wantMarket()?.table;
  if (!table) return `<div class="ru12"><p class="nn9" role="status">${market === "load" ? "Looking up what the Black Market pays" : 'The prices did not load. <button class="tl8" data-click="odAgain()">Try again</button>'}</p></div>`;
  const all = bestOf(table);
  const list = all.filter((x) => !view.tier || x.id[1] === String(view.tier)).slice(0, IDEAS);
  const chip = (t) => `<button class="${view.tier === t ? "on" : ""}" aria-pressed="${view.tier === t}" data-click="odTier(${t})">${t ? `T${t}` : "All"}</button>`;
  return `<div class="ru12"><div class="hd12"><b>Worth crafting for the Black Market</b><small>Today's daily prices, 15% of the materials back, after ${taxText()} tax.</small><div class="ch10">${[0, 4, 5, 6, 7, 8].map(chip).join("")}</div></div>
    ${list.length ? `<div class="ig12">${list.map((x) => `<button class="ln" data-click="odOpen(${q(x.key)},${Math.max(1, Math.min(10, Math.round(x.sold)))},'bm')"><span class="n12">${pic(x.key)}<i>${tierOf(x.key)}</i></span><span class="tx"><b>${esc(nameOf(x.key))}</b><small>Pays ${fmt(x.bm)}, about ${fmtInt(Math.round(x.sold))} a day</small></span><span class="pr"><b class="num up">+${fmt(x.gain)}</b><small>each</small></span></button>`).join("")}</div>` : '<p class="nn9">Nothing pays off in this tier today.</p>'}</div>`;
}
const taxText = () => (S.premium ? "4%" : "8%");

// ---- all of it

/** Who crafted and bought how much in the last 30 days, the most first. */
function helpersHTML() {
  const by = new Map();
  for (const d of guild.doc.dn ?? []) {
    if (Date.now() - d.at > MONTH_MS) continue;
    const x = by.get(d.u ?? d.w) ?? { w: d.w, made: 0, bought: 0, v: 0 };
    x[d.b ? "bought" : "made"] += d.n;
    x.v += d.n * price(d.k);
    by.set(d.u ?? d.w, x);
  }
  const list = [...by.values()].sort((a, b) => b.v - a.v || b.made + b.bought - a.made - a.bought).slice(0, 8);
  if (!list.length) return "";
  return `<div class="hl12"><h4>Who helped, 30 days ${inf("Counts what was taken on this page and brought to the guild.")}</h4><div>${list.map((x) => `<span><b>${esc(x.w)}</b><small>${[x.made && `${fmtInt(x.made)} crafted`, x.bought && `${fmtInt(x.bought)} bought`].filter(Boolean).join(", ")}${x.v ? `, ${fmt(x.v)}` : ""}</small></span>`).join("")}</div></div>`;
}
export function craftHTML() {
  const { rows, mine, buy, make, sell } = needs();
  const lead = canEdit();
  const crafted = [...mine, ...make, ...sell].filter((x) => !x.buy);
  if (mine.some((x) => !x.buy) || view.mats) wantRecipes();
  priceMats(view.mats ? crafted : mine);
  const wrong = lead ? toSort() : [];
  const tools = rows.length ? `${wrong.length ? '<button class="tl8" data-click="ndSort()">Sort by what is cheaper</button>' : ""}<button class="tl8" data-click="ndCopy(this)">Copy the list</button>${lead && channelOf() ? `<button class="tl8" data-click="hallDo('list')">Post it in Discord</button>` : ""}${crafted.length ? `<button class="tl8" aria-expanded="${view.mats}" data-click="ndMats()">${view.mats ? "Hide the materials" : "Materials for all of it"}</button>` : ""}` : "";
  const yours = mine.length ? `<div class="yo12"><div class="hd10"><h3>You take care of <i>${fmtInt(mine.reduce((n, x) => n + x.n, 0))}</i></h3></div>${mine.map((x) => needHTML(x, true)).join("")}${matsHTML(mine, "Materials for what you craft")}</div>` : "";
  return `<section class="cr12">${orderHTML()}${ideasHTML()}${yours}${tools ? `<div class="tl12">${tools}</div>` : ""}${view.mats ? matsHTML(crafted, "Materials for everything that is crafted") : ""}
    <div class="cs12">${columnHTML("buy", "To buy", "What no chest holds and nobody crafts. As soon as it lies in a chest it goes from this list by itself.", [{ rows: buy }], "Nothing to buy.")}
    ${columnHTML("make", "To craft", "Take what you can craft: the others see it is yours. Say so when it lies in a chest.", [{ name: sell.length && make.length ? "For the regears and the guild" : "", rows: make }, { name: sell.length ? "For the Black Market" : "", rows: sell }], lead ? "Nothing to craft. Order something, or move an item over from the left." : "Nothing to craft.")}</div>${helpersHTML()}</section>`;
}
/** Items that stand on the more expensive side: [{ k, craft }]. */
function toSort() {
  const { buy, make } = needs();
  return [...buy.filter((x) => !x.c && savedBy(x)).map((x) => ({ k: x.k, craft: 1 })), ...make.filter((x) => !x.c && price(x.k) && market?.costOf?.(itemOf(x.k).id) > price(x.k)).map((x) => ({ k: x.k, craft: 0 }))];
}
const listText = () => {
  const { rows } = needs();
  const part = (name, list) => (list.length ? [`${name}:`, ...list.map((x) => `- ${x.n}x ${nameOf(x.k)}${x.c ? ` (${x.c} ${x.buy ? "buys" : "crafts"} it)` : price(x.k) ? ` (${fmt(x.n * price(x.k))})` : ""}`)] : []);
  return [`${guild.info.name} needs`, ...part("To buy", rows.filter((x) => x.buy)), ...part("To craft", rows.filter((x) => !x.buy && !x.f)), ...part("To craft for the Black Market", rows.filter((x) => !x.buy && x.f))].join("\n");
};
/** The number typed next to a button. */
const typed = (field) => {
  const n = Math.floor(+$(`#${field}`)?.value) || 0;
  document.activeElement?.blur();
  return n > 0 ? { n } : {};
};
const toOrder = (change) => {
  Object.assign(view.order, change);
  document.activeElement?.blur();
  hall.draw();
};
let typing = 0;

register({
  ndTake: (k, cu, f, buy, field) => void act("craft", { k, f, buy, on: true, ...typed(field) }),
  ndFree: (k, cu, f) => void act("craft", { k, f, on: false }),
  ndDone: (k, cu, f, buy, field) => void act("bring", { k, cu, f, buy, ...(field && typed(field)) }),
  ndSide: (k, craft) => void act("side", { k, on: craft }),
  ndSort() {
    const list = toSort();
    editGuild((doc) => {
      doc.wy = { ...doc.wy, ...Object.fromEntries(list.map((x) => [x.k, x.craft])) };
    });
    hall.draw();
    toast(`<b>${plural(list.length, "item")} moved.</b> Crafted is what costs less that way, with 15% of the materials back.`, 7000);
  },
  ndAll(key) {
    view.all[key] = true;
    hall.draw();
  },
  ndMats() {
    view.mats = !view.mats;
    hall.draw();
  },
  ndCopy: (btn) => void copyTxt(listText(), btn),
  odFind(text) {
    clearTimeout(typing);
    typing = later(() => void findItems(text, "odHits", "odPick"), 120);
  },
  odPick: (k) => openOrder(k, 1, ""),
  odOpen: (k, n, f) => openOrder(k, n, f),
  odSet(name, value) {
    view.order[name] = name === "n" ? Math.min(999, Math.max(0, Math.floor(+value) || 0)) : value;
  },
  odFor: (f) => toOrder({ f }),
  odUp: () => toOrder({ up: !view.order.up }),
  odClose: () => craftBack(),
  odSend: () => void send(view.order?.n || 1),
  odDrop: () => void send(0),
  odIdeas() {
    view.ideas = !view.ideas;
    hall.draw();
  },
  odAgain: () => hall.draw(),
  odTier(t) {
    view.tier = t;
    hall.draw();
  },
});
function openOrder(k, n, f) {
  const old = (guild.doc.od ?? []).find((o) => o.k === k && !o.c && (o.f ?? "") === f);
  view.order = { k, n: old?.n ?? n, f, no: old?.no ?? "", up: !!old?.up };
  hall.draw();
  $(".od12")?.scrollIntoView({ block: "nearest" });
  $("#odN")?.focus();
  $("#odN")?.select();
  void fillChestPrices([k]).then(() => ui.root && !$("#guild9")?.contains(document.activeElement) && hall.draw());
}
async function send(n) {
  const { order } = view;
  if (!order) return;
  const { k, f, no, up } = order;
  document.activeElement?.blur();
  // what is ordered here is crafted, unless the guild buys it otherwise
  const craft = f || guild.doc.wy?.[k] !== undefined ? undefined : isCrafted(guild.doc, k) || !!recipes?.has(itemOf(k).id);
  view.order = null;
  if (!(await act("order", { k, n, f, no: no.trim(), up, ...(craft !== undefined && { craft }) }))) view.order = order;
  hall.draw();
}
