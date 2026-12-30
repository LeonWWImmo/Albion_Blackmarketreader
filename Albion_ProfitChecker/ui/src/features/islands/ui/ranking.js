// The ranking: a page of its own over the island. The three richest stand on the podium of the picture, below it
// everybody in one list, one after the other, by what they own: the items in all chests and the silver. A click
// on a player shows their history day by day (api/_lib/islandsStore.js, the table island_days).
import { api, signedIn } from "../core/api.js";
import { esc, fmt, fmtInt } from "../core/format.js";
import { guild } from "../core/guild.js";
import { worthDays } from "../core/ledger.js";
import { S, save, ui } from "../core/state.js";
import { pushNow } from "../core/sync.js";
import { register } from "./actions.js";
import { avatarHTML } from "./avatar.js";
import { bindCurves, curveHTML, dayText, sinceHTML } from "./curve.js";
import { $, copyTxt, inf, later, more, runNumbers } from "./kit.js";
import { REGION } from "./live.js";
import { closeStage, furnish, openStage } from "./stage.js";
import { visitIsland } from "./visit.js";

/** The leagues by what somebody owns, the highest first; k is the metal of the medal. */
export const LEAGUES = [
  ["legendary", "Sovereigns", "Sovereign", 500e6],
  ["gold", "Dukes", "Duke", 100e6],
  ["silver", "Barons", "Baron", 25e6],
  ["bronze", "Merchants", "Merchant", 5e6],
  ["iron", "Settlers", "Settler", 0]
].map(([k, many, one, from]) => ({ k, many, one, from }));
export const leagueOf = (v) => LEAGUES.find((l) => v >= l.from);
/** The league as a small mark on the player's picture. */
const faceHTML = (x) => avatarHTML(x.look, x.n, { small: `<img class="ml9" src="/picture/islands/league-${leagueOf(x.v).k}.webp" alt="" loading="lazy">` });

const LOOK = {
  private: ["Nobody", "Nobody can open your island."],
  guild: ["My guild", "Only members of your guild island can open it."],
  public: ["Everyone", "Everyone can open your island."]
};
const look = () => (LOOK[S.look] ? S.look : "private");

/** How far back the arrows look. */
const BACK = [[1, "1 day"], [7, "7 days"], [30, "30 days"]];
const SORT = {
  place: ["Richest", (a, b) => a.r - b.r],
  gain: ["Gained most", (a, b) => gainOf(b) - gainOf(a) || a.r - b.r],
  up: ["Climbed most", (a, b) => climbOf(b) - climbOf(a) || a.r - b.r]
};
const gainOf = (x) => (x.v0 === undefined ? 0 : x.v - x.v0);
const climbOf = (x) => (x.was ? x.was - x.r : 0);

const FRESH = { scope: "all", days: 7, rows: null, since: null, me: null, error: "", q: "", league: "all", open: false, sort: "place", pick: null, line: "v" };
/**
 * rows, since: the server's list and the day it compares with; me: the player's own row among everybody. Filters: q the
 * name, league, open only islands one can visit, sort. pick: the player whose history is open, line: its total ("v") or place ("r").
 */
const state = { ...FRESH };
/** The days of the players looked at: id -> { days } | { error } | null while it loads. */
const past = new Map();
let entered = false;
const numbers = new Map();

/** The player's place, once the ranking was open. */
export const myRank = () => state.me?.r ?? "";

/** One of the three on the podium: name and wealth stand on the front of the stone. */
function standHTML(x, i) {
  if (!x) return `<div class="pd9 p${i + 1}"><b>${i ? "" : "Still free"}</b></div>`;
  const inner = `${avatarHTML(x.look, x.n)}<em>${x.r}</em><b>${esc(x.n)}</b><span data-n="${+x.v}" data-key="p${i}" data-as="short">${fmt(x.v)}</span>`;
  return x.open && !x.me ? `<button class="pd9 p${i + 1}" data-click="rankVisit('${esc(x.id)}')" title="Visit ${esc(x.n)}'s island">${inner}</button>` : `<div class="pd9 p${i + 1}">${inner}</div>`;
}

// ---- the list

