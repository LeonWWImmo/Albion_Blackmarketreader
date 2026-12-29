// The bank: a page of its own over the island with everything that is stored on it, in the bank and in the
// houses. Search and kinds of items, one chest or all of them, what an item is worth, where it lies and
// which city pays the most for it. The same page for the guild's island.
import { chestAt, itemCity, kindsOf, sellAll } from "../core/places.js";
import { storedSum } from "../core/calc.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { P, S, ST, chars, inGuild, ui, withCh } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, redraw } from "./app.js";
import { addChest, canChange, chestForm, fillChestPrices } from "./chests.js";
import { places } from "./chestView.js";
import { $, inf, more } from "./kit.js";
import { closeStage, openStage } from "./stage.js";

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
/** What everything on the player's islands is worth, of all characters. */
const everywhere = () => chars().reduce((sum, c) => sum + withCh(c.id, () => Object.keys(P).reduce((n, city) => n + storedSum(city), 0)), 0);
function headHTML(list) {
  const inBank = list.find((h) => h.key === "bank").v;
  const items = list.reduce((n, h) => n + h.v, 0);
  const silver = inGuild() ? 0 : list.reduce((n, h) => n + (+storeOf(h.key).silver || 0), 0);
  const all = inGuild() ? 0 : everywhere();
  const facts = [
    ["In the bank", fmt(inBank)],
    ["In the houses", fmt(items - inBank)],
    ...(inGuild() ? [] : [["Silver", canChange() ? `<input type="number" min="0" aria-label="Silver in the bank" placeholder="0" value="${storeOf("bank").silver || ""}" data-change="setSilver('bank',this.value)" data-enter="">${inf("The silver you keep in the bank. It counts in the ranking, like the items.")}` : fmt(silver)]]),
    ...(all > items + silver + 1 ? [["All my islands", fmt(all)]] : [])
  ];
  return `<div class="bt9"><div><b>${fmt(items + silver)}</b><span>stored in ${S.city}, at today's prices</span></div><dl>${facts.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join("")}</dl></div>`;
}
/** An item up close: where it lies, and which city pays the most. */
function itemHTML(x) {
  const lies = x.in.map(([h, c, n]) => `<button class="tl8" data-click="bankAt('${keyOf(h, c)}')">${h.n}, ${c.n} <i>${fmtInt(n)}×</i></button>`).join("");
  const cities = itemCity(x.id).slice(0, 3);
  const pays = cities.length ? cities.map(([city, p]) => `<span>${city} <b>${fmtInt(p)}</b></span>`).join("") : "<span>Nobody sells it today</span>";
  return `<div class="bi9"><img src="${icon(esc(x.img), 217)}" alt=""><div><b>${x.name}</b><small>${fmtInt(x.n)}×${x.p ? `, ${fmtInt(x.p)} each, ${fmt(x.n * x.p)} together` : ", no price today"}</small></div><div><small>Lies in</small>${lies}</div><div><small>Sells highest in</small>${pays}</div><button class="ib" data-click="bankItem(null)" aria-label="Close this item"><span class="ms">close</span></button></div>`;
}
const tile = (x, i) => `<button class="bx9 ${view.item === x.key ? "on" : ""}" data-click="bankItem(${i})" title="${x.name}"><span><img src="${icon(esc(x.id), 96)}" alt="" loading="lazy"><em>${x.n > 9999 ? fmt(x.n) : fmtInt(x.n)}</em></span><small>${x.p ? fmt(x.n * x.p) : "–"}</small></button>`;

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

function draw() {
  const el = $("#bank9");
  if (!el) return;
  const top = el.scrollTop;
  const nav = $("#bank9 .bk9-n");
  const [down, along] = [nav?.scrollTop ?? 0, nav?.scrollLeft ?? 0];
  const list = places();
  const total = list.reduce((n, h) => n + h.v, 0);
  chosen(list);
  el.innerHTML = `<button class="cl9" data-click="closeBank()" aria-label="Close"><span class="ms">close</span></button>
    <div class="bk9"><header><div><h2>Bank</h2><small>${inGuild() ? `${esc(ui.visit.d.n)}, guild island` : `${S.city} island`}</small></div></header>${headHTML(list)}
    <div class="bk9-m">${navHTML(list, total)}<div class="bk9-r">
      <div class="bf9"><input class="search" type="search" id="bankQ" placeholder="Search an item" aria-label="Search the chests" value="${esc(view.q)}" data-input="bankFind(this.value)"><div class="seg">${Object.entries(SORT).map(([k, [l]]) => `<button class="${view.sort === k ? "on" : ""}" data-click="bankSort('${k}')">${l}</button>`).join("")}</div></div>
      ${toolsHTML(list)}<div id="bankR">${itemsHTML()}</div></div></div></div>`;
  el.scrollTop = top;
  Object.assign($("#bank9 .bk9-n"), { scrollTop: down, scrollLeft: along });
}
const drawItems = () => ($("#bankR").innerHTML = itemsHTML());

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
  if (!$("#bank9")) openStage("bank9", "Bank", { full: true });
  draw();
  void fillChestPrices();
}
export const closeBank = () => closeStage("bank9");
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
  bankAll() {
    view.all = true;
    drawItems();
  }
});
