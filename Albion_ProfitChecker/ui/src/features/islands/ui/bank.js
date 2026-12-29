// The bank: a page of its own over the island. On top a treasury with the player's silver, below it an app
// like a bank's: what they own and how it grew, every item with its place and price, what came in and went
// out, and where to sell. The guild's island has the items and the selling only.
import { chestAt, itemCity, kindsOf, openRoute, placesOf } from "../core/places.js";

import { CHEST_IMG } from "../core/data.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { loadChestItems } from "../core/items.js";
import { movesByDay, noteWorth, purse, wealth, worthDays } from "../core/ledger.js";
import { itemOf } from "../core/market.js";
import { sellPlan } from "../core/selling.js";
import { P, S, ST, chOf, chars, inGuild, owned, save, setCh, storeOf as storeOwn, ui, withCh } from "../core/state.js";
import { q, register } from "./actions.js";
import { clearSel, redraw, switchCity } from "./app.js";
import { addChest, canChange, chestForm, fillChestPrices } from "./chests.js";
import { places } from "./chestView.js";
import { $, inf, later, more, runNumbers } from "./kit.js";
import { DOWNLOAD, onReader, readerSays } from "./live.js";
import { changeStill, closeStage, furnish, openStage } from "./stage.js";

const FRESH = { tab: "home", q: "", at: "all", kind: "all", sort: "worth", item: null, msg: "", all: false, many: false, flow: "all", max: 0, goal: false };
/** The tab, search text, the chest open ("bank|0", or "all"), the kind of items, the order, the item picked, what the pasted log brought, whether every row is shown, only things lying in several chests, which movements, at most so many cities to sell in (0: any), whether the goal is being edited. */
const view = { ...FRESH, days: 30 };
const SORT = {
  worth: ["Worth", (a, b) => b.n * b.p - a.n * a.p],
  amount: ["Amount", (a, b) => b.n - a.n],
  name: ["Name", (a, b) => a.raw.localeCompare(b.raw)]
};
/** Rows drawn at first: a full guild bank has hundreds. */
const ROWS = 60;
const plural = (n, one) => `${fmtInt(n)} ${one}${n === 1 ? "" : "s"}`;
/** A place as it is stored; looking adds nothing to the plan. */
const storeOf = (key) => ST[S.city]?.[key] ?? { chests: [], silver: 0 };
/** Where a chest stands, in words; the bank's first tab is called like the bank. */
const whereOf = (h, c) => (h.n === c.n ? h.n : `${h.n}, ${c.n}`);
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

