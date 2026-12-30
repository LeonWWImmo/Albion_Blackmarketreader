// The bank: a page of its own over the island. On top a treasury with the player's silver, below it everything
// they own as one list: every item of every chest on every island, what it is worth, where it lies, how it
// changed and which city pays the most. The guild's island has its own bank with its chests only.
import { findInBank, fitsItem } from "../core/bankSearch.js";
import { guild } from "../core/guild.js";
import { chestAt, itemCity, kindsOf, placesOf } from "../core/places.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { loadChestItems } from "../core/items.js";
import { movesOf, noteWorth, wealth } from "../core/ledger.js";
import { afterTax } from "../core/market.js";
import { P, S, ST, chOf, chars, inGuild, save, setCh, storeOf as storeOwn, ui, withCh } from "../core/state.js";
import { q, register } from "./actions.js";
import { clearSel, redraw, switchCity } from "./app.js";
import { addChest, canChange, chestForm, fillChestPrices } from "./chests.js";
import { cameFrom, cvGo, openCv, places } from "./chestView.js";
import { $, copyTxt, inf, later, more, runNumbers } from "./kit.js";
import { DOWNLOAD, onReader, readerSays } from "./live.js";
import { changeStill, closeStage, furnish, openStage } from "./stage.js";

const FRESH = { q: "", at: null, kind: "all", tier: 0, item: null, msg: "", all: false, many: false, moved: false };
/**
 * at: what is open on the left, null for everything, else { ch, city } an island, { ch, city, key } a house (or the
 * bank) on it or { ch, city, key, j } a chest in there; kind, tier: of the items; item: the one picked; msg: what the pasted log brought; all: every row is drawn;
 * hit: which of the search's suggestions the arrow keys are on; many: only what lies in several chests; moved: only what changed lately. How it is sorted and drawn stays.
 */
const view = { ...FRESH, hit: 0, sort: "worth", back: false, tiles: false };
/** Sorting, each the way one wants it first; a second click turns it around. */
const SORT = {
  name: (a, b) => a.raw.localeCompare(b.raw),
  amount: (a, b) => b.n - a.n,
  moved: (a, b) => Math.abs(b.d * b.p) - Math.abs(a.d * a.p) || Math.abs(b.d) - Math.abs(a.d),
  each: (a, b) => b.p - a.p,
  city: (a, b) => (a.top?.[0] ?? "~").localeCompare(b.top?.[0] ?? "~") || SORT.worth(a, b),
  worth: (a, b) => b.n * b.p - a.n * a.p
};
/** Rows drawn at first: a full guild bank has hundreds. */
const ROWS = 80;
/** "Lately" is this long. */
const LATELY = 7 * 86_400_000;
const plural = (n, one) => `${fmtInt(n)} ${one}${n === 1 ? "" : "s"}`;
/** A place of the island shown as it is stored; looking adds nothing to the plan. */
const storeOf = (key) => ST[S.city]?.[key] ?? { chests: [], silver: 0 };

/** Every island with chests and the one shown, the most valuable first: { ch, city, name, houses, chests: [[house, chest]], v, at }. */
function islands() {
  const one = (ch, city, houses) => {
    const list = houses.map((h) => ({ ...h, ch, city }));
    const chests = list.flatMap((h) => h.chests.map((c) => [h, c]));
    const read = chests.flatMap(([, c]) => c.at ?? []);
    const who = chars().length > 1 && !inGuild() ? chOf(ch).n : "";
    return { ch, city, raw: who, name: `${city}${who ? `, ${esc(who)}` : ""}`, houses: list, chests, v: list.reduce((n, h) => n + h.v, 0), at: read.length ? Math.min(...read) : 0 };
  };
  if (inGuild()) return [one(S.ch, S.city, places())];
  const here = (x) => x.ch === S.ch && x.city === S.city;
  return chars()
    .flatMap((c) => withCh(c.id, () => Object.keys(P).map((city) => one(c.id, city, placesOf(city)))))
    .filter((x) => x.chests.length || here(x))
    .sort((a, b) => b.v - a.v);
}
/** Where a chest stands, in words; the bank's first tab is called like the bank. */
const whereOf = (h, c, isles) => [isles.length > 1 && isles.find((x) => x.ch === h.ch && x.city === h.city).name, h.n, c.n !== h.n && c.n].filter(Boolean).join(", ");
const isAt = (x, at = view.at) => !!at && x.ch === at.ch && x.city === at.city;
const goTo = (h, c) => `bankAt(${+h.ch},'${h.city}','${h.key}'${c ? `,${c.j}` : ""})`;

