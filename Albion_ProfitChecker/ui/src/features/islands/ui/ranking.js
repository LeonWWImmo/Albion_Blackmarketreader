// The ranking: who has the most stored on their islands, and who may open one's own.
import { api, signedIn } from "../core/api.js";
import { esc, fmt } from "../core/format.js";
import { guild } from "../core/guild.js";
import { S, save, ui } from "../core/state.js";
import { pushNow } from "../core/sync.js";
import { register } from "./actions.js";
import { $, copyTxt, openDr, secI } from "./kit.js";

const LOOK = {
  private: ["Nobody", "Nobody can open your island."],
  guild: ["My guild", "Only members of your guild island can open it."],
  public: ["Everyone", "Everyone can open your island."]
};
const look = () => (LOOK[S.look] ? S.look : "private");
/** Longer lists are cut in the middle: the first places and the ones around the player. */
const SHORT = 12;
const TOP = 7;

const state = { scope: "all", all: false, rows: null, me: null, error: "" };

/** The player's place, once the ranking was open. */
export const myRank = () => state.me?.r ?? "";

function lineHTML(x) {
  const inner = `<span class="num rt">${x.r}</span><span class="tx"><b>${esc(x.n)}</b>${x.g ? `<small>${esc(x.g)}</small>` : ""}</span><b class="num">${fmt(x.v)}</b>`;
  if (x.open && !x.me) return `<button class="ln rk9" data-click="visitIsland('${x.id}')">${inner}<span class="ms">chevron_right</span></button>`;
  return `<div class="ln rk9 ${x.me ? "me" : ""}"${x.me ? "" : ' title="Private island"'}>${inner}<span class="ms">${x.me ? "" : "lock"}</span></div>`;
}
function listHTML() {
  const { rows, error } = state;
  if (error) return `<div class="sub8 wrn">${esc(error)}</div>`;
  if (!rows) return '<div class="sub8">Loading…</div>';
  if (!rows.length) return '<div class="sub8">Nobody is in here yet. Add a chest or silver to a house and be the first.</div>';
  const at = rows.findIndex((x) => x.me);
  const near = (i) => i < TOP || (at >= 0 && Math.abs(i - at) <= 1);
  const lines = [];
  rows.forEach((x, i) => {
    if (state.all || rows.length <= SHORT || near(i)) lines.push(lineHTML(x));
    else if (i === TOP && at > i) lines.push('<div class="gap9"></div>');
  });
  return `<div class="lst">${lines.join("")}</div>${rows.length > SHORT ? `<button class="tl8" data-click="rankAll()">${state.all ? "Show less" : `Show all ${rows.length}`}</button>` : ""}`;
}

function draw() {
  const again = $("#drawer.show .rkd");
  const top = again ? $("#drawer").scrollTop : 0;
  const own = signedIn()
    ? `<div>${secI("Your name in the ranking")}<input class="inp" maxlength="24" placeholder="Your name" aria-label="Your name" value="${esc(S.shareName || "")}" data-change="setShareName(this.value)" data-enter=""></div>
  <div>${secI("Who can open your island")}<div class="seg fill">${Object.entries(LOOK).map(([k, [label]]) => `<button class="${look() === k ? "on" : ""}" data-click="setLook('${k}')">${label}</button>`).join("")}</div><div class="sub8">${LOOK[look()][1]} Your name and the total stay in the ranking. What lies in your chests is never shown.</div>${state.me && look() !== "private" ? '<button class="btn wide" data-click="copyMine(this)">Copy link to my island</button>' : ""}</div>`
    : '<div><div class="sub8">Sign in to be in the ranking. Your plan is then also kept with your account.</div><a class="btn wide" href="/login?next=/islands">Sign in</a></div>';
  const scopes = guild.info ? `<div class="seg fill"><button class="${state.scope === "all" ? "on" : ""}" data-click="rankScope('all')">Everyone</button><button class="${state.scope === "guild" ? "on" : ""}" data-click="rankScope('guild')">${esc(guild.info.name)}</button></div>` : "";
  openDr(`<div class="dr-h rkd"><div><div class="t">Ranking</div><div class="s">The items in all chests at today's prices, plus the silver in the houses and the bank.</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>${scopes}<div>${listHTML()}</div>${own}`);
  $("#drawer").scrollTop = top;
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
  if ($("#drawer.show .rkd")) draw();
}
export function openRank(scope = guild.info ? state.scope : "all") {
  if (ui.visit) return;
  if (scope !== state.scope) state.rows = null;
  state.scope = scope;
  draw();
  void load();
}
export function resetRank() {
  Object.assign(state, { scope: "all", all: false, rows: null, me: null, error: "" });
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
  rankAll() {
    state.all = !state.all;
    draw();
  },
  setShareName: (name) => change("shareName", name.trim().slice(0, 24)),
  setLook: (k) => change("look", k),
  copyMine: (btn) => void copyTxt(`${location.origin}/islands?visit=${state.me.id}`, btn)
});