const inAll = (list) => together(list.flatMap((h) => h.chests.map((c) => [h, c])));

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
function headHTML(list) {
  const items = list.reduce((n, h) => n + h.v, 0);
  const inBank = list.find((h) => h.key === "bank").v;
  if (inGuild())
    return `<div class="bt9"><div><span>In the bank</span><b>${number(inBank, "bank", "short")}</b></div><div class="big"><span>Stored by your guild</span><b>${number(items, "all")}</b><small>at today's prices</small></div><div><span>In the houses</span><b>${number(items - inBank, "houses", "short")}</b></div></div>`;
  const name = chars().length > 1 ? `${esc(chOf(S.ch).n)}'s silver` : "Your silver";
  return `<div class="bt9"><div><span>In your chests</span><b>${number(items, `items${S.city}`, "short")}</b><small>in ${S.city}</small></div>
    <div class="big"><span>${name}</span>${silverHTML()}</div>
    <div><span>All you own ${inf("Your silver and what lies in the chests of all your islands and characters, at today's prices. The ranking shows others this total, never what it is made of.")}</span><b>${number(everything(), "all", "short")}</b><small>${plural(owned().length || 1, "island")}</small></div></div>`;
}
/** The three things worth the most: they stand in the treasury. */
function treasuresHTML(list) {
  return inAll(list)
    .filter((x) => x.p && x.n > 0)
    .sort(SORT.worth[1])
    .slice(0, 3)
    .map((x) => `<button class="wp9" data-click="bankShow(${q(x.key)})" title="${x.name}"><img src="${icon(esc(x.id), 217)}" alt=""><em>${fmt(x.n * x.p)}</em></button>`)
    .join("");
}
/** Shows an item of the treasury up close in the list. */
function pickTreasure(key) {
  Object.assign(view, { tab: "items", at: "all", kind: "all", q: "", item: key, many: false });
  draw();
  $("#bankR")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
/** An item up close: where it lies, and which city pays the most. */
function itemHTML(x) {
  const lies = x.in.map(([h, c, n]) => `<button class="tl8" data-click="bankAt('${keyOf(h, c)}')">${whereOf(h, c)} <i>${fmtInt(n)}×</i></button>`).join("");
  const cities = itemCity(x.id).slice(0, 3);
  const pays = cities.length ? cities.map(([city, p]) => `<span>${city} <b>${fmtInt(p)}</b></span>`).join("") : "<span>Nobody sells it today</span>";
  return `<div class="bi9"><img src="${icon(esc(x.img), 217)}" alt=""><div><b>${x.name}</b><small>${fmtInt(x.n)}×${x.p ? `, ${fmtInt(x.p)} each, ${fmt(x.n * x.p)} together` : ", no price today"}</small></div><div><small>Lies in</small>${lies}</div><div><small>Sells highest in</small>${pays}</div><button class="ib" data-click="bankItem(null)" aria-label="Close this item"><span class="ms">close</span></button></div>`;
}
/** One line of the item table; the chests it lies in are named when there is one, else counted. */
function itemRow(x, i) {
  const [top] = itemCity(x.id);
  const [h, c] = x.in[0];
  const where = x.in.length > 1 ? `${x.in.length} chests` : whereOf(h, c);
  return `<button class="bk-row ${view.item === x.key ? "on" : ""}" data-click="bankItem(${i})"><img src="${icon(esc(x.id), 64)}" alt="" loading="lazy"><span class="nm"><b>${x.name}</b><small>${where}</small></span><span class="num">${fmtInt(x.n)}</span><span class="num w">${x.p ? fmt(x.p) : "–"}</span><span class="w">${top ? top[0] : "–"}</span><b class="num">${x.p ? fmt(x.n * x.p) : "–"}</b></button>`;
}

/** The items on screen, for a click on a tile. */
let shown = [];
/** What stands on the right below the search: kinds, the picked item, the tiles. */
function itemsHTML() {
  const items = together(chosen(places()));
  const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
  const many = items.filter((x) => x.in.length > 1).length;
  if (!many) view.many = false;
  const hits = items.filter((x) => (!view.many || x.in.length > 1) && words.every((w) => `${x.raw} ${x.id.slice(0, 2)}`.toLowerCase().includes(w)));
  const kinds = kindsOf(hits);
  if (!kinds.some((k) => k.k === view.kind)) view.kind = "all";
  shown = hits.filter((x) => view.kind === "all" || kinds.find((k) => k.k === view.kind).ids.has(x.id)).sort(SORT[view.sort][1]);
  const picked = shown.find((x) => x.key === view.item);
  const chip = (k, name, v) => `<button class="${view.kind === k ? "on" : ""}" data-click="bankKind('${k}')">${name}<b>${fmt(v)}</b></button>`;
  const spread = many ? `<button class="${view.many ? "on" : ""}" aria-pressed="${view.many}" data-click="bankMany()" title="The same thing in more than one chest">In several chests<b>${many}</b></button>` : "";
  const chips = kinds.length > 1 || many ? `<div class="bc9">${chip("all", "All", kinds.reduce((n, k) => n + k.v, 0))}${kinds.length > 1 ? kinds.map((k) => chip(k.k, k.name, k.v)).join("") : ""}${spread}</div>` : "";
  if (!items.length) return `<div class="no9">${emptyHTML()}</div>`;
  if (!shown.length) return `<div class="no9">Nothing called “${esc(view.q)}” in here.${view.at === "all" ? "" : '<button class="btn" data-click="bankAt(\'all\')">Search in every chest</button>'}</div>`;
  const few = view.all ? shown : shown.slice(0, ROWS);
  const head = `<div class="bk-row hd"><span></span><span class="nm">Item</span><span class="num">Amount</span><span class="num w">Each</span><span class="w">Sells highest in</span><span class="num">Worth</span></div>`;
  return `${chips}${picked ? itemHTML(picked) : ""}<div class="bk-tab">${head}${few.map(itemRow).join("")}</div>${few.length < shown.length ? `<button class="btn wide" data-click="bankAll()">Show all ${shown.length}</button>` : ""}`;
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

// ---- the overview

const day = (d, year) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year && { year: "numeric" }) });
const RANGES = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [180, "All"]];
/** How much it changed, with a sign and a word, never by colour alone. */
const delta = (n) => `<b class="${n > 0 ? "up" : n < 0 ? "dn" : ""}">${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}</b>`;
const card = (title, body, { tip = "", aside = "", cls = "" } = {}) => `<section class="bk-card ${cls}"><header><h3>${title}${tip ? ` ${inf(tip)}` : ""}</h3>${aside}</header>${body}</section>`;