/** The chests of the choice on the left: [house, chest]. */
function chosen(isles) {
  if (!view.at) return isles.flatMap((x) => x.chests);
  const isle = isles.find((x) => isAt(x));
  const house = isle?.houses.find((h) => h.key === view.at.key);
  if (house && view.at.j == null) return house.chests.map((c) => [house, c]);
  const one = house && chestAt(isle.houses, house.key, view.at.j);
  if (one) return [one];
  if (view.at.key || !isle) view.at = isle ? { ch: isle.ch, city: isle.city } : null; // it was removed
  return isle ? isle.chests : isles.flatMap((x) => x.chests);
}
/** What was put in and taken out of the chests on screen, the newest first. */
function moves() {
  const { at } = view;
  const chest = at?.j != null && isAt({ ch: S.ch, city: S.city }) ? storeOf(at.key).chests[at.j]?.n : null;
  if (inGuild()) return (guild.doc.mv ?? []).filter((m) => !at?.key || (m.h === at.key && (at.j == null || m.b === chest)));
  return movesOf((m) => m.k !== "silver" && (!at || (m.ch === at.ch && m.c === at.city && (!at.key || (m.h === at.key && (at.j == null || m.b === chest))))));
}
/** The items of these chests, the same ones together: { key, id, img, raw, name, p, n, d: how it changed lately, top: [city, price], in: [[house, chest, n]] }. */
function together(chests) {
  const items = new Map();
  for (const [h, c] of chests)
    for (const x of c.items) {
      const o = items.get(x.key) ?? { ...x, n: 0, d: 0, top: itemCity(x.id)[0], in: [] };
      o.n += x.n;
      o.in.push([h, c, x.n]);
      items.set(x.key, o);
    }
  for (const m of moves()) if (m.at > Date.now() - LATELY && items.has(m.k)) items.get(m.k).d += m.n;
  return [...items.values()];
}

// ---- the parts