/** The rows that fit the filters. */
function listed() {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  return (state.rows ?? [])
    .filter((x) => (state.league === "all" || leagueOf(x.v).k === state.league) && (!state.open || x.open) && words.every((w) => `${x.n} ${x.g}`.toLowerCase().includes(w)))
    .sort(SORT[state.sort][1]);
}
/** How many places somebody climbed (or fell), with a sign and a word for who does not see the arrow. */
function climbHTML(x) {
  if (!state.since) return "";
  if (!x.was) return '<small class="nw">new</small>';
  const by = climbOf(x);
  if (!by) return '<small aria-label="same place">–</small>';
  return `<small class="${by > 0 ? "up" : ""}" title="${by > 0 ? "Up" : "Down"} ${Math.abs(by)} since ${dayText(state.since)}, was #${x.was}"><span class="ms">${by > 0 ? "arrow_upward" : "arrow_downward"}</span>${Math.abs(by)}</small>`;
}
function rowHTML(x) {
  const on = state.pick === x.id;
  const gain = gainOf(x);
  const visit = x.me ? "" : x.open ? `<button class="btn" data-click="rankVisit('${esc(x.id)}')">Visit</button>` : '<span class="ms" title="Private island">lock</span>';
  const league = leagueOf(x.v);
  return `<div class="rk-row ${x.me ? "me" : ""} ${on ? "on" : ""}" id="rk-${esc(x.id)}"><button class="rk-go" aria-expanded="${on}" data-click="rankPick('${esc(x.id)}')" title="${on ? "Close the history" : "Show the history"}">
      <span class="num rt">${fmtInt(x.r)}</span><span class="ch">${climbHTML(x)}</span>${faceHTML(x)}<span class="tx"><b>${esc(x.n)}${x.me ? " <i>You</i>" : ""}</b><small>${[league.one, x.g && esc(x.g)].filter(Boolean).join(", ")}</small></span>
      <span class="num gn ${gain > 0 ? "up" : ""}">${state.since && x.v0 !== undefined ? (gain ? `${gain > 0 ? "+" : "−"}${fmt(Math.abs(gain))}` : "±0") : ""}</span><b class="num">${fmt(x.v)}</b><span class="ms ex">expand_more</span></button><span class="vs">${visit}</span></div>${on ? pastHTML(x) : ""}`;
}
const today = () => new Date().toISOString().slice(0, 10);
/** A player's days with today's row; one's own also from before the server noted them. */
function daysOf(x, days) {
  const all = new Map();
  if (x.me) for (const d of worthDays(180)) all.set(d.d, { d: d.d, v: d.v });
  for (const d of days) all.set(d.d, d);
  all.set(today(), { d: today(), v: x.v, ...(state.scope === "all" && { r: x.r }) });
  return [...all.values()].sort((a, b) => a.d.localeCompare(b.d));
}
/** The history of one player, below their row; on a phone with the way to their island. */
function pastHTML(x) {
  const visit = x.open && !x.me ? `<button class="btn wide go" data-click="rankVisit('${esc(x.id)}')">Visit the island</button>` : "";
  return `<div class="rk-past">${daysHTML(x)}${visit}</div>`;
}
function daysHTML(x) {
  const got = past.get(x.id);
  if (!got) return "<p>Loading</p>";
  if (got.error) return `<p>${esc(got.error)}</p>`;
  const days = daysOf(x, got.days);
  const places = days.filter((d) => d.r);
  if (days.length < 2) return "<p><b>The history starts today.</b> Every day the total and the place are noted once. From tomorrow on you see here how they change.</p>";
  const line = state.line === "r" && places.length > 1 ? "r" : "v";
  const seg = places.length > 1 ? `<div class="seg">${[["v", "Total"], ["r", "Place"]].map(([k, l]) => `<button class="${line === k ? "on" : ""}" data-click="rankLine('${k}')">${l}</button>`).join("")}</div>` : "";
  const top = places.length ? places.reduce((a, d) => (d.r <= a.r ? d : a)) : null;
  const best = top && places.length > 1 ? `<span>Best place <b>#${fmtInt(top.r)}</b>, ${dayText(top.d, true)}</span>` : "";
  const shown = line === "r" ? places.map((d) => ({ d: d.d, v: d.r, note: `${fmt(d.v)} in total` })) : days.map((d) => ({ d: d.d, v: d.v, note: d.r ? `Place ${fmtInt(d.r)}` : "" }));
  return `<header><div>${sinceHTML(days)}${best}</div>${seg}</header>${curveHTML("rank", shown, { what: `${line === "r" ? "Place" : "Total"} of ${x.n}`, places: line === "r" })}`;
}
function listHTML() {
  const { rows, error } = state;
  if (error) return `<div class="no9 wrn">${esc(error)}<button class="btn" data-click="rankAgain()">Try again</button></div>`;
  if (!rows) return '<div class="no9">Loading</div>';
  if (!rows.length) return '<div class="no9">Nobody is in here yet.<small>Open your chests with the game connected and take the first place.</small></div>';
  const list = listed();
  if (!list.length) return '<div class="no9">Nobody fits these filters.<button class="btn" data-click="rankClear()">Show everybody</button></div>';
  const then = state.since ? `Since ${dayText(state.since)}` : "";
  return `<div class="rk-hd"><span class="num">Place</span><span>Player</span><span class="num gn">${then}</span><span class="num">Total</span></div>${list.map(rowHTML).join("")}`;
}
/** The player's own place in one line, or how to get in. */
function meHTML() {
  if (!signedIn()) return '<p class="rk-in">You are not in here yet: <a href="/login?next=/islands">sign in</a> and your chests and silver count. Others see your total, never what it is made of.</p>';
  if (!state.rows || state.error) return "";
  const at = state.rows.findIndex((x) => x.me);
  if (at < 0) return '<p class="rk-in">You are not in here yet: connect the game and open your chests, or <button data-click="closeRank();openBank()">note your silver in the bank</button>.</p>';
  const me = state.rows[at];
  const above = state.rows[at - 1]?.r === me.r - 1 ? state.rows[at - 1] : null; // the list ends somewhere: somebody far below knows no neighbour
  return `<p class="rk-in">You are <button data-click="rankMe()">number ${fmtInt(me.r)}</button> with ${fmt(me.v)}${above ? `, ${fmt(Math.max(1, above.v - me.v))} to pass ${esc(above.n)}` : ""}.</p>`;
}
function filtersHTML() {
  const seg = (list, now, go) => `<div class="seg">${list.map(([k, l]) => `<button class="${k === now ? "on" : ""}" aria-pressed="${k === now}" data-click="${go}(${typeof k === "number" ? k : `'${k}'`})">${l}</button>`).join("")}</div>`;
  const rows = state.rows ?? [];
  const leagues = LEAGUES.map((l) => [l, rows.filter((x) => leagueOf(x.v) === l).length]).filter(([l, n]) => n || l.k === state.league);
  const chip = (on, go, name, n, tip) => `<button class="${on ? "on" : ""}" aria-pressed="${on}" data-click="${go}"${tip ? ` title="${tip}"` : ""}>${name}${n ? `<b>${n}</b>` : ""}</button>`;
  return `<div class="bf9"><input class="search" type="search" id="rankQ" placeholder="Search a player or a guild" aria-label="Search the ranking" value="${esc(state.q)}" data-input="rankFind(this.value)">${guild.info ? seg([["all", "Everyone"], ["guild", esc(guild.info.name)]], state.scope, "rankScope") : ""}${seg(BACK, state.days, "rankDays")}</div>
    <div class="bc9">${chip(state.league === "all", "rankLeague('all')", "All leagues")}${leagues.map(([l, n]) => chip(state.league === l.k, `rankLeague('${l.k}')`, l.many, n, l.from ? `From ${fmt(l.from)}` : `Up to ${fmt(LEAGUES.at(-2).from)}`)).join("")}<select aria-label="Order" data-change="rankSort(this.value)">${Object.entries(SORT).map(([k, [l]]) => `<option value="${k}"${k === state.sort ? " selected" : ""}>${l}</option>`).join("")}</select>${chip(state.open, "rankOpen()", "Open to visit")}</div>`;
}
function ownHTML() {
  if (!signedIn()) return "";
  const seg = Object.entries(LOOK).map(([k, [label]]) => `<button class="${look() === k ? "on" : ""}" data-click="setLook('${k}')">${label}</button>`).join("");
  return more("Your name and who can visit you", `<section class="rk-own"><div><h3>Your name</h3><input class="inp" maxlength="24" placeholder="Your name" aria-label="Your name" value="${esc(S.shareName || "")}" data-change="setShareName(this.value)" data-enter=""></div>
    <div><h3>Who can open your island ${inf("Your name and the total stay in the ranking. What lies in your chests and how much silver you carry is never shown.")}</h3><div class="seg">${seg}</div><small>${LOOK[look()][1]}</small></div>${state.me && look() !== "private" ? '<button class="btn" data-click="copyMine(this)">Copy link to my island</button>' : ""}</section>`);
}
const HELP = `<dl class="hw9"><dt>Where does my picture come from?</dt><dd>From your avatar and ring in Albion, once you linked your character under battle trophies and it has a kill of the last two months. Albion does not give out the pictures themselves, so we show the item that comes closest.</dd><dt>Who is in here?</dt><dd>Only players who use Islands here, are signed in and connected the game or noted what they own. It is no list of all players of Albion.</dd><dt>What counts?</dt><dd>The items in all your chests at today's prices and the silver of all your characters. With the game connected both are read by themselves, else what you typed in counts. What your buildings cost does not count.</dd><dt>What do others see?</dt><dd>Your name, your guild island, the total and how total and place changed day by day. Never what it is made of.</dd><dt>When does it change?</dt><dd>As soon as your plan is saved. Prices are today's, so your total moves with the market. The history notes every day once.</dd></dl>`;