/** A round step so that three or four lines fit. */
function ticks(low, high) {
  const raw = (high - low || high || 1) / 3;
  const size = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * size).find((x) => x >= raw);
  const from = Math.floor(low / step) * step;
  const out = [];
  for (let v = from; out.length < 7; v += step) {
    out.push(v);
    if (v >= high) break;
  }
  return out;
}
/** A path; the page resets what attributes say (islands.css), so its form also stands in the style. */
const shape = (cls, d) => `<path class="${cls}" d="${d}" style="d:path('${d}')"/>`;
/** What the player owns day by day: one line, the numbers of a day under the pointer. */
let curve = null;
function chartHTML() {
  const days = worthDays(view.days);
  curve = null;
  if (days.length < 2) return '<div class="bk-none"><b>The curve starts tomorrow</b>Every day you are here is noted once. From the second day on you see how your wealth grows.</div>';
  const W = 760;
  const H = 230;
  const values = days.map((x) => x.v);
  const lines = ticks(Math.min(...values), Math.max(...values));
  const [low, high] = [lines[0], lines.at(-1)];
  const x = (i) => (i / (days.length - 1)) * W;
  const y = (v) => H - 8 - ((v - low) / (high - low || 1)) * (H - 20);
  const path = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.v).toFixed(1)}`).join("");
  curve = { days, x: (i) => (x(i) / W) * 100, y: (v) => (y(v) / H) * 100 };
  const marks = [0, Math.floor((days.length - 1) / 2), days.length - 1].filter((i, k, all) => all.indexOf(i) === k);
  return `<div class="bk-plot"><div class="bk-y">${lines.map((v) => `<span style="top:${((y(v) / H) * 100).toFixed(1)}%">${fmt(v)}</span>`).join("")}</div>
    <div class="bk-c" id="bankC" tabindex="0" role="img" aria-label="What you own, from ${fmt(values[0])} on ${day(days[0].d)} to ${fmt(values.at(-1))} on ${day(days.at(-1).d)}">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${lines.map((v) => shape("g", `M0 ${y(v).toFixed(1)}H${W}`)).join("")}${shape("a", `${path}L${W} ${H}L0 ${H}Z`)}${shape("l", path)}</svg>
      <i class="bk-x" hidden></i><i class="bk-p" hidden></i><div class="bk-tip" hidden></div></div>
    <div class="bk-d">${marks.map((i) => `<span>${day(days[i].d)}</span>`).join("")}</div></div>
    ${more("The numbers day by day", `<div class="bk-days">${[...days].reverse().map((d) => `<span>${day(d.d, true)}</span><span class="num">${fmt(d.s)} silver</span><span class="num">${fmt(d.i)} in chests</span><b class="num">${fmt(d.v)}</b>`).join("")}</div>`)}`;
}
/** Shows the day nearest to the pointer (or the arrow keys' one). */
function pointAt(i) {
  const el = $("#bankC");
  if (!el || !curve) return;
  const d = curve.days[i];
  const [line, dot, tip] = [".bk-x", ".bk-p", ".bk-tip"].map((s) => el.querySelector(s));
  for (const x of [line, dot, tip]) x.hidden = !d;
  if (!d) return;
  el.dataset.i = i;
  line.style.left = dot.style.left = `${curve.x(i)}%`;
  dot.style.top = `${curve.y(d.v)}%`;
  tip.innerHTML = `<small>${day(d.d, true)}</small><b>${fmtInt(d.v)}</b><span>${fmt(d.s)} silver, ${fmt(d.i)} in chests</span>`;
  // beside the line, so that it never covers the point
  const right = curve.x(i) < 50;
  tip.style.left = right ? `calc(${curve.x(i)}% + 14px)` : "auto";
  tip.style.right = right ? "auto" : `calc(${100 - curve.x(i)}% + 14px)`;
}
function bindChart() {
  const el = $("#bankC");
  if (!el || !curve) return;
  const last = curve.days.length - 1;
  el.onpointermove = (e) => {
    const box = el.getBoundingClientRect();
    pointAt(Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last))));
  };
  el.onpointerleave = el.onblur = () => pointAt(-1);
  el.onfocus = () => pointAt(last);
  el.onkeydown = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    pointAt(Math.max(0, Math.min(last, +(el.dataset.i ?? last) + by)));
  };
}

function wealthCard(w) {
  const back = (n) => {
    const days = worthDays(n + 1);
    return days.length > 1 ? w.all - days[0].v : null;
  };
  const since = [[1, "since yesterday"], [7, "in 7 days"], [30, "in 30 days"]].flatMap(([n, l]) => {
    const by = back(n);
    return by === null ? [] : [`<span>${delta(by)} ${l}</span>`];
  });
  const seg = `<div class="seg">${RANGES.map(([n, l]) => `<button class="${view.days === n ? "on" : ""}" data-click="bankDays(${n})">${l}</button>`).join("")}</div>`;
  return card("Your wealth", `<div class="bk-sum"><b>${fmtInt(w.all)}</b>${since.join("")}</div>${chartHTML()}`, { aside: seg, cls: "wide", tip: "Your silver and everything in your chests on all islands, at today's prices. In the ranking others see this total, never what it is made of." });
}
/** The player's accounts: each character's silver, each island's chests. */
function accountsCard(w) {
  const many = chars().length > 1;
  const purses = chars().map((c) => {
    const sub = c.money ? `read ${ago(c.money.at)}${c.money.gold ? `, ${fmtInt(c.money.gold)} gold` : ""}` : purse(c) ? "typed in" : "not known yet";
    return `<div class="bk-acc"><img src="/picture/islands/league-silver.webp" alt=""><span class="nm"><b>${many ? `${esc(c.n)}'s silver` : "Your silver"}</b><small>${sub}</small></span><b class="num">${fmt(purse(c))}</b></div>`;
  });
  const isles = w.isles.map((x) => `<button class="bk-acc" data-click="bankIsle('${x.city}',${+x.ch})"><img src="${icon(CHEST_IMG, 64)}" alt=""><span class="nm"><b>${x.city}${many ? `, ${esc(x.who)}` : ""}</b><small>${plural(x.n, "chest")}${x.at ? `, oldest look ${ago(x.at)}` : ""}</small></span><b class="num">${fmt(x.v)}</b><span class="ms">chevron_right</span></button>`);
  return card("Accounts", `<div class="bk-list">${purses.join("")}${isles.join("") || '<div class="bk-none">No chests yet. Connect the game and open them once, or add one under Items.</div>'}</div>`, { aside: `<span>${fmt(w.all)}</span>` });
}
/** Every chest of every island and character: [house, chest]. */
const allChests = () => chars().flatMap((c) => withCh(c.id, () => Object.keys(P).flatMap((city) => placesOf(city).flatMap((h) => h.chests.map((x) => [h, x])))));
function kindsCard(w) {
  const kinds = kindsOf(together(allChests())).filter((k) => k.v);
  if (!kinds.length) return "";
  const rows = [...(w.silver ? [{ name: "Silver", v: w.silver }] : []), ...kinds].sort((a, b) => b.v - a.v);
  const top = rows[0].v;
  return card("What it is made of", `<div class="bk-kinds">${rows.map((k) => `<span>${k.name}</span><i title="${k.name}: ${fmtInt(k.v)}"><em style="width:${Math.max(0.6, (k.v / top) * 100)}%"></em></i><b class="num">${fmt(k.v)}</b><small class="num">${Math.round((k.v / w.all) * 100)}%</small>`).join("")}</div>`);
}
/** Something to save for, and when it is reached at the pace of the last days. */
function goalCard(w) {
  const { goal } = S;
  if (!goal || view.goal)
    return card(
      "Savings goal",
      `<div class="bk-goal"><input class="inp" id="goalN" maxlength="30" placeholder="What for? Like a T8 mammoth" aria-label="What you save for" value="${esc(goal?.n ?? "")}"><input class="inp" id="goalV" inputmode="numeric" placeholder="How much silver? Like 50m" aria-label="How much silver" value="${goal ? fmtInt(goal.v) : ""}" data-enter="bankGoal()"><div><button class="btn primary" data-click="bankGoal()">Save the goal</button>${goal ? '<button class="tl8" data-click="bankGoalEdit(false)">Cancel</button>' : ""}</div></div>`
    );
  const part = Math.min(1, w.all / goal.v);
  const days = worthDays(15);
  const pace = days.length > 1 ? (w.all - days[0].v) / (days.length - 1) : 0;
  const left = goal.v - w.all;
  const when = left <= 0 ? "You are there." : pace > 0 ? `At your pace in about ${plural(Math.ceil(left / pace), "day")}, ${day(Date.now() + Math.ceil(left / pace) * 864e5, true)}.` : `${fmt(left)} to go.`;
  return card(goal.n ? esc(goal.n) : "Savings goal", `<div class="bk-goal"><div class="bk-sum"><b>${Math.floor(part * 100)}%</b><span>${fmt(w.all)} of ${fmt(goal.v)}</span></div><i class="bk-bar"><em style="width:${part * 100}%"></em></i><small>${when}</small></div>`, { aside: '<span><button class="tl8" data-click="bankGoalEdit(true)">Change</button><button class="tl8" data-click="bankGoalCut()">Remove</button></span>' });
}
/** What is worth a look now. */
function hintsCard(list) {
  const items = sellable(list);
  const plan = sellPlan(items, { skip: S.skip ?? [] });
  const here = sellPlan(items, { skip: plan.cities.map((c) => c.city).filter((c) => c !== S.city) }).v;
  const late = openRoute(list, S.city).reduce((n, x) => n + x.chests.length, 0);
  const many = inAll(list).filter((x) => x.in.length > 1).length;
  const hint = (img, t, s, go) => `<button class="bk-acc" data-click="${go}"><span class="ms">${img}</span><span class="nm"><b>${t}</b><small>${s}</small></span><span class="ms">chevron_right</span></button>`;
  const rows = [
    plan.v > 0 && hint("storefront", `Sell your ${S.city} chests for ${fmt(plan.v)}`, plan.v - here > 1000 ? `${fmt(plan.v - here)} more than selling all of it in ${S.city}` : "After tax, where each thing pays the most", "bankTab('sell')"),
    late && hint("inventory_2", `${plural(late, "chest")} to open again`, "What lies in there may have changed", "closeBank();cvMissing()"),
    many && hint("content_copy", `${plural(many, "thing")} in more than one chest`, "Put them together and save space", "bankSpread()")
  ].filter(Boolean);
  return rows.length ? card("Worth a look", `<div class="bk-list">${rows.join("")}</div>`) : "";
}
const homeHTML = (list) => {
  const w = wealth();
  const moves = movesByDay().slice(0, 2);
  const last = moves.length ? card("Last movements", `<div class="bk-list">${moves.flatMap((d) => d.rows).slice(0, 5).map(moveRow).join("")}</div>`, { aside: '<button class="tl8" data-click="bankTab(\'flow\')">Show all</button>' }) : "";
  return `<div class="bk-home">${wealthCard(w)}<div class="bk-col">${accountsCard(w)}${hintsCard(list)}</div><div class="bk-col">${goalCard(w)}${kindsCard(w)}${last}</div></div>`;
};

// ---- in and out

function moveRow(m) {
  const silver = m.k === "silver";
  const o = silver ? null : itemOf(m.k);
  const many = chars().length > 1;
  const house = m.h && (m.h === "bank" ? "Bank" : "House");
  const where = [m.c, house, m.b && m.b !== house && esc(m.b), many && esc(chOf(m.ch)?.n ?? "")].filter(Boolean).join(", ");
  const time = new Date(m.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const inn = m.n > 0;
  return `<div class="bk-acc mv"><img src="${silver ? "/picture/islands/league-silver.webp" : icon(esc(o.id || o.img), 64)}" alt="" loading="lazy"><span class="nm"><b>${silver ? "Silver" : `${fmtInt(Math.abs(m.n))}× ${esc(o.n)}${o.e ? ` .${o.e}` : ""}`}</b><small>${[inn ? "In" : "Out", where, time].filter(Boolean).join(", ")}</small></span>${m.v ? delta(m.v) : "<b>–</b>"}</div>`;
}
function flowHTML() {
  const pick = { all: () => true, in: (m) => m.n > 0, out: (m) => m.n < 0, silver: (m) => m.k === "silver" }[view.flow];
  const all = S.moves ?? [];
  if (!all.length) return '<div class="no9">Nothing moved yet.<small>While the game is connected, every change in a chest and of your silver is written down here when you open it again.</small></div>';
  const seg = `<div class="seg">${[["all", "Everything"], ["in", "In"], ["out", "Out"], ["silver", "Silver"]].map(([k, l]) => `<button class="${view.flow === k ? "on" : ""}" data-click="bankFlow('${k}')">${l}</button>`).join("")}</div>`;
  const days = movesByDay(all.filter(pick));
  const part = (d) => card(new Date(d.at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }), `<div class="bk-list">${d.rows.map(moveRow).join("")}</div>`, { aside: `<span class="bk-io">${d.inn ? `<span>In ${delta(d.inn)}</span>` : ""}${d.out ? `<span>Out ${delta(d.out)}</span>` : ""}</span>` });
  return `<div class="bf9">${seg}</div>${days.length ? `<div class="bk-col">${days.map(part).join("")}</div>` : '<div class="no9">Nothing of this kind yet.</div>'}<div class="sub8">A move is what changed between two looks into a chest, so it stands at the time you opened it. Prices are today's.</div>`;
}

