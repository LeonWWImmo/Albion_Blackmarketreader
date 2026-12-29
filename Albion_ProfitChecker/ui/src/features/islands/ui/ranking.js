// The ranking: a page of its own over the island. The three richest stand on the podium of the picture, below it
// the player's own place and every league, by what somebody owns: the items in all chests and the silver.
import { api, signedIn } from "../core/api.js";
import { esc, fmt, fmtInt } from "../core/format.js";
import { guild } from "../core/guild.js";
import { S, save, ui } from "../core/state.js";
import { pushNow } from "../core/sync.js";
import { register } from "./actions.js";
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
const medal = (l, cls = "ml9") => `<img class="${cls}" src="/picture/islands/league-${l.k}.webp" alt="" loading="lazy">`;

const LOOK = {
  private: ["Nobody", "Nobody can open your island."],
  guild: ["My guild", "Only members of your guild island can open it."],
  public: ["Everyone", "Everyone can open your island."]
};
const look = () => (LOOK[S.look] ? S.look : "private");

const FRESH = { scope: "all", rows: null, me: null, error: "" };
const state = { ...FRESH };
let entered = false;
const numbers = new Map();

/** The player's place, once the ranking was open. */
export const myRank = () => state.me?.r ?? "";

/** Notes today's place and how it stood the last day the player looked. */
function notePlace(r) {
  const today = new Date().toISOString().slice(0, 10);
  const old = S.rank;
  if (old?.d === today && old.r === r) return;
  S.rank = old?.d === today ? { ...old, r } : { d: today, r, ...(old && { was: old.r }) };
  save();
}

/** One of the three on the podium: name and wealth stand on the front of the stone. */
function standHTML(x, i) {
  if (!x) return `<div class="pd9 p${i + 1}"><b>${i ? "" : "Still free"}</b></div>`;
  const inner = `<em>${x.r}</em><b>${esc(x.n)}</b><span data-n="${+x.v}" data-key="p${i}" data-as="short">${fmt(x.v)}</span>`;
  return x.open && !x.me ? `<button class="pd9 p${i + 1}" data-click="rankVisit('${esc(x.id)}')" title="Visit ${esc(x.n)}'s island">${inner}</button>` : `<div class="pd9 p${i + 1}">${inner}</div>`;
}

