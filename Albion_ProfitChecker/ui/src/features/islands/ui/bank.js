// The bank: a page of its own over the island. On top a treasury (engine/treasury.js) with the player's silver,
// below it everything that is stored on the island, in the bank and in the houses. Search and kinds of items, one chest or all of them, what an item is worth, where it lies and
// which city pays the most for it. The same page for the guild's island.
import { chestAt, itemCity, kindsOf, sellAll } from "../core/places.js";
import { storedIn } from "../core/calc.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { P, S, ST, chOf, chars, inGuild, owned, save, storeOf as storeOwn, ui, withCh } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, redraw } from "./app.js";
import { addChest, canChange, chestForm, fillChestPrices } from "./chests.js";
import { places } from "./chestView.js";
import { $, inf, later, more, runNumbers } from "./kit.js";
import { DOWNLOAD, onReader, readerSays } from "./live.js";
import { closeStage, furnish, openStage } from "./stage.js";

const FRESH = { q: "", at: "all", kind: "all", sort: "worth", item: null, msg: "", all: false };
/** Search text, the chest open ("bank|0", or "all"), the kind of items, the order, the item picked, what the pasted log brought, whether every tile is shown. */
const view = { ...FRESH };
const SORT = {
  worth: ["Worth", (a, b) => b.n * b.p - a.n * a.p],
  amount: ["Amount", (a, b) => b.n - a.n],
  name: ["Name", (a, b) => a.raw.localeCompare(b.raw)]
};
/** Tiles drawn at first: a full guild bank has hundreds. */
const TILES = 120;
const plural = (n, one) => `${fmtInt(n)} ${one}${n === 1 ? "" : "s"}`;
/** A place as it is stored; looking adds nothing to the plan. */
const storeOf = (key) => ST[S.city]?.[key] ?? { chests: [], silver: 0 };
const keyOf = (h, c) => `${h.key}|${c.j}`;

/** The chests of the choice on the left: [house, chest]. */
function chosen(list) {
  const all = list.flatMap((h) => h.chests.map((c) => [h, c]));
  if (view.at === "all") return all;
  const [key, j] = view.at.split("|");
  const one = chestAt(list, key, +j);
  if (one) return [one];
  view.at = "all"; // it was removed
  return all;
}
/** The items of these chests, the same ones together: { key, id, img, raw, p, n, in: [[house, chest, n]] }. */
function together(chests) {
  const items = new Map();
  for (const [h, c] of chests)
    for (const x of c.items) {
      const o = items.get(x.key) ?? { ...x, n: 0, in: [] };
      o.n += x.n;
      o.in.push([h, c, x.n]);
      items.set(x.key, o);
    }
  return [...items.values()];
}

// ---- the parts