function draw() {
  const el = $("#rank9");
  if (!el) return;
  const { scrollTop } = el;
  const top = (state.rows ?? []).filter((x) => x.r <= 3);
  const where = state.scope === "guild" ? esc(guild.info.name) : REGION[ui.region];
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeRank()" aria-label="Close"><span class="ms">close</span></button>
    <div class="pds9 night">${state.rows ? [0, 1, 2].map((i) => standHTML(top[i], i)).join("") : ""}</div>
    <div class="rk"><header class="night"><div><h2>Ranking</h2><small>The richest of ${where}</small></div></header><div class="rk-top"></div>
    <div class="rk-say"><p>Only players who use Islands and connected it are in here, not everybody in Albion.</p>${meHTML()}</div>
    <div id="rankF">${filtersHTML()}</div><div class="rk-list" id="rankL">${listHTML()}</div>${ownHTML()}${more("How it works", HELP)}</div>`;
  el.scrollTop = scrollTop;
  bindCurves(el);
  if (state.rows) runNumbers(el, numbers, el.classList.contains("enter") ? 900 : 0);
}
/** Only the list, so that who types keeps the search field. */
function drawList() {
  $("#rankL").innerHTML = listHTML();
  bindCurves($("#rankL"));
}
/** Changes the filters and draws again. */
function show(change) {
  Object.assign(state, change);
  draw();
}

async function load() {
  const { scope, days } = state;
  try {
    await pushNow(); // the own value as it is now
    const { rows, since } = await api.ranking(ui.region, scope, days);
    if (scope !== state.scope || days !== state.days) return;
    Object.assign(state, { rows, since: since ?? null, error: "" });
    if (scope === "all") state.me = rows.find((x) => x.me) ?? null;
  } catch (error) {
    if (scope !== state.scope || days !== state.days) return;
    Object.assign(state, { rows: null, error: error.message });
  }
  if ($("#rankQ") && document.activeElement === $("#rankQ")) drawList();
  else draw();
}
async function pick(id) {
  if (state.pick === id) return show({ pick: null });
  show({ pick: id });
  if (past.get(id)?.days) return;
  try {
    past.set(id, await api.history(id));
  } catch (error) {
    past.set(id, { error: error.message });
  }
  if ($("#rank9") && state.pick === id) draw();
}

export function openRank(scope = guild.info ? state.scope : "all") {
  if (ui.visit) return;
  if (scope !== state.scope) Object.assign(state, { rows: null, since: null });
  state.scope = scope;
  if (!$("#rank9")) {
    numbers.clear();
    past.clear();
    Object.assign(state, { q: "", league: "all", open: false, sort: "place", pick: null });
    const el = openStage("rank9", "Ranking", { full: true });
    if (!entered) {
      el.classList.add("enter");
      later(() => el.classList.remove("enter"), 3200);
    }
    entered = true;
    furnish(el, "podium");
  }
  draw();
  void load();
}
export const closeRank = () => closeStage("rank9");
export function resetRank() {
  Object.assign(state, FRESH);
  past.clear();
}

/** Changes what others see and loads the ranking again. */
function change(key, value) {
  S[key] = value;
  save();
  openRank();
}
register({
  openRank: () => openRank(),
  rankScope: openRank,
  rankAgain: () => openRank(),
  closeRank,
  rankDays(days) {
    show({ days });
    void load();
  },
  rankFind(q) {
    state.q = q;
    drawList();
  },
  rankLeague: (league) => show({ league }),
  rankSort: (sort) => show({ sort }),
  rankOpen: () => show({ open: !state.open }),
  rankClear: () => show({ q: "", league: "all", open: false }),
  rankPick: (id) => void pick(id),
  rankLine: (line) => show({ line }),
  /** Goes to the player's own row and opens its history. */
  rankMe() {
    const { id } = state.rows.find((x) => x.me);
    show({ q: "", league: "all", open: false, sort: "place" });
    if (state.pick !== id) void pick(id);
    $(`#rk-${id}`)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  },
  rankVisit(id) {
    closeRank();
    void visitIsland(id);
  },
  setShareName: (name) => change("shareName", name.trim().slice(0, 24)),
  setLook: (k) => change("look", k),
  copyMine: (btn) => void copyTxt(`${location.origin}/islands?visit=${state.me.id}`, btn)
});