// ---- selling

/** What may be sold: everything stored on the island shown, but what the player keeps. */
const sellable = (list) => inAll(list).filter((x) => x.n > 0 && !S.keep?.[x.key]);
/** Lines shown per city before "Show all". */
const SELL_FEW = 8;
function sellHTML(list) {
  const items = sellable(list);
  const kept = inAll(list).filter((x) => S.keep?.[x.key]);
  if (!items.length && !kept.length) return `<div class="no9">${emptyHTML()}</div>`;
  const skip = S.skip ?? [];
  const best = sellPlan(items, { skip });
  const few = [1, 2, 3].filter((k) => k < best.cities.length).map((k) => [k, sellPlan(items, { skip, max: k })]);
  const plan = few.find(([k]) => k === view.max)?.[1] ?? best;
  const trip = (k, label, p) => `<button class="${(few.some(([x]) => x === view.max) ? view.max : 0) === k ? "on" : ""}" data-click="bankTrips(${k})"><b>${fmt(p.v)}</b><span>${label}</span>${p.v < best.v - 0.5 ? `<small>${fmt(best.v - p.v)} less</small>` : "<small>the most</small>"}</button>`;
  const cities = [...new Set([...sellPlan(items).cities.map((c) => c.city), ...skip])].sort();
  const keep = (x) => (inGuild() ? "" : `<button class="tl8" data-click="bankKeep(${q(x.key)})">Keep</button>`);
  const line = (x) => `<div class="bk-acc"><img src="${icon(esc(x.id), 64)}" alt="" loading="lazy"><span class="nm"><b>${fmtInt(x.n)}× ${x.name}</b><small>${fmt(x.each)} each, from ${x.in.length > 1 ? `${x.in.length} chests` : whereOf(...x.in[0])}</small></span><b class="num">${fmt(x.v)}</b>${keep(x)}</div>`;
  const part = (c, i) => card(`<i class="no">${i + 1}</i>${c.city}`, `<div class="bk-list">${c.items.slice(0, SELL_FEW).map(line).join("")}</div>${c.items.length > SELL_FEW ? more(`${c.items.length - SELL_FEW} more`, `<div class="bk-list">${c.items.slice(SELL_FEW).map(line).join("")}</div>`) : ""}`, { aside: `<span>${plural(c.items.length, "item")}, <b>${fmt(c.v)}</b></span>` });
  const back = kept.length ? more(`${plural(kept.length, "thing")} you keep`, `<div class="bk-list">${kept.map((x) => `<div class="bk-acc"><img src="${icon(esc(x.id), 64)}" alt=""><span class="nm"><b>${fmtInt(x.n)}× ${x.name}</b></span><button class="tl8" data-click="bankKeep(${q(x.key)})">Sell it too</button></div>`).join("")}</div>`) : "";
  return `<div class="bk-trips">${few.map(([k, p]) => trip(k, k === 1 ? `all in ${p.cities[0]?.city}` : `in ${k} cities`, p)).join("")}${trip(0, best.cities.length > 1 ? `each where it pays most, ${best.cities.length} cities` : `all in ${best.cities[0]?.city ?? "one city"}`, best)}</div>
    <div class="bk-skip"><span>Cities you go to ${inf("Click a city to leave it out, like Caerleon when you do not want to cross the red zones.")}</span><div class="bc9">${cities.map((c) => `<button class="${skip.includes(c) ? "" : "on"}" aria-pressed="${!skip.includes(c)}" data-click="bankSkip('${c}')">${c}</button>`).join("")}</div></div>
    <div class="bk-col">${plan.cities.map(part).join("") || '<div class="no9">Nobody sells these things in the cities you go to.</div>'}</div>${plan.rest.length ? `<div class="sub8">${plural(plan.rest.length, "item")} without a price today: ${plan.rest.slice(0, 6).map((x) => x.name).join(", ")}${plan.rest.length > 6 ? " and more" : ""}.</div>` : ""}${back}
    <div class="sub8">What a sell order at today's cheapest price leaves after ${S.premium ? "4" : "8"}% tax and the setup fee. Selling many of one thing at once lowers its price.</div>`;
}