/** When it was read last: our program notes it, a pasted log does not. */
function state(h, c) {
  const { at, g } = storeOf(h.key).chests[c.j] ?? {};
  if (g && !at) return "Not opened yet";
  const n = c.items.length ? plural(c.items.length, "item") : "Empty";
  return at ? `${n}, read ${ago(at)}` : n;
}
function navHTML(list, total) {
  const line = (at, name, sub, v, off) => `<button class="bn9 ${view.at === at ? "on" : ""} ${off ? "off" : ""}" data-click="bankAt('${at}')"><span><b>${name}</b><small>${sub}</small></span><em>${v ? fmt(v) : ""}</em></button>`;
  const houses = list
    .filter((h) => h.key === "bank" || h.chests.length)
    .map((h) => {
      const rows = h.chests.map((c) => line(keyOf(h, c), c.n, `${state(h, c)}${c.b.length ? `, ${plural(c.b.length, "regear")}` : ""}`, c.v, !c.items.length));
      const add = canChange() ? `<button class="bn9 add" data-click="bankAdd('${h.key}')"><span class="ms">add</span>Add a chest</button>` : "";
      return `<div class="bh9">${h.n}</div>${rows.join("")}${h.key === "bank" ? add : ""}`;
    });
  return `<nav class="bk9-n" aria-label="Chests">${line("all", "Everything", plural(list.reduce((n, h) => n + h.chests.length, 0), "chest"), total)}${houses.join("")}</nav>`;
}
/** The silver a character has: as the game said, else what the player typed in. */
const purse = (c) => c.money?.silver ?? withCh(c.id, () => Object.values(ST).reduce((n, city) => n + Object.values(city).reduce((sum, s) => sum + (+s.silver || 0), 0), 0));
const itemsOf = (city) => storedIn(city).reduce((n, x) => n + x.items, 0);
/** Everything the player has: the silver and the chests of every island and character. */
const everything = () => chars().reduce((sum, c) => sum + purse(c) + withCh(c.id, () => Object.keys(P).reduce((n, city) => n + itemsOf(city), 0)), 0);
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
function headHTML(list) {
  const items = list.reduce((n, h) => n + h.v, 0);
  const inBank = list.find((h) => h.key === "bank").v;
  if (inGuild())
    return `<div class="bt9"><div><span>In the bank</span><b>${number(inBank, "bank", "short")}</b></div><div class="big"><span>Stored by your guild</span><b>${number(items, "all")}</b><small>at today's prices</small></div><div><span>In the houses</span><b>${number(items - inBank, "houses", "short")}</b></div></div>`;
  const name = chars().length > 1 ? `${esc(chOf(S.ch).n)}'s silver` : "Your silver";
  return `<div class="bt9"><div><span>In your chests</span><b>${number(items, `items${S.city}`, "short")}</b><small>in ${S.city}</small></div>
    <div class="big"><span>${name}</span>${silverHTML()}</div>
    <div><span>All you own ${inf("Your silver and what lies in the chests of all your islands and characters, at today's prices. Only you see this.")}</span><b>${number(everything(), "all", "short")}</b><small>${plural(owned().length || 1, "island")}</small></div></div>`;
}
/** The three things worth the most, for the treasury. */
function treasures(list) {
  return together(list.flatMap((h) => h.chests.map((c) => [h, c])))
    .filter((x) => x.p && x.n > 0)
    .sort(SORT.worth[1])
    .slice(0, 3)
    .map((x) => ({
      key: x.key,
      node() {
        const b = document.createElement("button");
        b.className = "wp9";
        b.tabIndex = -1; // it is in the list below too
        b.title = x.name.replace(/&#39;|&amp;/g, (c) => (c === "&amp;" ? "&" : "'"));
        b.innerHTML = `<img src="${icon(esc(x.id), 217)}" alt=""><em>${fmt(x.n * x.p)}</em>`;
        b.onclick = () => pickTreasure(x.key);
        return b;
      }
    }));
}
/** Shows an item of the heap up close in the list. */
function pickTreasure(key) {
  Object.assign(view, { at: "all", kind: "all", q: "", item: key });
  draw();
  $("#bankR")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
/** An item up close: where it lies, and which city pays the most. */
function itemHTML(x) {
  const lies = x.in.map(([h, c, n]) => `<button class="tl8" data-click="bankAt('${keyOf(h, c)}')">${h.n}, ${c.n} <i>${fmtInt(n)}×</i></button>`).join("");
  const cities = itemCity(x.id).slice(0, 3);
  const pays = cities.length ? cities.map(([city, p]) => `<span>${city} <b>${fmtInt(p)}</b></span>`).join("") : "<span>Nobody sells it today</span>";
  return `<div class="bi9"><img src="${icon(esc(x.img), 217)}" alt=""><div><b>${x.name}</b><small>${fmtInt(x.n)}×${x.p ? `, ${fmtInt(x.p)} each, ${fmt(x.n * x.p)} together` : ", no price today"}</small></div><div><small>Lies in</small>${lies}</div><div><small>Sells highest in</small>${pays}</div><button class="ib" data-click="bankItem(null)" aria-label="Close this item"><span class="ms">close</span></button></div>`;
}
const tile = (x, i) => `<button class="bx9 ${view.item === x.key ? "on" : ""}" style="--i:${Math.min(i, 30)}" data-click="bankItem(${i})" title="${x.name}"><span><img src="${icon(esc(x.id), 96)}" alt="" loading="lazy"><em>${x.n > 9999 ? fmt(x.n) : fmtInt(x.n)}</em></span><small>${x.p ? fmt(x.n * x.p) : "–"}</small></button>`;

/** The items on screen, for a click on a tile. */
let shown = [];
/** What stands on the right below the search: kinds, the picked item, the tiles. */
function itemsHTML() {
  const items = together(chosen(places()));
  const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = items.filter((x) => words.every((w) => `${x.raw} ${x.id.slice(0, 2)}`.toLowerCase().includes(w)));
  const kinds = kindsOf(hits);
  if (!kinds.some((k) => k.k === view.kind)) view.kind = "all";
  shown = hits.filter((x) => view.kind === "all" || kinds.find((k) => k.k === view.kind).ids.has(x.id)).sort(SORT[view.sort][1]);
  const picked = shown.find((x) => x.key === view.item);
  const chip = (k, name, v) => `<button class="${view.kind === k ? "on" : ""}" data-click="bankKind('${k}')">${name}<b>${fmt(v)}</b></button>`;
  const chips = kinds.length > 1 ? `<div class="bc9">${chip("all", "All", kinds.reduce((n, k) => n + k.v, 0))}${kinds.map((k) => chip(k.k, k.name, k.v)).join("")}</div>` : "";
  if (!items.length) return `<div class="no9">${emptyHTML()}</div>`;
  if (!shown.length) return `<div class="no9">Nothing called “${esc(view.q)}” in here.${view.at === "all" ? "" : '<button class="btn" data-click="bankAt(\'all\')">Search in every chest</button>'}</div>`;
  const few = view.all ? shown : shown.slice(0, TILES);
  const cities = sellAll(shown).slice(0, 3);
  const best = cities.length && shown.some((x) => x.p) ? `<div class="bs9"><small>Sold in one city ${inf("The cheapest sell order of today in that city for every item shown, before tax. Items nobody sells there are left out.")}</small>${cities.map((c, i) => `<span class="${i ? "" : "top"}">${c.city} <b>${fmt(c.v)}</b>${c.n < shown.length ? `<i>${c.n} of ${shown.length} items</i>` : ""}</span>`).join("")}</div>` : "";
  return `${chips}${picked ? itemHTML(picked) : best}<div class="bg9">${few.map(tile).join("")}</div>${few.length < shown.length ? `<button class="btn wide" data-click="bankAll()">Show all ${shown.length}</button>` : ""}`;
}
function emptyHTML() {
  if (view.at === "all") return `Nothing stored here yet.<small>${inGuild() ? "Officers fill the chests from the chest log of the game." : "Connect the game and open your chests there, then they fill themselves. Or add a chest and paste its log."}</small>${inGuild() || !canChange() ? "" : '<button class="btn primary" data-click="closeBank();openReader()">Connect the game</button>'}`;
  const [key, j] = view.at.split("|");
  const { at, g } = storeOf(key).chests[+j] ?? {};
  return g && !at ? "Not opened yet.<small>Open this tab once in the game while it is connected, then it is here.</small>" : "This chest is empty.";
}
/** Name, chest log and removing, for one chest that may be changed. */
function toolsHTML(list) {
  if (view.at === "all") return "";
  const [key, j] = view.at.split("|");
  const one = chestAt(list, key, +j);
  if (!one) return "";
  if (!canChange()) return `<div class="bm9"><b>${one[1].n}</b></div>`;
  const form = chestForm(key, +j, view.msg, "bank");
  return `<div class="bm9"><label><input maxlength="24" value="${one[1].n}" aria-label="Chest name" spellcheck="false" data-change="renameChest('${key}',${j},this.value)" data-enter=""><span class="ms">edit</span></label>${form.chips}${more("Fill or remove it", form.log + form.cut)}</div>`;
}

// ---- drawing

/** The treasury in 3D; null while it loads and without WebGL. Its door only opens on the first visit. */
let room = null;
let entered = false;
const numbers = new Map();
function fillRoom(list) {
  if (!room) return;
  const silver = inGuild() ? list.reduce((n, h) => n + h.v, 0) : everything();
  room.fill({ silver, gold: inGuild() ? 0 : (chOf(S.ch).money?.gold ?? 0), best: treasures(list) });
}
/** The tiles rise one after the other when another chest or kind is opened, not while searching. */
let risen = "";

function draw() {
  const el = $("#bank9");
  if (!el) return;
  const top = el.scrollTop;
  const nav = $("#bank9 .bk9-n");
  const [down, along] = [nav?.scrollTop ?? 0, nav?.scrollLeft ?? 0];
  const list = places();
  const total = list.reduce((n, h) => n + h.v, 0);
  chosen(list);
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeBank()" aria-label="Close"><span class="ms">close</span></button>
    <div class="bk9"><header><div><h2>Bank</h2><small>${inGuild() ? `${esc(ui.visit.d.n)}, guild island` : `${S.city} island`}</small></div></header>${headHTML(list)}
    <div class="bk9-m">${navHTML(list, total)}<div class="bk9-r">
      <div class="bf9"><input class="search" type="search" id="bankQ" placeholder="Search an item" aria-label="Search the chests" value="${esc(view.q)}" data-input="bankFind(this.value)"><div class="seg">${Object.entries(SORT).map(([k, [l]]) => `<button class="${view.sort === k ? "on" : ""}" data-click="bankSort('${k}')">${l}</button>`).join("")}</div></div>
      ${toolsHTML(list)}<div id="bankR">${itemsHTML()}</div></div></div></div>`;
  el.scrollTop = top;
  Object.assign($("#bank9 .bk9-n"), { scrollTop: down, scrollLeft: along });
  runNumbers(el, numbers, el.classList.contains("enter") ? 1300 : 0);
  fillRoom(list);
  rise();
}
function drawItems() {
  $("#bankR").innerHTML = itemsHTML();
  rise();
}
function rise() {
  const now = `${view.at}|${view.kind}|${S.city}`;
  if (now === risen) return;
  risen = now;
  $("#bankR .bg9")?.classList.add("in");
}

/** Draws the open page again after a change; what the player is typing is left alone. */
export function renderBank() {
  const el = $("#bank9");
  if (!el) return;
  const field = document.activeElement;
  const log = $("#logIn");
  if (el.contains(field) && field.id === "bankQ") return void drawItems();
  if ((el.contains(field) && /^(INPUT|TEXTAREA)$/.test(field.tagName)) || (log && el.contains(log) && log.value)) return;
  draw();
}

/** Opens the bank, or one chest in it. */
export function openBank(at = "all") {
  if (ui.visit && !inGuild()) return;
  Object.assign(view, FRESH, { at });
  clearSel();
  redraw();
  if (!$("#bank9")) {
    numbers.clear();
    risen = "";
    const quick = entered;
    entered = true;
    const el = openStage("bank9", "Bank", { full: true });
    if (!quick) {
      el.classList.add("enter");
      later(() => el.classList.remove("enter"), 3200);
    }
    void furnish(el, async (host) => (await import("../engine/treasury.js")).openTreasury(host, { quick })).then((made) => {
      room = made;
      if (room) fillRoom(places());
    });
  }
  draw();
  onReader(renderBank);
  void fillChestPrices();
}
export function closeBank() {
  room = null;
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

register({
  openBank: () => openBank(),
  closeBank,
  bankAt(at) {
    Object.assign(view, { at, item: null, msg: "", all: false });
    draw();
  },
  bankAdd(key) {
    const j = addChest(key, false);
    if (j < 0) return;
    Object.assign(view, { at: `${key}|${j}`, item: null, msg: "", q: "" });
    draw();
    $("#bank9 .bm9 details")?.setAttribute("open", "");
    $("#bank9 .bm9 input")?.select();
  },
  bankFind(text) {
    Object.assign(view, { q: text, item: null, all: false });
    drawItems();
  },
  bankSort(k) {
    view.sort = k;
    draw();
  },
  bankKind(k) {
    Object.assign(view, { kind: k, item: null, all: false });
    drawItems();
  },
  bankItem(i) {
    const key = i === null ? null : (shown[i]?.key ?? null);
    view.item = key === view.item ? null : key;
    drawItems();
  },
  setPurse(text) {
    storeOwn("bank").silver = Math.min(1e12, +text.replace(/\D/g, "") || 0);
    save();
    draw();
  },
  bankAll() {
    view.all = true;
    drawItems();
  }
});