/** When it was read last: our program notes it, a pasted log does not. */
function state(c) {
  if (c.state === "new") return "Not opened yet";
  const n = c.items.length ? plural(c.items.length, "item") : "Empty";
  return c.at ? `${n}, read ${ago(c.at)}` : n;
}
function navHTML(isles) {
  const line = (on, go, name, sub, v, cls = "") => `<button class="bn9 ${on ? "on" : ""} ${cls}" data-click="${go}"${on ? ' aria-current="true"' : ""}><span><b>${name}</b><small>${sub}</small></span><em>${v ? fmt(v) : ""}</em></button>`;
  const chestsOf = (x) =>
    x.houses
      .filter((h) => h.key === "bank" || h.chests.length)
      .map((h) => {
        const rows = h.chests.map((c) => line(isAt(x) && view.at.key === h.key && view.at.j === c.j, goTo(h, c), c.n, `${state(c)}${c.b.length ? `, ${plural(c.b.length, "regear")}` : ""}`, c.v, `in ${c.items.length ? "" : "off"} ${c.state}`));
        const add = canChange() ? `<button class="bn9 in add" data-click="bankAdd('${h.key}')"><span class="ms">add</span>Add a chest</button>` : "";
        const on = isAt(x) && view.at.key === h.key && view.at.j == null;
        return `<button class="bh9 ${on ? "on" : ""}" data-click="${goTo(h)}">${h.n}${h.chests.length > 1 ? `<small>${h.chests.length}</small>` : ""}</button>${rows.join("")}${h.key === "bank" ? add : ""}`;
      })
      .join("");
  const all = isles.reduce((n, x) => n + x.chests.length, 0);
  const top = line(!view.at, "bankAt()", "Everything", inGuild() || isles.length < 2 ? plural(all, "chest") : `${plural(all, "chest")} on ${isles.length} islands`, isles.reduce((n, x) => n + x.v, 0));
  // one island needs no line of its own; of several, only the picked one shows its chests
  const rest = isles.length < 2 ? chestsOf(isles[0]) : isles.map((x) => `${line(isAt(x) && !view.at.key, `bankAt(${+x.ch},'${x.city}')`, x.name, `${plural(x.chests.length, "chest")}${x.at ? `, oldest look ${ago(x.at)}` : ""}`, x.v, "isle")}${isAt(x) ? chestsOf(x) : ""}`).join("");
  return `<nav class="bk9-n" aria-label="Chests">${top}${rest}</nav>`;
}
const everything = () => wealth().all;
const number = (n, key, as = "") => `<span data-n="${Math.round(n)}" data-key="${key}" data-as="${as}">${as ? fmt(n) : fmtInt(n)}</span>`;
/** The silver in the player's pocket: read by our program, else typed in, with the way to have it read. */
function silverHTML() {
  const { money } = chOf(S.ch);
  const says = readerSays();
  if (money) return `<b>${number(money.silver, `silver${S.ch}`)}</b><small>${money.gold ? `and ${fmtInt(money.gold)} gold, ` : ""}read ${ago(money.at)}</small>`;
  const how = says.blind
    ? `Your program is too old to read it. <a class="tl9" href="${DOWNLOAD}" download>Download the new one</a>`
    : says.on
      ? "Step onto your island in the game, then it is here by itself."
      : `Type it in, or <button class="tl9" data-click="closeBank();openReader()">let the game fill it in</button>`;
  return `<b><input inputmode="numeric" aria-label="Your silver" placeholder="0" value="${storeOf("bank").silver ? fmtInt(storeOf("bank").silver) : ""}" data-change="setPurse(this.value)" data-enter=""></b><small>${how}</small>`;
}
function headHTML(isles) {
  const items = isles.reduce((n, x) => n + x.v, 0);
  if (inGuild()) {
    const inBank = isles[0].houses.find((h) => h.key === "bank").v;
    return `<div class="bt9 night"><div><span>In the bank</span><b>${number(inBank, "bank", "short")}</b></div><div class="big"><span>Stored by your guild</span><b>${number(items, "all")}</b><small>at today's prices</small></div><div><span>In the houses</span><b>${number(items - inBank, "houses", "short")}</b></div></div>`;
  }
  const name = chars().length > 1 ? `${esc(chOf(S.ch).n)}'s silver` : "Your silver";
  const chests = isles.reduce((n, x) => n + x.chests.length, 0);
  return `<div class="bt9 night"><div><span>In your chests</span><b>${number(items, "items", "short")}</b><small>${isles.length > 1 ? `${plural(chests, "chest")} on ${isles.length} islands` : plural(chests, "chest")}</small></div>
    <div class="big"><span>${name}</span>${silverHTML()}</div>
    <div><span>All you own ${inf("Your silver and what lies in the chests of all your islands and characters, at today's prices. The ranking shows others this total, never what it is made of.")}</span><b>${number(everything(), "all", "short")}</b><small>silver and chests</small></div></div>`;
}
/** The three things worth the most: they stand in the treasury. */
function treasuresHTML(isles) {
  return together(isles.flatMap((x) => x.chests))
    .filter((x) => x.p && x.n > 0)
    .sort(SORT.worth)
    .slice(0, 3)
    .map((x) => `<button class="wp9" data-click="bankShow(${q(x.key)})" title="${x.name}"><img src="${icon(esc(x.id), 217)}" alt=""><em>${fmt(x.n * x.p)}</em></button>`)
    .join("");
}
/** Shows an item of the treasury up close in the list. */
function pickTreasure(key) {
  Object.assign(view, FRESH, { item: key });
  draw();
  $("#bankR .bi9")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
const sign = (n) => (n ? `<span class="${n > 0 ? "up" : ""}">${n > 0 ? "+" : "−"}${fmtInt(Math.abs(n))}</span>` : "–");
/** The page of an item in the Price Checker; its address is the plain name. */
const priceLink = (x) => `/prices/${x.key.split("|")[0].toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}${+x.key.split("|")[1] ? `?e=${+x.key.split("|")[1]}` : ""}`;
/** Where the price of an item comes from, in words. */
const HOW = {
  offer: () => "the cheapest offer today",
  sales: (x) => `what it sold for lately (${fmtInt(x.sold)} in 60 days), hardly anybody offers one today`,
  bid: () => "only a buy order, nobody sells it",
  npc: () => "at the merchant in game",
  own: () => "your price"
};
const how = (x) => HOW[x.src]?.(x) ?? "";
/** A price that is not simply today's offer is marked, the reason is its title. */
const priceOf = (x, n) => (x.src === "offer" || x.src === "npc" ? fmt(n) : `<i class="gs9" title="${how(x)}">${fmt(n)}</i>`);
/** The player's own price for an item; it only counts on this page. */
const ownPrice = (x) =>
  inGuild()
    ? ""
    : `<label class="op9"><span>Your price each ${inf("You know better what it is worth? Type 150m. It counts here and in your total. The ranking always takes the market's price. Empty it to go back.")}</span><input class="inp" inputmode="decimal" placeholder="${x.src === "own" || !x.p ? "e.g. 150m" : fmt(x.p)}" value="${x.src === "own" ? fmt(x.p) : ""}" data-change="bankPrice(${q(x.key)},this.value)" data-enter=""></label>`;
/** An item up close, below its row: where it lies, what every city pays, what came and went. */
function itemHTML(x, isles) {
  const lies = [...x.in].sort((a, b) => b[2] - a[2]).map(([h, c, n]) => `<button data-click="${goTo(h, c)}"><span>${whereOf(h, c, isles)}<small>${c.at ? `read ${ago(c.at)}` : ""}</small></span><b class="num">${fmtInt(n)}</b></button>`);
  const cities = itemCity(x.id);
  const pays = cities.map(([city, p], i) => `<div class="${i ? "" : "top"}"><span>${city}<small>${fmtInt(p)} each</small></span><b class="num">${fmt(x.n * afterTax(p))}</b></div>`);
  const went = moves().filter((m) => m.k === x.key).slice(0, 6).map((m) => `<div><span>${m.w ? `${esc(m.w)}, ` : isles.length > 1 ? `${m.c}, ` : ""}${esc(m.b)}<small>${ago(m.at)}</small></span><b class="num">${sign(m.n)}</b></div>`);
  const part = (title, tip, rows, none) => `<section><h4>${title}${tip ? ` ${inf(tip)}` : ""}</h4>${rows.length ? rows.join("") : `<p>${none}</p>`}</section>`;
  return `<div class="bi9"><header><img src="${icon(esc(x.img), 217)}" alt=""><div><b>${x.name}</b><small>${plural(x.n, "piece")}${x.p ? `, ${fmtInt(x.p)} each${x.n > 1 ? `, ${fmtInt(Math.round(x.n * x.p))} together` : ""}` : ", no price today"}</small>${x.p ? `<small class="hw ${x.src}">${how(x)[0].toUpperCase()}${how(x).slice(1)}</small>` : ""}${x.id === x.key ? "" : `<a class="tl8" href="${esc(priceLink(x))}" target="_blank" rel="noopener">Prices in every city</a>`}</div>${ownPrice(x)}<button class="ib" data-click="bankItem(null)" aria-label="Close this item"><span class="ms">close</span></button></header>
    <div class="bi9-g">${part("Where it lies", "", lies)}${part("Sell all of it in", `What a sell order at the cheapest price of today leaves after ${S.premium ? "4" : "8"}% tax and the setup fee. Selling many of one thing at once lowers its price.`, pays, "Nobody sells it today.")}${part("What came and went", inGuild() ? "From the chest logs your officers paste." : "What changed between two looks into a chest while the game is connected, or in a chest log you pasted.", went, "No change noted yet.")}</div></div>`;
}
/** The items on screen, for a click on one of them. */
let shown = [];
function rowHTML(x, i, isles) {
  const [h, c] = x.in[0];
  const where = x.in.length > 1 ? `${x.in.length} chests` : whereOf(h, c, view.at ? [] : isles);
  const on = view.item === x.key;
  if (view.tiles) return `<button class="bk-tile ${on ? "on" : ""}" aria-expanded="${on}" data-click="bankItem(${i})" title="${x.name}, ${where}"><span><img src="${icon(esc(x.id), 96)}" alt="${x.name}" loading="lazy"><i class="num">${x.n < 1e4 ? fmtInt(x.n) : fmt(x.n)}</i></span><b class="num">${x.p ? priceOf(x, x.n * x.p) : "–"}</b></button>`;
  return `<button class="bk-row ${on ? "on" : ""}" aria-expanded="${on}" data-click="bankItem(${i})"><img src="${icon(esc(x.id), 64)}" alt="" loading="lazy"><span class="nm"><b>${x.name}</b><small>${where}</small></span><span class="num">${fmtInt(x.n)}</span><span class="num w mv">${sign(x.d)}</span><span class="num w">${x.p ? priceOf(x, x.p) : "–"}</span><span class="w">${x.top ? x.top[0] : "–"}</span><b class="num">${x.p ? fmt(x.n * x.p) : "–"}</b></button>`;
}
/** Everything below the search: filters, the sum, the items. */
function itemsHTML() {
  const isles = islands();
  const items = together(chosen(isles));
  if (!items.length) return `<div class="no9">${emptyHTML(isles)}</div>`;
  const tierOf = (x) => +(/^T(\d)/.exec(x.id)?.[1] ?? 0);
  const tiers = [...new Set(items.map(tierOf))].filter(Boolean).sort();
  if (!tiers.includes(view.tier)) view.tier = 0;
  const counts = { many: items.filter((x) => x.in.length > 1).length, moved: items.filter((x) => x.d).length };
  for (const k of ["many", "moved"]) if (!counts[k]) view[k] = false;
  const hits = items.filter(
    (x) => (!view.many || x.in.length > 1) && (!view.moved || x.d) && (!view.tier || tierOf(x) === view.tier) && fitsItem(view.q, `${x.raw} t${tierOf(x)}`, x.in.map(([h, c]) => `${c.raw} ${h.raw} ${h.city}`))
  );
  const kinds = kindsOf(items);
  const found = kindsOf(hits);
  if (!kinds.some((k) => k.k === view.kind)) view.kind = "all";
  const picks = found.find((k) => k.k === view.kind)?.ids;
  shown = hits.filter((x) => view.kind === "all" || picks?.has(x.id)).sort(SORT[view.sort]);
  if (view.back) shown.reverse();

  const chip = (on, go, name, v, tip = "") => `<button class="${on ? "on" : ""}" aria-pressed="${on}" data-click="${go}"${tip ? ` title="${tip}"` : ""}>${name}${v ? `<b>${v}</b>` : ""}</button>`;
  const of = (k) => fmt(found.find((x) => x.k === k)?.v ?? 0);
  const chips = [
    ...(kinds.length > 1 ? [chip(view.kind === "all", "bankKind('all')", "All"), ...kinds.map((k) => chip(view.kind === k.k, `bankKind('${k.k}')`, k.name, of(k.k)))] : []),
    tiers.length > 1 ? `<select aria-label="Tier" data-change="bankTier(this.value)"><option value="0">All tiers</option>${tiers.map((t) => `<option value="${t}"${t === view.tier ? " selected" : ""}>Tier ${t}</option>`).join("")}</select>` : "",
    counts.many ? chip(view.many, "bankOnly('many')", "In several chests", counts.many, "The same thing in more than one chest: put it together and save space") : "",
    counts.moved ? chip(view.moved, "bankOnly('moved')", "Changed this week", counts.moved, "What you put in or took out in the last 7 days") : ""
  ].join("");
  const filters = chips && `<div class="bc9">${chips}</div>`;
  if (!shown.length) return `${filters}<div class="no9">Nothing like that in here.<button class="btn" data-click="bankClear()">Show everything</button></div>`;

  const worth = shown.reduce((n, x) => n + x.n * x.p, 0);
  const sold = shown.reduce((n, x) => n + x.n * (x.top ? afterTax(x.top[1]) : 0), 0);
  const sum = `<div class="bk-tot"><span><b>${fmtInt(shown.length)}</b> ${shown.length === 1 ? "item" : "items"}</span><span><b>${fmt(worth)}</b> worth</span><span><b>${fmt(sold)}</b> when sold ${inf("What sell orders leave after tax and fee when each thing goes to the city that pays the most for it. Selling many of one thing at once lowers its price.")}</span><button class="tl8" data-click="bankCopy(this)">Copy the list</button></div>`;
  const col = (k, name, cls) => `<button class="${cls} ${view.sort === k ? "on" : ""}" data-click="bankSort('${k}')" title="Sort by it">${name}${view.sort === k ? `<span class="ms">${(k === "name" || k === "city") !== view.back ? "arrow_upward" : "arrow_downward"}</span>` : ""}</button>`;
  const head = `<div class="bk-row hd"><span></span>${col("name", "Item", "nm")}${col("amount", "Amount", "num")}${col("moved", "7 days", "num w mv")}${col("each", "Each", "num w")}${col("city", "Pays the most", "w")}${col("worth", "Worth", "num")}</div>`;
  const few = view.all ? shown : shown.slice(0, ROWS);
  const list = few.map((x, i) => rowHTML(x, i, isles) + (x.key === view.item ? itemHTML(x, isles) : "")).join("");
  return `${filters}${sum}${view.tiles ? `<div class="bk-tiles">${list}</div>` : `<div class="bk-tab${inGuild() ? " gd" : ""}">${head}${list}</div>`}${few.length < shown.length ? `<button class="btn wide" data-click="bankAll()">Show all ${fmtInt(shown.length)}</button>` : ""}`;
}
function emptyHTML(isles) {
  if (!isles.some((x) => x.v || x.chests.some(([, c]) => c.items.length)))
    return `Nothing stored here yet.<small>${inGuild() ? "Officers fill the chests from the chest log of the game." : "Connect the game and open your chests there, then they fill themselves. Or add a chest and paste its log."}</small>${inGuild() || !canChange() ? "" : '<button class="btn primary" data-click="closeBank();openReader()">Connect the game</button>'}`;
  if (view.at?.j == null) return view.at?.key ? "Nothing lies in here." : "The chests of this island are empty.";
  const [, c] = chosen(isles)[0];
  return c.state === "new" ? "Not opened yet.<small>Open this chest once in the game while it is connected, then it is here.</small>" : "This chest is empty.";
}
/** What is open: its name and, for a chest one may change, renaming it, its log and removing it. */
function toolsHTML(isles) {
  const { at } = view;
  if (!at) return "";
  const isle = isles.find((x) => isAt(x));
  if (!at.key) return `<div class="bm9"><b>${isle.name}</b></div>`;
  if (at.j == null) return `<div class="bm9"><b>${isle.houses.find((h) => h.key === at.key).n}</b></div>`;
  const [h, c] = chosen(isles)[0];
  const show = `<button class="tl8" data-click="bankMap('${h.key}',${c.j})">Show it on the island</button>`;
  // only the island shown can be changed; the game may have gone on to another one
  if (!canChange() || !isAt({ ch: S.ch, city: S.city })) return `<div class="bm9"><b>${c.n}</b></div>`;
  const form = chestForm(h.key, c.j, view.msg, "bank");
  return `<div class="bm9"><div><label><input maxlength="24" value="${c.n}" aria-label="Chest name" spellcheck="false" data-change="renameChest('${h.key}',${c.j},this.value)" data-enter=""><span class="ms">edit</span></label>${show}</div>${form.chips}${more("Fill or remove it", form.log + form.cut)}</div>`;
}

// ---- the search: what one can open right away

/** The suggestions on screen, for the arrow keys and a click: [go, html]. */
let hits = [];
function hitsHTML() {
  hits = [];
  if (!view.q.trim()) return "";
  const isles = islands();
  const f = findInBank(isles, together(isles.flatMap((x) => x.chests)).sort(SORT.worth), view.q);
  const many = isles.length > 1;
  const line = (go, img, name, sub, v) => {
    const i = hits.push(go) - 1;
    return `<button role="option" id="bh-${i}" class="${i === view.hit ? "on" : ""}" aria-selected="${i === view.hit}" tabindex="-1" data-click="bankHit(${i})">${img}<span><b>${name}</b><small>${sub}</small></span><em>${v}</em></button>`;
  };
  const sign = (name) => `<i class="ms">${name}</i>`;
  const part = (title, { list, more }, draw) => (list.length ? `<h5>${title}${more ? `<small>${fmtInt(more)} more, keep typing</small>` : ""}</h5>${list.map(draw).join("")}` : "");
  const peek = (c) => (c.items.length ? `<img src="${icon(esc(c.items[0].id), 64)}" alt="">` : sign("inventory_2"));
  const html =
    part("Chests", f.chests, ({ h, c }) => line(["at", h.ch, h.city, h.key, c.j], peek(c), c.n, [many && isles.find((x) => isAt(h, x)).name, h.n, state(c)].filter(Boolean).join(", "), c.v ? fmt(c.v) : "")) +
    part("Houses, banks, islands", f.places, ({ x, h }) => (h ? line(["at", h.ch, h.city, h.key], sign(h.key === "bank" ? "storefront" : "home"), h.n, [many && x.name, plural(h.chests.length, "chest")].filter(Boolean).join(", "), h.v ? fmt(h.v) : "") : line(["at", x.ch, x.city], sign("sailing"), x.name, plural(x.chests.length, "chest"), x.v ? fmt(x.v) : ""))) +
    part("Items", f.items, ({ x }) => line(["item", x.key], `<img src="${icon(esc(x.id), 64)}" alt="">`, x.name, x.in.length > 1 ? `${x.in.length} chests` : whereOf(...x.in[0], isles), `${fmtInt(x.n)}×`));
  if (view.hit >= hits.length) view.hit = 0;
  return html || "<p>No chest, house or item is called like that.</p>";
}
function drawHits() {
  $("#bankH").innerHTML = hitsHTML();
  $("#bankQ").setAttribute("aria-expanded", String(!!hits.length));
}
/** Opens a suggestion: a chest, a house, an island or an item. */
function openHit(i) {
  const [kind, ...to] = hits[i] ?? [];
  if (!kind) return;
  $("#bankQ")?.blur();
  view.q = "";
  if (kind === "item") return pickTreasure(...to);
  goAt(...to);
}
/** Arrows choose a suggestion, Enter opens it. */
function onSearchKey(e) {
  if (e.key === "Enter") {
    e.preventDefault();
    return openHit(view.hit);
  }
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!by || !hits.length) return;
  e.preventDefault();
  view.hit = (view.hit + by + hits.length) % hits.length;
  document.querySelectorAll("#bankH button").forEach((b, i) => {
    b.classList.toggle("on", i === view.hit);
    b.setAttribute("aria-selected", String(i === view.hit));
    if (i === view.hit) b.scrollIntoView({ block: "nearest" });
  });
  $("#bankQ").setAttribute("aria-activedescendant", `bh-${view.hit}`);
}

