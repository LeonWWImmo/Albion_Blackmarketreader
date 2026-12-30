// The chest view: only the outlines of the buildings and their chests are left. Search over every
// chest, chest by chest, regears on the guild's island, collecting materials for crafting.
import { CHEST_IMG } from "../core/data.js";
import { ago, esc, fmt, fmtInt, icon, nm } from "../core/format.js";
import { canEdit, editGuild, guild, openRegears } from "../core/guild.js";
import { loadRecipes, materialsFor } from "../core/items.js";
import { idPrice } from "../core/market.js";
import { chestAt, collectRoute, findIn, openRoute, placesOf, searchWords } from "../core/places.js";
import { P, S, ST, chOf, chars, cv, inGuild, is3dOn, owned, save, setCh, ui, withCh } from "../core/state.js";
import { q, register } from "./actions.js";
import { clearSel, redrawIns, renderIns, switchCity } from "./app.js";
import { addChest, canChange, fillChestPrices, pasteLog, renameChest } from "./chests.js";
import { enterGuild } from "./guild.js";
import { $, closeDr, closePop, layer, nap, secI, toast } from "./kit.js";
import { cvForm, cvRegears, rgCard, rgGo, rgLine } from "./regears.js";
import { readerSays } from "./live.js";
import { travel } from "./sea.js";
import { setHeat, viewPop } from "./view.js";
import { exitVisit } from "./visit.js";

/** The chests on screen. */
export const places = () => placesOf(S.city, inGuild() ? guild.doc.rg : []);

// ---- opening and closing

function fade() {
  const el = layer("fade10", "", $("#view-island"));
  el.classList.remove("go");
  void el.offsetWidth; // starts the animation again
  el.classList.add("go");
}
const forget = () => Object.assign(cv, { q: "", house: null, open: null, draft: null, msg: "" });

function enterCv(house) {
  clearSel();
  S.cv = true;
  forget();
  cv.from = null;
  cv.tab = "chests";
  cv.house = house;
  ui.root.classList.add("cv");
  ui.view?.cvOn();
  renderIns();
  void fillChestPrices();
}

export function openCv() {
  if (S.cv || S.sea || ui.busy || (ui.visit && !inGuild())) return;
  closePop();
  closeDr();
  viewPop(false);
  if (S.heat) setHeat("");
  const [kind, i] = S.sel ?? [];
  const house = kind === "farm" && P[S.city].farm[i]?.type === "house" ? `farm${i}` : null;
  fade();
  enterCv(house);
  if (house) void lookAt(house);
}
export function leaveCv() {
  if (!S.cv) return;
  S.cv = false;
  forget();
  cv.from = null;
  ui.root.classList.remove("cv");
  ui.view?.cvOff();
}
export function closeCv() {
  if (!S.cv) return;
  fade();
  leaveCv();
  renderIns();
  ui.view?.fit();
}

let looking = 0;
/** Flies to a house, as soon as the 3D view has built the chests. */
async function lookAt(key) {
  const mine = ++looking;
  for (let i = 0; i < 80 && is3dOn() && !ui.view.cvReady(); i++) await nap(100);
  if (mine === looking && S.cv) ui.view?.cvFly(key);
}

/** Opens a house, or one of its chests; `item` and `regear` are shown first in it. */
export function cvGo(key, j = null, item = null, regear = null) {
  forget();
  cv.house = key;
  if (j != null) cv.open = { key, j, id: item, rg: regear };
  redrawIns();
  $("#ins").scrollTop = 0;
  void lookAt(key);
}
/** Another page brought the player here: `go` opens it again. The header and the arrow at the chest it showed lead back there. */
export function cameFrom(name, go) {
  if (!S.cv) return;
  cv.from = { name, go, at: spotNow() };
  redrawIns();
}
const spotNow = () => (cv.open ? `${cv.open.key} ${cv.open.j}` : "");
const atStart = () => !!cv.from?.at && cv.from.at === spotNow();
export function cvFrom() {
  const { from } = cv;
  closeCv();
  from?.go();
}