// ---- drawing

/** Its entrance only plays on the first visit. */
let entered = false;
const numbers = new Map();
/** From how much silver on the treasury is fuller. */
const HEAPS = [1, 3e6, 15e6, 60e6, 250e6];
const heapOf = (v) => HEAPS.filter((x) => v >= x).length;
const TABS = [["home", "Overview"], ["items", "Items"], ["flow", "Activity"], ["sell", "Sell"]];
const tabsNow = () => (inGuild() ? TABS.filter(([k]) => k === "items" || k === "sell") : TABS);

function itemsTab(list, total) {
  return `<div class="bk9-m">${navHTML(list, total)}<div class="bk9-r">
      <div class="bf9"><input class="search" type="search" id="bankQ" placeholder="Search an item" aria-label="Search the chests" value="${esc(view.q)}" data-input="bankFind(this.value)"><div class="seg">${Object.entries(SORT).map(([k, [l]]) => `<button class="${view.sort === k ? "on" : ""}" data-click="bankSort('${k}')">${l}</button>`).join("")}</div></div>
      ${toolsHTML(list)}<div id="bankR">${itemsHTML()}</div></div></div>`;
}
function draw() {
  const el = $("#bank9");
  if (!el) return;
  const top = el.scrollTop;
  const nav = $("#bank9 .bk9-n");
  const [down, along] = [nav?.scrollTop ?? 0, nav?.scrollLeft ?? 0];
  const list = places();
  const total = list.reduce((n, h) => n + h.v, 0);
  chosen(list);
  if (!tabsNow().some(([k]) => k === view.tab)) view.tab = "items";
  const heap = heapOf(inGuild() ? total : everything());
  el.style.setProperty("--heap", heap);
  changeStill(el, `vault${heap}`);
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeBank()" aria-label="Close"><span class="ms">close</span></button><div class="tz9">${treasuresHTML(list)}</div>
    <div class="bk9"><header><div><h2>Bank</h2><small>${inGuild() ? `${esc(ui.visit.d.n)}, guild island` : `${S.city} island`}</small></div></header>${headHTML(list)}
    <nav class="bk-tabs" role="tablist">${tabsNow().map(([k, l]) => `<button role="tab" aria-selected="${view.tab === k}" class="${view.tab === k ? "on" : ""}" data-click="bankTab('${k}')">${l}</button>`).join("")}</nav>
    <div class="bk-body">${view.tab === "home" ? homeHTML(list) : view.tab === "flow" ? flowHTML() : view.tab === "sell" ? sellHTML(list) : itemsTab(list, total)}</div></div>`;
  el.scrollTop = top;
  if ($("#bank9 .bk9-n")) Object.assign($("#bank9 .bk9-n"), { scrollTop: down, scrollLeft: along });
  runNumbers(el, numbers, el.classList.contains("enter") ? 1300 : 0);
  bindChart();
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
  if ((el.contains(field) && (/^(INPUT|TEXTAREA)$/.test(field.tagName) || field.id === "bankC")) || (log && el.contains(log) && log.value)) return;
  draw();
}

/** Opens the bank, or one chest in it. */
export function openBank(at = "all") {
  if (ui.visit && !inGuild()) return;
  Object.assign(view, FRESH, { at, ...(at !== "all" && { tab: "items" }) });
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

register({
  openBank: () => openBank(),
  closeBank,
  bankTab(tab) {
    Object.assign(view, { tab, goal: false });
    draw();
    const bar = $("#bank9 .bk-tabs");
    if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start" });
  },
  bankShow: pickTreasure,
  bankDays(days) {
    view.days = days;
    draw();
  },
  bankIsle(city, ch) {
    if (ch !== S.ch) setCh(ch);
    if (city !== S.city || ch !== S.ch) switchCity(city);
    Object.assign(view, { tab: "items", at: "all", q: "", item: null, many: false });
    draw();
  },
  bankSpread() {
    Object.assign(view, { tab: "items", at: "all", kind: "all", q: "", item: null, many: true });
    draw();
  },
  bankMany() {
    Object.assign(view, { many: !view.many, item: null });
    drawItems();
  },
  bankFlow(flow) {
    view.flow = flow;
    draw();
  },
  bankTrips(max) {
    view.max = max;
    draw();
  },
  bankSkip(city) {
    const skip = S.skip ?? [];
    S.skip = skip.includes(city) ? skip.filter((c) => c !== city) : [...skip, city];
    save();
    draw();
  },
  bankKeep(key) {
    S.keep ??= {};
    if (S.keep[key]) delete S.keep[key];
    else S.keep[key] = 1;
    save();
    draw();
  },
  bankGoalEdit(on) {
    view.goal = on;
    draw();
  },
  bankGoalCut() {
    S.goal = null;
    save();
    draw();
  },
  bankGoal() {
    const v = silverOf($("#goalV").value);
    if (!v) return $("#goalV").focus();
    S.goal = { n: $("#goalN").value.trim().slice(0, 30), v };
    view.goal = false;
    save();
    document.activeElement?.blur();
    draw();
  },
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