// ---- drawing

/** Its entrance only plays on the first visit. */
let entered = false;
const numbers = new Map();
/** From how much silver on the treasury is fuller. */
const HEAPS = [1, 3e6, 15e6, 60e6, 250e6];
const heapOf = (v) => HEAPS.filter((x) => v >= x).length;

function draw() {
  const el = $("#bank9");
  if (!el) return;
  const top = el.scrollTop;
  const nav = $("#bank9 .bk9-n");
  const [down, along] = [nav?.scrollTop ?? 0, nav?.scrollLeft ?? 0];
  const isles = islands();
  chosen(isles);
  const heap = heapOf(inGuild() ? isles[0].v : everything());
  el.style.setProperty("--heap", heap);
  changeStill(el, `vault${heap}`);
  const way = (on, sign, name) => `<button class="${view.tiles === on ? "on" : ""}" aria-pressed="${view.tiles === on}" aria-label="${name}" title="${name}" data-click="bankTiles(${on})"><span class="ms">${sign}</span></button>`;
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeBank()" aria-label="Close"><span class="ms">close</span></button><div class="tz9 night">${treasuresHTML(isles)}</div>
    <div class="bk9"><header class="night"><div><h2>Bank</h2><small>${inGuild() ? `${esc(ui.visit.d.n)}, guild island` : "Everything you own, on every island"}</small></div></header>${headHTML(isles)}
    <div class="bk9-m">${navHTML(isles)}<div class="bk9-r">
      <div class="bf9"><div class="bq9"><span class="ms">search</span><input class="search" type="search" id="bankQ" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="bankH" placeholder="${innerWidth > 700 ? "Chest 23, a house, a bank or an item" : "Chest 23 or an item"}" aria-label="Search the chests" value="${esc(view.q)}" data-input="bankFind(this.value)"><kbd>/</kbd><div id="bankH" role="listbox" aria-label="Found"></div></div><div class="seg">${way(false, "view_list", "As a list")}${way(true, "grid_view", "As pictures")}</div></div>
      ${toolsHTML(isles)}<div id="bankR">${itemsHTML()}</div></div></div></div>`;
  el.scrollTop = top;
  Object.assign($("#bank9 .bk9-n"), { scrollTop: down, scrollLeft: along });
  $("#bankQ").onkeydown = onSearchKey;
  runNumbers(el, numbers, el.classList.contains("enter") ? 1300 : 0);
}
function drawItems() {
  $("#bankR").innerHTML = itemsHTML();
}

/** Prices of what lies on every island, then the day is noted. */
async function fillAll() {
  const stores = Object.assign({}, ...chars().flatMap((c) => withCh(c.id, () => Object.keys(P).map((city) => Object.fromEntries(Object.entries(ST[city] ?? {}).map(([k, s]) => [`${c.id}|${city}|${k}`, s]))))));
  try {
    for (let i = 0; i < 6 && (await loadChestItems(ui.region, stores)); i++); // up to 300 items a call
    if (!ui.root) return;
    noteWorth();
    renderBank();
  } catch {
    // no prices right now: the day is noted another time, better none than a wrong one
  }
}
let noting = false;
/** Notes what the player owns today, once the prices are there; also when only the game changed something. */
export function noteDay(ms = 6000) {
  if (noting) return;
  noting = true;
  later(() => {
    noting = false;
    if (!ui.visit && !ui.trial) void fillAll();
  }, ms);
}
export const resetBank = () => (noting = false);

/** Draws the open page again after a change; what the player is typing is left alone. */
export function renderBank() {
  const el = $("#bank9");
  if (!el) return;
  const field = document.activeElement;
  const log = $("#logIn");
  if (el.contains(field) && field.id === "bankQ") return void drawItems();
  if ((el.contains(field) && /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName)) || (log && el.contains(log) && log.value)) return;
  draw();
}

export function openBank() {
  if (ui.visit && !inGuild()) return;
  Object.assign(view, FRESH);
  clearSel();
  redraw();
  if (!$("#bank9")) {
    numbers.clear();
    const el = openStage("bank9", "Bank", { full: true });
    if (!entered) {
      el.classList.add("enter");
      later(() => el.classList.remove("enter"), 3200);
    }
    entered = true;
    furnish(el, `vault${heapOf(inGuild() ? places().reduce((n, h) => n + h.v, 0) : everything())}`);
  }
  draw();
  onReader(renderBank);
  if (inGuild()) void fillChestPrices();
  else void fillAll();
}
export function closeBank() {
  closeStage("bank9");
}
/** Escape: first the picked item and the search, then the page. False when it is not open. */
export function escapeBank() {
  if (!$("#bank9")) return false;
  if (view.item || view.q) {
    Object.assign(view, { item: null, q: "" });
    draw();
  } else closeBank();
  return true;
}
/** What the pasted log brought, shown next to it. */
export function bankSays(msg) {
  view.msg = msg;
  draw();
}

/** "50m", "1.5b", "250,000" -> silver. */
export function silverOf(text) {
  const [, n, unit] = /^\s*([\d.,'\s]+?)\s*([kmb]?)\s*$/i.exec(text) ?? [];
  if (!n) return 0;
  const plain = unit ? +n.replace(",", ".").replace(/[\s']/g, "") : +n.replace(/\D/g, "");
  return Math.min(1e13, Math.round((plain || 0) * ({ k: 1e3, m: 1e6, b: 1e9 }[unit.toLowerCase()] ?? 1)));
}

/** Opens everything (no arguments), an island, a house or a chest: that island is shown then, so it can be changed. */
function goAt(ch, city, key, j) {
  if (city && !inGuild()) {
    const other = !isAt({ ch: S.ch, city: S.city }, { ch, city });
    if (ch !== S.ch) setCh(ch);
    if (other) switchCity(city);
  }
  Object.assign(view, { at: city ? { ch, city, ...(key && { key, ...(j != null && { j }) }) } : null, item: null, msg: "", all: false });
  draw();
  // of a hundred chests the open one is in sight
  const nav = $("#bank9 .bk9-n");
  const on = nav.querySelector(".on");
  if (on && (on.offsetTop < nav.scrollTop || on.offsetTop + on.offsetHeight > nav.scrollTop + nav.clientHeight)) nav.scrollTop = on.offsetTop - nav.clientHeight / 3;
}
/** Changes what is seen and draws the items again. */
function look(change) {
  Object.assign(view, { item: null, all: false }, change);
  drawItems();
}
register({
  openBank,
  closeBank,
  bankShow: pickTreasure,
  bankAt: goAt,
  bankHit: openHit,
  bankPrice(key, text) {
    const p = silverOf(text);
    if (p) (S.px ??= {})[key] = p;
    else if (S.px) delete S.px[key];
    save();
    draw();
  },
  bankAdd(key) {
    const j = addChest(key, false);
    if (j < 0) return;
    Object.assign(view, FRESH, { at: { ch: S.ch, city: S.city, key, j } });
    draw();
    $("#bank9 .bm9 details")?.setAttribute("open", "");
    $("#bank9 .bm9 input")?.select();
  },
  bankMap(key, j) {
    const was = { ...view };
    closeBank();
    openCv();
    cvGo(key, j);
    cameFrom("bank", () => {
      openBank();
      Object.assign(view, was);
      draw();
    });
  },
  bankFind(text) {
    look({ q: text, hit: 0 });
    drawHits();
  },
  bankKind: (kind) => look({ kind }),
  bankTier: (tier) => look({ tier: +tier }),
  bankOnly: (k) => look({ [k]: !view[k] }),
  bankClear() {
    Object.assign(view, FRESH);
    draw();
  },
  bankTiles(tiles) {
    view.tiles = tiles;
    draw();
  },
  bankSort(k) {
    look({ sort: k, back: view.sort === k && !view.back });
  },
  bankItem(i) {
    const key = i === null ? null : (shown[i]?.key ?? null);
    view.item = key === view.item ? null : key;
    drawItems();
  },
  bankCopy(btn) {
    const rows = shown.map((x) => [x.raw, x.n, Math.round(x.p), Math.round(x.n * x.p), x.top?.[0] ?? "", x.in.map(([h, c, n]) => `${h.city} ${h.raw} ${c.raw}: ${n}`).join("; ")]);
    void copyTxt([["Item", "Amount", "Each", "Worth", "Pays the most", "Where"], ...rows].map((r) => r.join("\t")).join("\n"), btn);
  },
  setPurse(text) {
    storeOwn("bank").silver = Math.min(1e12, silverOf(text));
    save();
    draw();
  },
  bankAll() {
    view.all = true;
    drawItems();
  }
});