export function cvBack() {
  if (atStart()) return cvFrom();
  const house = places().find((h) => h.key === cv.house);
  const stay = cv.open && cv.tab === "chests" && house?.chests.length > 1;
  cv.open = null;
  if (!stay) cv.house = null;
  renderIns();
  if (!stay) ui.view?.fit();
}
/** The camera came close to a house (or left it). */
export function cvNear(key) {
  if (!S.cv || (key || null) === cv.house) return;
  cv.house = key || null;
  cv.open = null;
  renderIns();
}

/** Goes to another island and opens its chests there. */
async function travelTo(title, go, then) {
  const went = await travel(title, () => {
    leaveCv();
    go();
    enterCv(null);
  }, () => ui.view.cvReady());
  if (went) then?.();
}
/** The guild's island with its chests, then `then`. */
export function toGuild(then) {
  if (guild.info) void travelTo(esc(guild.info.name), enterGuild, then);
}
const toOwn = (then, city = null, who = null) =>
  travelTo(city ?? "Your island", () => {
    exitVisit();
    if (who != null) setCh(who);
    if (city) switchCity(city);
  }, then);

function cvSide(guildSide) {
  if (guildSide === inGuild()) return;
  if (guildSide) toGuild();
  else void toOwn();
}

// ---- the panel