/** Where the player stands: league, place, who is next. */
function meHTML() {
  if (!signedIn()) return '<section class="rk-me"><div class="rk-w"><h3>Where do you stand?</h3><p>Sign in and your chests and silver count. Others see your total, never what it is made of.</p></div><a class="btn primary" href="/login?next=/islands">Sign in</a></section>';
  const { rows } = state;
  const at = rows?.findIndex((x) => x.me) ?? -1;
  const me = rows?.[at];
  if (!me) return `<section class="rk-me">${medal(LEAGUES.at(-1), "rk-md")}<div class="rk-w"><h3>${rows ? "You are not in yet" : "Loading"}</h3>${rows ? "<p>Connect the game and open your chests, or note your silver in the bank. Then you are in.</p>" : ""}</div>${rows ? '<button class="btn primary" data-click="closeRank();openBank()">Open the bank</button>' : ""}</section>`;
  const league = leagueOf(me.v);
  const up = LEAGUES[LEAGUES.indexOf(league) - 1];
  // the list ends somewhere: somebody far below knows no neighbour
  const above = rows[at - 1]?.r === me.r - 1 ? rows[at - 1] : null;
  const below = rows[at + 1];
  const moved = S.rank?.was && state.scope === "all" ? S.rank.was - me.r : 0;
  const steps = [
    above && `<span><b>${fmt(Math.max(1, above.v - me.v))}</b> to pass ${esc(above.n)}</span>`,
    below && `<span>${esc(below.n)} is <b>${fmt(me.v - below.v)}</b> behind you</span>`,
    moved ? `<span><b class="${moved > 0 ? "up" : ""}">${moved > 0 ? "Up" : "Down"} ${Math.abs(moved)}</b> since your last visit</span>` : ""
  ].filter(Boolean);
  const part = up ? (me.v - league.from) / (up.from - league.from) : 1;
  return `<section class="rk-me">${medal(league, "rk-md")}<div class="rk-w"><small>${league.one}</small><h3>Place <span data-n="${+me.r}" data-key="place">${fmtInt(me.r)}</span><i data-n="${+me.v}" data-key="mine">${fmtInt(me.v)}</i></h3>
    <div class="rk-bar"><i><em style="width:${Math.max(1, part * 100)}%"></em></i>${up ? `<span>${fmt(up.from - me.v)} to ${up.one}</span>${medal(up)}` : "<span>The highest league</span>"}</div>${steps.length ? `<p>${steps.join("")}</p>` : ""}</div></section>`;
}
function lineHTML(x) {
  const inner = `<span class="num rt">${x.r}</span><span class="tx"><b>${esc(x.n)}</b>${x.g || x.me ? `<small>${x.me ? "You" : esc(x.g)}</small>` : ""}</span><b class="num">${fmt(x.v)}</b>`;
  if (x.open && !x.me) return `<button class="ln rk9" data-click="rankVisit('${esc(x.id)}')" title="Visit the island">${inner}<span class="ms">chevron_right</span></button>`;
  return `<div class="ln rk9 ${x.me ? "me" : ""}"${x.me ? "" : ' title="Private island"'}>${inner}<span class="ms">${x.me ? "" : "lock"}</span></div>`;
}
function leaguesHTML() {
  const { rows, error } = state;
  if (error) return `<div class="no9 wrn">${esc(error)}<button class="btn" data-click="rankScope('${state.scope}')">Try again</button></div>`;
  if (!rows) return '<div class="no9">Loading</div>';
  if (!rows.length) return '<div class="no9">Nobody is in here yet.<small>Open your chests with the game connected and take the first place.</small></div>';
  return LEAGUES.map((l) => [l, rows.filter((x) => leagueOf(x.v) === l)])
    .filter(([, list]) => list.length)
    .map(([l, list]) => `<section class="rk-lg"><header>${medal(l)}<h3>${l.many}</h3><small>${l.from ? `from ${fmt(l.from)}` : `up to ${fmt(LEAGUES.at(-2).from)}`}</small></header><div class="tl9b">${list.map(lineHTML).join("")}</div></section>`)
    .join("");
}
function ownHTML() {
  if (!signedIn()) return "";
  const seg = Object.entries(LOOK).map(([k, [label]]) => `<button class="${look() === k ? "on" : ""}" data-click="setLook('${k}')">${label}</button>`).join("");
  return `<section class="rk-own"><div><h3>Your name</h3><input class="inp" maxlength="24" placeholder="Your name" aria-label="Your name" value="${esc(S.shareName || "")}" data-change="setShareName(this.value)" data-enter=""></div>
    <div><h3>Who can open your island ${inf("Your name and the total stay in the ranking. What lies in your chests and how much silver you carry is never shown.")}</h3><div class="seg">${seg}</div><small>${LOOK[look()][1]}</small></div>${state.me && look() !== "private" ? '<button class="btn" data-click="copyMine(this)">Copy link to my island</button>' : ""}</section>`;
}
const HELP = `<dl class="hw9"><dt>What counts?</dt><dd>The items in all your chests at today's prices and the silver of all your characters. With the game connected both are read by themselves, else what you typed in counts. What your buildings cost does not count.</dd><dt>What do others see?</dt><dd>Your name, your guild island and the total. Never what it is made of.</dd><dt>When does it change?</dt><dd>As soon as your plan is saved. Prices are today's, so your total moves with the market.</dd></dl>`;

function draw() {
  const el = $("#rank9");
  if (!el) return;
  const { scrollTop } = el;
  const scopes = guild.info ? `<div class="seg"><button class="${state.scope === "all" ? "on" : ""}" data-click="rankScope('all')">Everyone</button><button class="${state.scope === "guild" ? "on" : ""}" data-click="rankScope('guild')">${esc(guild.info.name)}</button></div>` : "";
  const top = state.rows ?? [];
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeRank()" aria-label="Close"><span class="ms">close</span></button>
    <div class="pds9">${state.rows ? [0, 1, 2].map((i) => standHTML(top[i], i)).join("") : ""}</div>
    <div class="rk"><header><div><h2>Ranking</h2><small>The richest of ${state.scope === "guild" ? esc(guild.info.name) : REGION[ui.region]}</small></div>${scopes}</header><div class="rk-top"></div>${meHTML()}${leaguesHTML()}${ownHTML()}${more("How it works", HELP)}</div>`;
  el.scrollTop = scrollTop;
  if (state.rows) runNumbers(el, numbers, el.classList.contains("enter") ? 900 : 0);
}

async function load() {
  const { scope } = state;
  try {
    await pushNow(); // the own value as it is now
    const { rows } = await api.ranking(ui.region, scope);
    if (scope !== state.scope) return;
    Object.assign(state, { rows, error: "" });
    if (scope === "all") state.me = rows.find((x) => x.me) ?? null;
  } catch (error) {
    Object.assign(state, { rows: null, error: error.message });
  }
  if (scope === "all" && state.me) notePlace(state.me.r);
  draw();
}
export function openRank(scope = guild.info ? state.scope : "all") {
  if (ui.visit) return;
  if (scope !== state.scope) state.rows = null;
  state.scope = scope;
  if (!$("#rank9")) {
    numbers.clear();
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
  closeRank,
  rankVisit(id) {
    closeRank();
    void visitIsland(id);
  },
  setShareName: (name) => change("shareName", name.trim().slice(0, 24)),
  setLook: (k) => change("look", k),
  copyMine: (btn) => void copyTxt(`${location.origin}/islands?visit=${state.me.id}`, btn)
});
