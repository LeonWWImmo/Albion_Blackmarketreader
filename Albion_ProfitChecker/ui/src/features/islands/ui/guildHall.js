// The guild hall: one page over the guild's island that says how the guild stands. How many full sets of gear lie
// ready and what is missing, the regears that wait, who put in and took out what, and the members.
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { canEdit, editGuild, guild, openRegears } from "../core/guild.js";
import { setState, sharesOf, stockOf } from "../core/guildStats.js";
import { itemOf, itemPrice } from "../core/market.js";
import { cv, inGuild, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { renderIns } from "./app.js";
import { avatarHTML } from "./avatar.js";
import { openCv, places } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { $, copyTxt, inf, later, runNumbers } from "./kit.js";
import { cvNew, editSet, rgGo, rgLine } from "./regears.js";
import { closeStage, furnish, openStage } from "./stage.js";

const SHARE_DAYS = 30;
const LINES = 12;
const WANT_MAX = 999;
/** In and out: the text searched for, one player only, all lines. */
const FRESH = { q: "", who: "", all: false };
const view = { ...FRESH };
const numbers = new Map();
let entered = false;

const plural = (n, one) => `${fmtInt(n)} ${one}${n === 1 ? "" : "s"}`;
const price = (key) => itemPrice(key) || 0;
const nameOf = (key) => {
  const o = itemOf(key);
  return o.n + (o.e ? ` .${o.e}` : "");
};
const picture = (key) => `<img src="${icon(esc(itemOf(key).img), 96)}" alt="" loading="lazy">`;
const costOf = (buy) => buy.reduce((n, [k, m]) => n + m * price(k), 0);
const states = () => {
  const stock = stockOf(places());
  return guild.doc.sets.map((set) => ({ set, ...setState(set, stock) }));
};

// ---- sets of gear

function setHTML({ set, ready, want, goal, pieces, buy }) {
  const lead = canEdit();
  const full = want > 0 && ready >= want;
  const part = want ? Math.min(100, (ready / want) * 100) : 0;
  const wanted = lead
    ? `<label>of <input class="inp" inputmode="numeric" maxlength="3" placeholder="–" aria-label="How many ${esc(set.n)} sets the guild wants ready" value="${want || ""}" data-change="guildWant(${q(set.n)},this.value)" data-enter=""> wanted</label>`
    : want ? `<label>of ${fmtInt(want)} wanted</label>` : "";
  const cost = costOf(buy);
  const missing = full
    ? '<small class="up">All there</small>'
    : buy.length
      ? `<small>${plural(goal - ready, "more set")}: ${cost ? `${fmt(cost)} to buy` : "no prices today"}</small><button class="tl8" data-click="guildShop(${q(set.n)},this)">Copy the shopping list</button>`
      : "";
  const line = pieces.map((p) => `<span class="${p.short ? "no" : ""}" title="${esc(nameOf(p.k))}: ${fmtInt(p.have)} in the chests${p.short ? `, ${fmtInt(p.short)} missing` : ""}">${picture(p.k)}<i class="num">${fmtInt(p.have)}</i></span>`).join("");
  return `<article class="gs10"><header><b>${esc(set.n)}</b>${lead ? `<button class="tl8" data-click="guildSet9(${q(set.n)})">Change</button>` : ""}</header>
    <div class="ct"><b class="num ${full ? "up" : ""}">${fmtInt(ready)}</b><span>ready</span>${wanted}</div>${want ? `<div class="br9"><i class="${full ? "up" : ""}" style="width:${part.toFixed(1)}%"></i></div>` : ""}
    <div class="pc">${line}</div><footer>${missing}</footer></article>`;
}
function setsHTML(list) {
  const lead = canEdit();
  const all = list.flatMap((x) => (x.want ? x.buy : []));
  const cost = costOf(all);
  return `<section><div class="hd10"><h3>Ready to fight ${inf("A set counts when every piece of it lies free in a chest. What is kept for a regear does not count. Pieces that are in two sets count in both.")}</h3>${cost ? `<span>${fmt(cost)} until every set is full</span>` : ""}${lead ? `<button class="tl8" data-click="guildSet9('')">New set</button>` : ""}</div>
    ${list.length ? `<div class="gs9s">${list.map(setHTML).join("")}</div>` : `<p class="nn9">No sets yet.${lead ? " Make one for every role, then you see here how many lie ready." : ""}</p>`}</section>`;
}
function shoppingText(name) {
  const { set, buy, goal } = states().find((x) => x.set.n === name);
  return `${guild.info.name}, missing for ${goal} ${set.n} sets:\n${buy.map(([k, n]) => `- ${n}x ${nameOf(k)}${price(k) ? ` (${fmt(n * price(k))})` : ""}`).join("\n")}`;
}

// ---- regears

function regearsHTML() {
  const open = openRegears().sort((a, b) => (b.st === "wrong") - (a.st === "wrong") || a.at - b.at);
  const lines = open.slice(0, 6).map((r) => rgLine(r).replace("rgGo(", "guildRegear("));
  return `<section><div class="hd10"><h3>Regears waiting</h3>${canEdit() ? '<button class="tl8" data-click="guildNew()">New regear</button>' : ""}</div>${lines.length ? `<div class="lst">${lines.join("")}</div>` : '<p class="nn9">Nobody waits for gear.</p>'}${open.length > lines.length ? `<button class="tl8" data-click="guildAll()">All ${open.length}</button>` : ""}</section>`;
}

// ---- in and out

function movesHTML() {
  const all = guild.doc.mv ?? [];
  if (!all.length) return `<p class="nn9">${canEdit() ? "Paste the log of a chest (in game: open it, Log, Copy) and it is written down here who put in or took out what." : "Nothing written down yet. Your officers paste the logs of the chests."}</p>`;
  const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter((m) => (!view.who || m.w.toLowerCase() === view.who) && words.every((w) => `${m.w} ${nameOf(m.k)} ${m.b}`.toLowerCase().includes(w)));
  if (!list.length) return '<p class="nn9">Nothing like that.</p>';
  const looks = new Map(guild.info.members.map((m) => [m.name.toLowerCase(), m.look]));
  const some = view.all ? list : list.slice(0, LINES);
  const line = (m) => {
    const worth = Math.abs(m.n) * price(m.k);
    return `<div class="mv10"><span class="wh">${avatarHTML(looks.get(m.w.toLowerCase()), m.w)}<span><b>${esc(m.w)}</b><small>${ago(m.at)}</small></span></span><span class="it">${picture(m.k)}<span><b>${esc(nameOf(m.k))}</b><small>${esc(m.b)}</small></span></span><span class="nr"><b class="num ${m.n > 0 ? "up" : ""}">${m.n > 0 ? "+" : "−"}${fmtInt(Math.abs(m.n))}</b><small>${worth ? fmt(worth) : ""}</small></span></div>`;
  };
  return `${some.map(line).join("")}${list.length > some.length ? `<button class="btn wide" data-click="guildMoves()">Show all ${fmtInt(list.length)}</button>` : ""}`;
}
function flowHTML() {
  const who = view.who && guild.doc.mv.find((m) => m.w.toLowerCase() === view.who)?.w;
  const search = guild.doc.mv?.length ? `<input class="search" type="search" id="guildQ" placeholder="Player, item or chest" aria-label="Search what came and went" value="${esc(view.q)}" data-input="guildFind(this.value)">` : "";
  return `<section><div class="hd10"><h3>In and out ${inf("From the chest logs your officers paste. Everybody on this guild island sees it.")}</h3>${who ? `<button class="tl8" data-click="guildWho('')">Only ${esc(who)}, show all</button>` : ""}${search}</div><div id="guildM">${movesHTML()}</div></section>`;
}

// ---- members

const ROLE = { leader: "Leader", officer: "Officer", member: "Member" };
function membersHTML() {
  const { members } = guild.info;
  const shares = sharesOf(guild.doc.mv, price, SHARE_DAYS);
  const known = new Set(members.map((m) => m.name.toLowerCase()));
  // who is in a chest log but not on this island is in the list too
  const rows = [...members.map((m) => ({ ...m, of: shares.get(m.name.toLowerCase()) })), ...[...shares].filter(([id]) => !known.has(id)).map(([, of]) => ({ name: of.w, role: "", of }))];
  const most = Math.max(1, ...rows.map((r) => Math.max(r.of?.gave ?? 0, r.of?.took ?? 0)));
  const bar = (v, cls) => `<span class="sb9">${v ? `<i class="${cls}" style="width:${((v / most) * 100).toFixed(1)}%"></i>` : ""}<em class="num">${v ? fmt(v) : "–"}</em></span>`;
  const some = shares.size > 0;
  const line = (r) => `<${r.of ? `button data-click="guildWho(${q(r.name.toLowerCase())})" title="What ${esc(r.name)} put in and took out"` : "div"} class="mb10">${avatarHTML(r.look, r.name)}<span class="tx"><b>${esc(r.name)}</b><small>${ROLE[r.role] ?? "Not on this island"}</small></span>${some ? bar(r.of?.gave ?? 0, "up") + bar(r.of?.took ?? 0, "") : ""}</${r.of ? "button" : "div"}>`;
  const head = some ? `<div class="mb10 hd"><span></span><span></span><span>Put in, ${SHARE_DAYS} days</span><span>Took out</span></div>` : "";
  return `<section><div class="hd10"><h3>Members</h3><button class="tl8" data-click="closeGuildHall();openGuild()">Invites, roles and Discord</button></div>${head}${rows.sort((a, b) => (b.of?.gave ?? 0) - (a.of?.gave ?? 0)).map(line).join("")}</section>`;
}

// ---- the page

/** What a new guild does first; gone as soon as all is done. */
function startHTML(list) {
  if (!canEdit()) return "";
  const steps = [
    [guild.info.members.length > 1, "Invite your guild", "closeGuildHall();openGuild()"],
    [places().some((h) => h.chests.some((c) => c.items.length)), "Add a chest and paste its log", "closeGuildHall();openBank()"],
    [list.some((x) => x.want), "Say how many sets you want ready", ""]
  ];
  if (steps.every(([done]) => done)) return "";
  return `<ol class="sp10">${steps.map(([done, text, go], i) => `<li class="${done ? "on" : ""}"><i>${done ? '<span class="ms">check</span>' : i + 1}</i>${done || !go ? `<span>${text}</span>` : `<button data-click="${go}">${text}</button>`}</li>`).join("")}</ol>`;
}
function draw() {
  const el = $("#guild9");
  if (!el || !guild.info) return;
  const { scrollTop } = el;
  const list = states();
  const { name, city, members } = guild.info;
  const stored = places().reduce((n, h) => n + h.v, 0);
  const ready = list.reduce((n, x) => n + x.ready, 0);
  const want = list.reduce((n, x) => n + x.want, 0);
  const number = (v, key, as = "") => `<b data-n="${Math.round(v)}" data-key="${key}"${as ? ` data-as="${as}"` : ""}>${as ? fmt(v) : fmtInt(v)}</b>`;
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeGuildHall()" aria-label="Close"><span class="ms">close</span></button>
    <div class="bk9 gh9"><header><div><h2>${esc(name)}</h2><small>Guild island in ${city}, ${plural(members.length, "member")}</small></div></header>
    <div class="bt9"><div><span>Regears waiting</span>${number(openRegears().length, "rg")}</div><div class="big"><span>Stored by your guild</span>${number(stored, "all", "short")}<small>at today's prices</small></div><div><span>Full sets ready</span>${number(ready, "sets")}${want ? `<small>of ${fmtInt(want)} wanted</small>` : ""}</div></div>
    ${startHTML(list)}${setsHTML(list)}<div class="gh9-2">${flowHTML()}<div>${regearsHTML()}${membersHTML()}</div></div></div>`;
  el.scrollTop = scrollTop;
  runNumbers(el, numbers, el.classList.contains("enter") ? 1300 : 0);
}
/** Draws it again after a change; not while somebody types in it. */
export function renderGuildHall() {
  const el = $("#guild9");
  if (!el) return;
  if (!inGuild()) return closeGuildHall();
  const field = document.activeElement;
  if (el.contains(field) && field.id === "guildQ") $("#guildM").innerHTML = movesHTML();
  else if (!el.contains(field) || field.tagName !== "INPUT") draw();
}
export function openGuildHall() {
  if (!inGuild()) return;
  Object.assign(view, FRESH);
  if (!$("#guild9")) {
    numbers.clear();
    const el = openStage("guild9", "Guild hall", { full: true });
    if (!entered) {
      el.classList.add("enter");
      later(() => el.classList.remove("enter"), 3200);
    }
    entered = true;
    furnish(el, "guild");
  }
  draw();
  const { sets, mv = [] } = guild.doc;
  void fillChestPrices([...sets.flatMap((s) => s.items), ...new Set(mv.map((m) => m.k))]).then(() => ui.root && renderGuildHall());
}
export const closeGuildHall = () => closeStage("guild9");

/** Over to the chests on the island with something open there. */
function away(then) {
  closeGuildHall();
  openCv();
  then();
}
register({
  openGuildHall,
  closeGuildHall,
  guildFind(text) {
    Object.assign(view, { q: text, all: false });
    $("#guildM").innerHTML = movesHTML();
  },
  guildWho(id) {
    Object.assign(view, { who: id, q: "", all: false });
    draw();
    if (id) $("#guildM").scrollIntoView({ block: "nearest" });
  },
  guildMoves() {
    view.all = true;
    draw();
  },
  guildWant(name, value) {
    const want = Math.min(WANT_MAX, Math.max(0, Math.floor(+value) || 0));
    editGuild((doc) => {
      const set = doc.sets.find((s) => s.n === name);
      if (!set) return;
      if (want) set.want = want;
      else delete set.want;
    });
    draw();
  },
  guildShop: (name, btn) => void copyTxt(shoppingText(name), btn),
  guildRegear: (id) => away(() => rgGo(id)),
  guildNew: () => away(() => cvNew("")),
  guildAll: () => away(() => {
    Object.assign(cv, { tab: "regear", open: null, house: null });
    renderIns();
  }),
  guildSet9: (name) => away(() => {
    cvNew("");
    void editSet(name);
  })
});