export function cvHead() {
  const g = inGuild();
  const sides = guild.info
    ? `<div class="seg fill"><button class="${g ? "" : "on"}" data-click="cvSide(false)">${g ? "My islands" : S.city}</button><button class="${g ? "on" : ""}" data-click="cvSide(true)">${esc(guild.info.name)}</button></div>`
    : "";
  return `<div class="top8">${cv.from ? `<button class="tl8 bk12" data-click="cvFrom()"><span class="ms">arrow_back</span>Back to the ${cv.from.name}</button>` : '<span class="city8">Chests</span>'}<button class="tl8" data-click="closeCv()">${cv.from ? "To the island" : "Back to the island"}</button></div>${sides}
  <label class="sr10"><span class="ms">search</span><input id="cvQ" type="search" autocomplete="off" spellcheck="false" placeholder="${g ? "Item, chest or player" : "Item or chest"}" aria-label="Search the chests" value="${esc(cv.q)}" data-input="cvType(this.value)" data-enter="cvFirst()"><kbd>/</kbd></label>`;
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const chestImg = (c) => icon(c.items[0]?.img ?? CHEST_IMG, 64);
const chestLine = (h, c, sub = chestSub(c)) =>
  `<button class="ln" data-click="cvGo('${h.key}',${c.j})"><img src="${chestImg(c)}" alt=""><span class="tx"><b>${c.n}</b><small>${sub}</small></span><b class="num">${c.v ? fmt(c.v) : ""}</b></button>`;
/** What our program does not know (any more) about a chest. */
const stale = (c) => ({ new: "Not opened yet", old: `Last opened ${ago(c.at)}` })[c.state] ?? "";
function chestSub(c) {
  if (c.state === "new") return stale(c);
  const parts = c.items.length ? [plural(c.items.length, "item")] : [];
  if (c.b.length) parts.push(`regear for ${c.b.slice(0, 2).map((r) => esc(r.w)).join(", ")}${c.b.length > 2 ? ` and ${c.b.length - 2} more` : ""}`);
  if (c.state) parts.push(stale(c).toLowerCase());
  return parts.join(", ") || "Empty";
}

export function cvBody() {
  const list = places();
  if (cv.q.trim().length > 1) return hitsHTML(list);
  const open = cv.open && chestAt(list, cv.open.key, cv.open.j);
  if (open) return chestHTML(...open);
  cv.open = null;
  if (cv.draft) return cvForm();
  const house = list.find((h) => h.key === cv.house);
  if (house) return houseHTML(house);
  cv.house = null;
  const waiting = inGuild() ? openRegears().length : 0;
  const left = openRoute(list, S.city).reduce((n, s) => n + s.chests.length, 0);
  const tabs = [["chests", "Chests"], ...(left || cv.tab === "open" ? [["open", `To open${left ? ` ${left}` : ""}`]] : []), ...(inGuild() ? [["regear", `Regears${waiting ? ` ${waiting}` : ""}`]] : []), ["craft", "Collect"]];
  if (!tabs.some(([k]) => k === cv.tab)) cv.tab = "chests";
  const head = `<div class="seg fill">${tabs.map(([k, l]) => `<button class="${cv.tab === k ? "on" : ""}" data-click="cvTab('${k}')">${l}</button>`).join("")}</div>`;
  return head + { chests: allHTML, open: openHTML, regear: cvRegears, craft: craftHTML }[cv.tab](list);
}

function houseHTML(h) {
  const add = canChange() ? `<button class="ln fr" data-click="cvAdd('${h.key}')"><span class="pl"><span class="ms">add</span></span><span class="tx"><b>Add a chest</b></span></button>` : "";
  return `<div class="hd8"><button class="ib" data-click="cvBack()" title="All chests"><span class="ms">arrow_back</span></button><div><b>${h.n}</b><small>${plural(h.chests.length, "chest")}</small></div></div><div class="big8"><b>${fmt(h.v)}</b><span>in here</span></div><div class="lst">${h.chests.map((c) => chestLine(h, c)).join("")}${add}</div>`;
}

function allHTML(list) {
  const n = list.reduce((a, h) => a + h.chests.length, 0);
  if (!n)
    return `<div class="emp"><b>No chests yet</b><p>Click a building on the map to put a chest in it. Then paste its log from the game to fill it.</p>${canChange() ? `<button class="btn primary wide" data-click="cvAdd('${list[1]?.key ?? "bank"}')">Add a chest to ${list[1] ? list[1].n : "the bank"}</button>` : ""}</div>`;
  const houses = list
    .filter((h) => h.chests.length)
    .map((h) => `<div><button class="sec hs10" data-click="cvGo('${h.key}')"><span>${h.n}</span><span>${fmt(h.v)}</span></button><div class="lst">${h.chests.map((c) => chestLine(h, c)).join("")}</div></div>`);
  return `<div class="big8"><b>${fmt(list.reduce((a, h) => a + h.v, 0))}</b><span>in ${plural(n, "chest")}</span></div>${houses.join("")}`;
}

/** The chests to open in the game, house by house on the shortest way; each one goes by itself once it was opened. */
function openHTML(list) {
  const way = openRoute(list, S.city);
  if (!way.length) return '<div class="emp"><b>Every chest is up to date</b><p>Chests you did not open for 5 days show up here again.</p></div>';
  const stops = way.map(
    ({ h, chests }, i) => `<div class="ln st10"><i class="no">${i + 1}</i><button class="tx" data-click="cvGo('${h.key}')"><b>${h.n}</b><small>${chests.map((c) => `${c.n}, ${stale(c).toLowerCase()}`).join("<br>")}</small></button></div>`
  );
  const n = way.reduce((sum, s) => sum + s.chests.length, 0);
  const how = readerSays().on ? "Open them in the game in this order. They leave the list by themselves." : `Opened in the game while it is connected, they fill and leave the list by themselves. <button class="tl8" data-click="openReader()">Connect the game</button>`;
  return `<div class="big8"><b>${n}</b><span>${n === 1 ? "chest" : "chests"} to open</span></div><div class="sub8">${how}</div><div class="lst">${stops.join("")}</div>`;
}

function chestHTML(h, c) {
  const first = (hit) => (a, b) => hit(b) - hit(a);
  const items = [...c.items].sort(first((x) => x.id === cv.open.id));
  const regears = [...c.b].sort(first((r) => r.id === cv.open.rg));
  const at = `'${h.key}',${c.j}`;
  const edit = canChange();
  const name = edit ? `<label><input id="cvN" maxlength="24" value="${esc(c.raw)}" aria-label="Chest name" spellcheck="false" data-change="cvName(${at},this.value)" data-enter=""><span class="ms">edit</span></label>` : `<b>${c.n}</b>`;
  const inside = items.map((x) => `<div class="ln ${x.id === cv.open.id ? "me" : ""}"><img src="${icon(x.img, 64)}" alt=""><span class="tx"><b>${x.name}</b><small>${x.p ? `${fmt(x.p)} each` : "No price yet"}</small></span><b class="num">${fmtInt(x.n)}×</b></div>`);
  const log = edit
    ? `<div class="lgp"><textarea id="gLogIn" class="login" aria-label="Chest log" placeholder="In game: open the chest, Log, Copy. Then paste here."></textarea><button class="btn wide" data-click="cvLog(${at})">Add the chest log</button><div class="sub8">${cv.msg || (inGuild() ? "Fills the chest, and shows who picked up a regear or took one that was not theirs." : "Fills the chest. The same lines pasted twice count once.")}</div></div>`
    : "";
  return `<div class="hd8"><button class="ib" data-click="cvBack()" title="${atStart() ? `Back to the ${cv.from.name}` : "Back"}"><span class="ms">arrow_back</span></button><div class="cn9">${name}<small>${h.n}, chest ${c.j + 1} of ${h.chests.length}</small></div></div><div class="big8"><b>${fmt(c.v)}</b><span>in this chest</span></div>${regears.map(rgCard).join("")}
  ${items.length ? `<div class="lst">${inside.join("")}</div>` : regears.length ? "" : '<div class="sub8">Nothing in here yet.</div>'}${inGuild() && canEdit() ? `<button class="btn wide" data-click="cvNew('',${at})">Put a regear in here</button>` : ""}${log}${edit ? `<button class="tl8" data-click="openChest(${at})">Prices and more</button>` : ""}`;
}

// ---- search

/** The same search on the player's other islands and the guild's. */
function elsewhere(text) {
  const out = [];
  const own = (city, who) => {
    if (!P[city] || !ST[city]) return;
    const f = findIn(placesOf(city), text);
    const where = `${city}${chars().length > 1 ? `, ${esc(chOf(who).n)}` : ""}`;
    for (const m of [...f.items, ...f.chests]) out.push({ m, where, city, who });
  };
  if (!ui.visit && !searchWords(text).regear) for (const c of chars()) withCh(c.id, () => owned().forEach((city) => (city !== S.city || c.id !== S.ch) && own(city, c.id)));
  return out.slice(0, 10);
}

let others = [];
function hitsHTML(list) {
  const { regear, words } = searchWords(cv.q);
  const f = findIn(list, cv.q);
  others = elsewhere(cv.q);
  const part = (title, lines) => (lines.length ? `<div>${secI(title)}<div class="lst">${lines.join("")}</div></div>` : "");
  const item = ({ h, c, x }) =>
    `<button class="ln" data-click="cvGo('${h.key}',${c.j},${q(x.id)})"><img src="${icon(x.img, 64)}" alt=""><span class="tx"><b>${x.name}</b><small>${h.n}, ${c.n}</small></span><b class="num">${fmtInt(x.n)}×</b></button>`;
  const found = part("Regears", f.regears.map((x) => rgLine(x.r))) + part("Items", f.items.slice(0, 12).map(item)) + part("Chests", f.chests.slice(0, 8).map(({ h, c }) => chestLine(h, c, h.n)));
  const away = part(
    "On other islands",
    others.map(({ m, where }, k) => `<button class="ln" data-click="cvElse(${k})"><img src="${m.x ? icon(m.x.img, 64) : chestImg(m.c)}" alt=""><span class="tx"><b>${m.x ? m.x.name : m.c.n}</b><small>${where}, ${m.c.n}</small></span><b class="num">${m.x ? `${fmtInt(m.x.n)}×` : ""}</b></button>`)
  );
  return (found || nothing(regear, words.join(" "), !!others.length)) + away;
}
function nothing(regear, who, away) {
  if (!regear) return `<div class="emp"><b>Not in these chests</b><p>${away ? "But found somewhere else." : "Try a part of the name, or a tier like T8."}</p></div>`;
  const button = inGuild() && canEdit() ? `<button class="btn primary wide" data-click="cvNew(${q(who)})">Prepare one</button>` : "";
  return `<div class="emp"><b>No regear${who ? ` for ${esc(who)}` : ""}</b><p>${inGuild() ? "Nothing is waiting in a chest here." : "Regears lie on the guild island."}</p>${button}</div>`;
}

function cvType(text) {
  cv.q = text;
  cv.draft = null;
  if (cv.open || cv.house) {
    cv.open = cv.house = null;
    ui.view?.fit();
  }
  $("#cvR").innerHTML = cvBody();
  cvMap();
}
/** Enter opens the first hit. */
function cvFirst() {
  const f = findIn(places(), cv.q);
  const hit = f.items[0] ?? f.chests[0];
  if (f.regears[0]) rgGo(f.regears[0].r.id);
  else if (hit) cvGo(hit.h.key, hit.c.j, hit.x?.id);
  else if (others.length) cvElse(0);
}
function cvElse(k) {
  const { m, city, who } = others[k];
  void toOwn(() => cvGo(m.h.key, m.c.j, m.x?.id), city, who);
}

// ---- collecting materials for crafting

let recipes = null;
const craftList = () => (inGuild() ? guild.doc.craft : (S.craft ??= {}));
function setCraft(id, n) {
  const change = (list) => {
    const count = Math.max(0, Math.min(999, Math.floor(+n || 0)));
    if (count) list[id] = count;
    else delete list[id];
  };
  cv.done = {};
  if (inGuild()) editGuild((doc) => change(doc.craft));
  else {
    change(craftList());
    save();
  }
  redrawIns();
}
const routeNow = (list) => (recipes ? collectRoute(list, materialsFor(recipes, craftList()), S.city) : { way: [], buy: [] });

function craftHTML(list) {
  if (!recipes) {
    loadRecipes().then(
      (r) => {
        recipes = r;
        if (S.cv) renderIns();
      },
      () => toast("The recipes did not load. Try again in a moment.")
    );
    return '<div class="sub8">Loading the recipes…</div>';
  }
  const want = craftList();
  const ids = Object.keys(want).filter((id) => recipes.has(id));
  const edit = !inGuild() || canEdit();
  const { way, buy } = routeNow(list);
  const next = way.find((s) => !cv.done[s.k]);
  const go = (s) => `cvGo('${s.h.key}',${s.c.j},'${s.take[0][0]}')`;
  const wanted = ids.map((id) => {
    const n = edit ? `<input class="qt10" type="number" min="0" max="999" value="${want[id]}" aria-label="How many" data-change="setCraft('${id}',this.value)">` : `<b class="num">${want[id]}×</b>`;
    return `<div class="ln"><img src="${icon(id, 64)}" alt=""><span class="tx"><b>${nm(id)}</b></span>${n}</div>`;
  });
  let html = `<div>${secI("What do you want to craft?", "Counts the full materials. What the station gives back comes on top.")}<div class="lst">${wanted.join("")}</div>${edit ? '<input class="inp" id="crQ" type="search" autocomplete="off" aria-label="Add an item" placeholder="Add an item, like Broadsword T6 .1" data-input="craftFind(this.value)"><div class="lst" id="crHits"></div>' : ""}</div>`;
  if (!ids.length) return `${html}<div class="sub8">You get the chests that hold the materials, in walking order.</div>`;
  const have = ids.map((id) => [id, list.reduce((a, h) => a + h.chests.reduce((b, c) => b + (c.items.find((x) => x.id === id)?.n || 0), 0), 0)]).filter(([, n]) => n);
  if (have.length) html += `<div class="sub8">Already in a chest: ${have.map(([id, n]) => `${n}× ${nm(id)}`).join(", ")}.</div>`;
  if (way.length) {
    const stops = way.map(
      (s, i) =>
        `<div class="ln st10 ${cv.done[s.k] ? "dn" : ""}"><i class="no">${i + 1}</i><button class="tx" data-click="${go(s)}"><b>${s.c.n}</b><small>${s.take.map(([id, n]) => `${fmtInt(n)} ${nm(id)}`).join(", ")}</small></button><button class="ck10" data-click="cvTick('${s.k}')" title="Got it"><span class="ms">check</span></button></div>`
    );
    html += `<div>${secI("Collect", "The shortest way from where you arrive.", `${way.filter((s) => cv.done[s.k]).length} of ${way.length}`)}<div class="lst">${stops.join("")}</div></div>${next ? `<button class="btn primary wide" data-click="${go(next)}">Go to ${next.c.n}</button>` : `<div class="nx go"><div><b>You have everything${buy.length ? " from the chests" : ""}</b></div></div>`}`;
  }
  if (buy.length) {
    const lines = buy.map(([id, n]) => `<div class="ln"><img src="${icon(id, 64)}" alt=""><span class="tx"><b>${nm(id)}</b><small>${fmtInt(n)} for ${fmt(n * idPrice(id))}</small></span></div>`);
    html += `<div>${secI("Still to buy", "", fmt(buy.reduce((a, [id, n]) => a + n * idPrice(id), 0)))}<div class="lst">${lines.join("")}</div></div>`;
  }
  return html;
}
/** "broadsword t6 .1" -> items one can craft; plain names mean the lowest tier first. */
function craftFind(text) {
  const words = text.toLowerCase().replace(/[.@]([0-3])/, " .$1").split(/\s+/).filter(Boolean);
  const hits = [];
  if (text.trim().length > 1)
    for (const [id, { name }] of recipes) {
      const e = id.split("@")[1] ?? 0;
      const hay = `${name.toLowerCase()} ${id.slice(0, 2).toLowerCase()} .${e}`;
      if (words.every((w) => hay.includes(w)) && hits.push([id, name]) === 8) break;
    }
  $("#crHits").innerHTML = hits.map(([id, name]) => `<button class="ln" data-click="setCraft('${id}',1)"><img src="${icon(id, 64)}" alt=""><span class="tx"><b>${name}</b></span><span class="ms">add</span></button>`).join("");
}

// ---- the 3D view

const peek = (ids) => `<span class="pk">${ids.slice(0, 3).map((id) => `<img src="${icon(id, 48)}" alt="">`).join("")}</span>`;
const names = (c, max) => c.b.slice(0, max).map((r) => esc(r.w)).join(", ") + (c.b.length > max ? ` +${c.b.length - max}` : "");

/** Signs over the houses and chests, what is found or next, the way to walk. */
function cvData() {
  const list = places();
  const searching = cv.q.trim().length > 1;
  const at = (x) => `${x.h.key}:${x.c.j}`;
  const hit = new Set();
  const no = {};
  const take = {};
  let stops = [];
  if (searching) {
    const f = findIn(list, cv.q);
    const all = [...f.regears, ...f.items, ...f.chests];
    all.forEach((x) => hit.add(at(x)));
    if (all.length) stops = [all[0].h.key];
  } else if (cv.draft) {
    if (cv.draft.h) hit.add(`${cv.draft.h}:${cv.draft.j}`);
  } else if (cv.tab === "craft") {
    const { way } = routeNow(list);
    way.forEach((s, i) => {
      no[s.k] = i + 1;
      take[s.k] = s.take.map(([id]) => id);
      if (!cv.done[s.k]) hit.add(s.k);
    });
    stops = way.filter((s) => !cv.done[s.k]).map((s) => s.h.key);
  } else if (cv.tab === "open" && !cv.open && !cv.house) {
    const way = openRoute(list, S.city);
    way.forEach(({ h, chests }, i) => {
      no[h.key] = i + 1;
      for (const c of chests) hit.add(at({ h, c }));
    });
    stops = way.map((s) => s.h.key);
  } else if (cv.tab === "regear" && !cv.open) {
    for (const h of list) for (const c of h.chests) if (c.b.length) hit.add(at({ h, c }));
  }
  if (cv.open) stops = [cv.open.key];
  const dim = searching || !!cv.draft || hit.size > 0;
  return {
    stops,
    key: cv.house,
    houses: list.map((h) => {
      const found = h.chests.filter((c) => hit.has(at({ h, c })));
      const show = dim && found.length ? found : h.chests;
      const badge = (k) => (no[k] ? `<i class="no">${no[k]}</i>` : "");
      const line = (c) => {
        const k = at({ h, c });
        const middle = c.b.length ? `<em>${c.b.length > 2 ? `${c.b.length} regears` : names(c, 2)}</em>` : peek(take[k] ?? c.items.map((x) => x.img));
        return `<button data-j="${c.j}">${badge(k)}<span class="nm">${c.n}</span>${middle}<span class="vl">${c.v ? fmt(c.v) : "–"}</span></button>`;
      };
      const card = (c) => {
        const pics = c.items.slice(0, 4).map((x) => `<span><img src="${icon(x.img, 48)}" alt="">${fmtInt(x.n)}</span>`);
        if (c.items.length > 4) pics.push(`<span class="mr">+${c.items.length - 4}</span>`);
        return `<div class="hh">${badge(at({ h, c }))}<b>${c.n}</b><span>${c.v ? fmt(c.v) : "Empty"}</span></div>${pics.length ? `<div class="pk">${pics.join("")}</div>` : ""}${c.b.length ? `<em>Regear: ${names(c, 3)}</em>` : ""}`;
      };
      return {
        key: h.key,
        t: h.t,
        vault: h.vault,
        off: dim && !found.length,
        html: `<div class="hh">${badge(h.key)}<b>${h.n}</b><span>${h.chests.length ? fmt(h.v) : "No chests"}</span></div>${show.slice(0, 5).map(line).join("")}${show.length > 5 ? `<small>${show.length - 5} more</small>` : ""}`,
        chests: h.chests.map((c) => ({
          col: h.col,
          fill: c.fill,
          gift: c.b.length,
          sel: cv.open?.key === h.key && cv.open.j === c.j,
          hit: dim ? hit.has(at({ h, c })) : undefined,
          html: card(c)
        }))
      };
    })
  };
}
export function cvMap() {
  if (S.cv && is3dOn()) ui.view.cvSet(cvData());
}

/** Opens the chests of the island shown, on the way to the ones nobody opened. */
function openMissing() {
  if (!S.cv) openCv();
  if (!S.cv) return;
  Object.assign(cv, { tab: "open", house: null, open: null });
  renderIns();
  ui.view?.fit();
}

register({
  cvMissing: openMissing,
  openCv,
  closeCv,
  cvGo,
  cvBack,
  cvFrom,
  cvSide,
  cvType,
  cvFirst,
  cvElse,
  setCraft,
  craftFind,
  cvTab(tab) {
    Object.assign(cv, { tab, open: null, house: null });
    renderIns();
    if (is3dOn() && ui.view.cvNear()) ui.view.fit();
  },
  cvTick(k) {
    cv.done[k] = !cv.done[k];
    renderIns();
  },
  cvName(key, j, name) {
    renameChest(key, j, name);
    redrawIns();
  },
  cvAdd(key) {
    const j = addChest(key, false);
    if (j < 0) return;
    cvGo(key, j);
    if (innerWidth > 700) $("#cvN")?.select();
  },
  cvLog(key, j) {
    const msg = pasteLog(key, j, $("#gLogIn").value);
    cv.msg = msg;
    redrawIns();
  }
});
