// The guild hall: one page over the guild's island. Its regears (regearBoard.js), what has to be crafted or bought for them,
// and the members with what the guild pages know about them (core/guildAlbion.js).
import { inChest, keyName, needsOf } from "../../../../api/_lib/regears.js";
import { signedIn } from "../core/api.js";
import { esc, fmt, fmtInt, icon, nm } from "../core/format.js";
import { canEdit, editGuild, guild, lookGuild, me } from "../core/guild.js";
import { albion, connected, loadAlbion, roster, searchGuilds, suggestGuilds } from "../core/guildAlbion.js";
import { loadNames, loadRecipes, materialsFor } from "../core/items.js";
import { idPrice, itemOf, matchNames } from "../core/market.js";
import { inGuild, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { avatarHTML } from "./avatar.js";
import { openCv, places } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { boardBack, boardHTML, boardKey, boardKeys, dayText, resetBoard, showPlayer, waiting } from "./regearBoard.js";
import { channelOf } from "./guildChannel.js";
import { act, hall, nameOf, pic, plural, price, qualityOf } from "./hallKit.js";
import { $, copyTxt, inf, later, toast } from "./kit.js";
import { cvNew, rgGo } from "./regears.js";
import { closeStage, furnish, openStage } from "./stage.js";

const NEEDS = 20;
const MEMBERS = 50;
/** The others are asked for what changed this often while the page is looked at. */
const LOOK_MS = 45_000;
/**
 * tab: what is shown; mats: the materials are open; needs: the whole list; mq, by, only, all: the members' search, order,
 * which ones and every one of them; pick: the guild is being picked; hits, gq: guilds to pick from and the search for one.
 */
const FRESH = { tab: "regears", mats: false, needs: false, mq: "", by: "status", only: "", all: false, pick: false, hits: null, gq: "" };
const view = structuredClone(FRESH);
let entered = false;
let recipes = null;
let looking = 0;

// ---- what to craft or buy

function forWhom(x) {
  const some = x.who.slice(0, 3).map(esc);
  const more = x.who.length - some.length;
  return [...some, ...(more > 0 ? [`${more} more`] : []), ...(x.own ? [`${x.who.length ? `${x.own} ` : ""}for the guild`] : [])].join(", ");
}
/** Which qualities were lost, when one was better than normal. */
function lostAs(x) {
  const better = Object.entries(x.q).filter(([q]) => +q > 1).sort((a, b) => b[0] - a[0]);
  return better.length ? `<small>Lost as ${better.map(([q, n]) => `${n > 1 ? `${n}x ` : ""}${qualityOf(q)}`).join(", ")}</small>` : "";
}
function needHTML(x) {
  const { id, lead } = me();
  const mine = !!x.c && x.cu === id;
  const cost = x.n * price(x.k);
  const count = lead && x.own && !x.c && !x.who.length ? `<input class="qt10" type="number" min="0" max="999" value="${x.n}" aria-label="How many" data-change="guildOrder(${q(x.k)},this.value)">` : `<b class="num ct">${fmtInt(x.n)}×</b>`;
  const buttons = mine
    ? `<button class="btn primary" data-click="hallNeed('bring',${q(x.k)},${q(x.cu)})">It is in the guild</button><button class="tl8" data-click="hallNeed('craft',${q(x.k)},'',false)">Give it back</button>`
    : x.c
      ? `<span class="dim">${esc(x.c)} crafts it</span>${lead ? `<button class="tl8" data-click="hallNeed('bring',${q(x.k)},${q(x.cu)})">It is there</button><button class="tl8" data-click="hallNeed('craft',${q(x.k)},'',false)">Free it</button>` : ""}`
      : `<button class="btn" data-click="hallNeed('craft',${q(x.k)},'',true)">I craft it</button>${lead ? `<button class="tl8" data-click="hallNeed('bring',${q(x.k)},'')">Bought</button>` : ""}`;
  return `<div class="nd10 ${mine ? "my" : ""}">${count}${pic(x.k)}<span class="tx"><b>${esc(nameOf(x.k))}</b><small>${forWhom(x)}</small>${lostAs(x)}</span><span class="num pr">${cost ? fmt(cost) : ""}</span><span class="ac">${buttons}</span></div>`;
}
/** The materials for what one crafts oneself, or for everything while one crafts nothing: what the guild has of it, what to buy. */
function matsHTML(rows) {
  if (!view.mats) return "";
  if (!recipes) {
    loadRecipes().then((r) => ((recipes = r), hall.draw()), () => toast("The recipes did not load. Try again in a moment."));
    return '<p class="nn9" role="status">Loading the recipes</p>';
  }
  const mine = rows.filter((x) => x.c && x.cu === me().id);
  const want = {};
  for (const x of mine.length ? mine : rows) want[itemOf(x.k).id] = (want[itemOf(x.k).id] ?? 0) + x.n;
  const list = Object.entries(materialsFor(recipes, want));
  if (!list.length) return '<p class="nn9">Nothing on the list is made at a crafting station.</p>';
  const stock = {};
  for (const h of places()) for (const c of h.chests) for (const x of c.items) stock[x.id] = (stock[x.id] ?? 0) + Math.max(0, x.n);
  const line = ([id, n]) => {
    const have = Math.min(n, stock[id] ?? 0);
    return `<div class="nd10 mt"><b class="num ct">${fmtInt(n)}×</b><img src="${icon(id, 96)}" alt="" loading="lazy"><span class="tx"><b>${nm(id)}</b><small>${have ? `${fmtInt(have)} in your chests` : ""}</small></span><span class="num pr">${have >= n ? '<i class="up">All there</i>' : `${fmtInt(n - have)} to buy${idPrice(id) ? `, ${fmt((n - have) * idPrice(id))}` : ""}`}</span></div>`;
  };
  const cost = list.reduce((sum, [id, n]) => sum + Math.max(0, n - (stock[id] ?? 0)) * (idPrice(id) || 0), 0);
  return `<h4>${mine.length ? "Materials for what you craft" : "Materials for all of it"} <i>${cost ? `${fmt(cost)} to buy` : ""}</i> ${inf("The full amount. What the station gives back comes on top.")}</h4>${list.sort((a, b) => b[1] - a[1]).map(line).join("")}`;
}
function needsHTML() {
  const { id, lead } = me();
  const mine = (x) => !!x.c && x.cu === id;
  const rows = needsOf(guild.doc).sort((a, b) => mine(b) - mine(a));
  const cost = rows.reduce((n, x) => n + x.n * price(x.k), 0);
  const some = view.needs ? rows : rows.slice(0, NEEDS);
  const add = lead ? `<div class="ad10"><input class="inp" id="hallQ" type="search" autocomplete="off" aria-label="Add something the guild needs" placeholder="Add something the guild needs, like Elder's Bag .1" data-input="hallFind(this.value)"><div class="lst" id="hallHits"></div></div>` : "";
  const tools = rows.length ? `<button class="tl8" data-click="hallMats()">${view.mats ? "Hide materials" : "Show materials"}</button><button class="tl8" data-click="hallCopy(this)">Copy the list</button>${lead && channelOf() ? `<button class="tl8" data-click="hallDo('list')">Post it in Discord</button>` : ""}` : "";
  return `<section><div class="hd10"><h3>${cost ? `${fmt(cost)} on the market` : rows.length ? "To craft or buy" : "Nothing is missing"} ${inf("What no chest holds: for approved regears, and what your officers add. As soon as it lies in a chest it goes from this list by itself.")}</h3>${tools}</div>
    ${some.map(needHTML).join("")}${rows.length > some.length ? `<button class="btn wide" data-click="hallNeeds()">Show all ${rows.length}</button>` : ""}${add}${rows.length ? matsHTML(rows) : ""}</section>`;
}
const listText = () => `${guild.info.name} needs:\n${needsOf(guild.doc).map((x) => `- ${x.n}x ${nameOf(x.k)}${x.c ? ` (${x.c} crafts it)` : price(x.k) ? ` (${fmt(x.n * price(x.k))})` : ""}`).join("\n")}`;

// ---- members

const ROLE = { leader: "Leader", officer: "Officer", member: "Member" };
const STATUS = { active: "Active", quiet: "Quiet", inactive: "Away", unknown: "Not known" };
const RANK = { active: 0, quiet: 1, unknown: 2, inactive: 3 };
const ONLY = {
  "": ["All", () => true],
  here: ["On the island", (x) => x.here],
  not: ["Not here yet", (x) => !x.here],
  away: ["Away", (x) => x.of?.status === "inactive"]
};
const ORDER = {
  name: (a, b) => a.name.localeCompare(b.name),
  status: (a, b) => (RANK[a.of?.status] ?? 4) - (RANK[b.of?.status] ?? 4) || (b.of?.gains?.[7]?.total ?? 0) - (a.of?.gains?.[7]?.total ?? 0) || (b.fights?.[0] ?? 0) - (a.fights?.[0] ?? 0),
  fame: (a, b) => (b.of?.gains?.[7]?.total ?? -1) - (a.of?.gains?.[7]?.total ?? -1),
  fights: (a, b) => (b.fights?.[0] ?? -1) - (a.fights?.[0] ?? -1),
  got: (a, b) => b.got.v - a.got.v || b.got.n - a.got.n
};
function memberHTML(x) {
  const { of, here, fights, got } = x;
  const fame = of?.gains?.[7]?.total;
  return `<div class="me11"><span class="wh11">${avatarHTML(here?.look, x.name)}<span><b>${esc(x.name)}</b><small>${here ? ROLE[here.role] : "Not on the island yet"}</small></span></span>
    <span class="s11 ${of?.status ?? ""}">${of ? `<b>${STATUS[of.status]}</b><small>${of.lastActive ? dayText(of.lastActive) : ""}</small>` : "<small>Not in the guild on the killboard</small>"}</span>
    <span class="num">${fame == null ? "–" : fmt(fame)}</span>
    <span class="at11">${fights ? `<b class="num">${fights[0]} of ${fights[1]}</b><i style="--w:${fights[1] ? Math.round((fights[0] / fights[1]) * 100) : 0}%"></i>` : "–"}</span>
    <span class="num">${got.n ? `<button class="tl8" data-click="hallPlayer(${q(x.name)})">${got.n}, ${fmt(got.v)}</button>` : "–"}</span></div>`;
}
function peopleHTML(all) {
  const words = view.mq.trim().toLowerCase();
  const list = all.filter((x) => ONLY[view.only][1](x) && x.name.toLowerCase().includes(words)).sort((a, b) => ORDER[view.by](a, b) || a.name.localeCompare(b.name));
  if (!list.length) return '<p class="nn9">Nobody like that.</p>';
  const some = view.all ? list : list.slice(0, MEMBERS);
  const sort = (by, text) => `<button class="${view.by === by ? "on" : ""}" aria-pressed="${view.by === by}" data-click="hallSort('${by}')">${text}</button>`;
  return `<div class="me11 hd"><span>${sort("name", "Player")}</span><span>${sort("status", "Last seen")}</span><span>${sort("fame", "Fame, 7 days")}</span><span>${sort("fights", "Last guild fights")}</span><span>${sort("got", "Regears, 30 days")}</span></div>${some.map(memberHTML).join("")}${list.length > some.length ? `<button class="btn wide" data-click="hallAll()">Show all ${fmtInt(list.length)}</button>` : ""}`;
}
/** Which guild on the killboard this is: an officer says it once. */
function connectHTML() {
  if (!canEdit()) return '<p class="nn9">Your officers can connect your guild from the guild page. Then you see here who was active and in which fights.</p>';
  if (!view.hits) {
    view.hits = [];
    void Promise.all([suggestGuilds()]).then(([hits]) => {
      if (!ui.root || view.gq) return;
      view.hits = hits;
      hall.draw();
    });
  }
  return `<div class="co11"><h3>Which guild is this?</h3><p>Connect it once, and everybody of your guild is listed here with their activity, their fights and their regears. You can give regears for a whole fight then, too.</p>
    <input class="inp" id="hallG" type="search" autocomplete="off" placeholder="Name of your guild" aria-label="Name of your guild" value="${esc(view.gq)}" data-input="hallGuilds(this.value)"><div class="lst" id="hallGs">${hitsHTML()}</div>${connected() ? '<button class="tl8" data-click="hallChange(false)">Keep the one there is</button>' : ""}</div>`;
}
const hitsHTML = () => (view.hits ?? []).map((g) => `<button class="ln" data-click="hallConnect(${q(g.id)})"><span class="tx"><b>${esc(g.name)}</b>${g.killFame ? `<small>${fmt(g.killFame)} kill fame</small>` : ""}</span><span class="tl8">This is it</span></button>`).join("");
function membersHTML() {
  const invite = '<button class="btn" data-click="closeGuildHall();openGuild()">Invites, roles and Discord</button>';
  const g = connected();
  const all = roster();
  const { state, page, error } = albion;
  const note = !g || view.pick ? connectHTML() : state === "error" ? `<p class="nn9 wrn">${esc(error)} <button class="tl8" data-click="hallAgain()">Try again</button></p>` : state === "load" && !page ? '<p class="nn9" role="status">Getting your guild from the guild page</p>' : page && !page.tracking.tracked ? '<p class="nn9">The fame of the last days needs your guild marked on the guild page.</p>' : "";
  const chips = Object.entries(ONLY).map(([k, [text, is]]) => [k, text, all.filter(is).length]).filter(([k, , n]) => !k || n);
  const about = g && !view.pick ? `<h3>${esc(g.n)} ${inf("From Albion's killboard, like on the guild page: who is in the guild, when they last played and which fights they were in. Regears count from this island.")}</h3>${guild.info.example ? "" : `<a class="tl8" href="/guild/${ui.region}/${esc(g.s)}?id=${encodeURIComponent(g.id)}" target="_blank" rel="noopener">Open the guild page</a>${canEdit() ? '<button class="tl8" data-click="hallChange(true)">Another guild</button>' : ""}`}` : "<h3>Members</h3>";
  return `<section><div class="hd10">${about}${invite}</div>${note}<div class="sb11"><div class="ch10">${chips.length > 1 ? chips.map(([k, text, n]) => `<button class="${view.only === k ? "on" : ""}" aria-pressed="${view.only === k}" data-click="hallOnly('${k}')">${text} <i>${fmtInt(n)}</i></button>`).join("") : ""}</div>${view.only === "not" ? '<button class="tl8" data-click="hallNames(this)">Copy their names</button>' : ""}<input class="search" type="search" id="hallMq" placeholder="Player" aria-label="Search the members" value="${esc(view.mq)}" data-input="hallMembers(this.value)"></div><div id="hallMs">${peopleHTML(all)}</div></section>`;
}

// ---- the page

/** Everything in the guild's chests, also what is kept for a regear: [[item, how many]]. */
const stored = () => Object.values(guild.doc.st).flatMap((s) => s.chests ?? []).flatMap((c) => Object.entries(c.items)).filter(([, n]) => n > 0);

/** What a new guild does first; gone as soon as all is done. */
function startHTML() {
  if (!canEdit()) return "";
  const steps = [
    [guild.info.members.length > 1, "Invite your guild", "closeGuildHall();openGuild()"],
    [!!connected(), "Connect it with the guild page", "guildTab('members')"],
    [stored().length > 0, "Add a chest and paste its log", "closeGuildHall();openBank()"]
  ];
  if (steps.every(([done]) => done)) return "";
  return `<ol class="sp10">${steps.map(([done, text, go], i) => `<li class="${done ? "on" : ""}"><i>${done ? '<span class="ms">check</span>' : i + 1}</i>${done ? `<span>${text}</span>` : `<button data-click="${go}">${text}</button>`}</li>`).join("")}</ol>`;
}
/** The example shows what a member sees, too. */
const sidesHTML = () => `<div class="seg" role="group" aria-label="See the example as">${[["officer", "As an officer"], ["member", "As a member"]].map(([role, text]) => `<button class="${guild.info.role === role ? "on" : ""}" data-click="hallAs('${role}')">${text}</button>`).join("")}</div>`;
function draw() {
  const el = $("#guild9");
  if (!el || !guild.info) return;
  const { scrollTop } = el;
  const side = $("#rgD")?.scrollTop ?? 0;
  const field = el.contains(document.activeElement) ? document.activeElement : null;
  const { name, city, members, example } = guild.info;
  const worth = stored().reduce((n, [k, m]) => n + m * price(k), 0);
  const needs = needsOf(guild.doc);
  const ready = guild.doc.rg.filter(inChest).length;
  const people = roster().length;
  const tab = (key, title, n, sub) => `<button class="${view.tab === key ? "on" : ""}" role="tab" aria-selected="${view.tab === key}" data-click="guildTab('${key}')"><span>${title}</span><b class="num">${fmtInt(n)}</b><small>${sub}</small></button>`;
  const asked = waiting();
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeGuildHall()" aria-label="Close"><span class="ms">close</span></button>
    <div class="bk9 gh9"><header><div><h2>${esc(name)}</h2><small>Guild island in ${city}${worth ? `, ${fmt(worth)} in the chests` : ""}</small></div>${example ? sidesHTML() : ""}</header>
    <div class="nv11" role="tablist">${tab("regears", "Regears", asked, `${canEdit() ? "to decide" : "asked for"}, ${fmtInt(ready)} ready`)}${tab("needs", "To craft or buy", needs.reduce((n, x) => n + x.n, 0), plural(needs.length, "kind of item", "kinds of item"))}${tab("members", "Members", people, `${fmtInt(members.length)} on the island`)}</div>
    ${startHTML()}${{ regears: boardHTML, needs: needsHTML, members: membersHTML }[view.tab]()}</div>`;
  el.scrollTop = scrollTop;
  if ($("#rgD")) $("#rgD").scrollTop = side;
  keepFocus(el, field);
}
/** The keyboard stays where it was, in a search as on a button. */
function keepFocus(el, field) {
  if (!field || field.isConnected) return;
  const code = field.getAttribute("data-click");
  const now = field.id ? el.querySelector(`#${field.id}`) : code && [...el.querySelectorAll("[data-click]")].find((x) => x.getAttribute("data-click") === code);
  if (!now) return el.focus({ preventScroll: true });
  now.focus({ preventScroll: true });
  if (now.type === "search" || now.type === "text") now.setSelectionRange(field.selectionStart, field.selectionEnd);
}
hall.draw = draw;
/** Draws it again after a change; not while somebody picks from a list or types a number in it. */
export function renderGuildHall() {
  const el = $("#guild9");
  if (!el) return;
  if (!inGuild()) return closeGuildHall();
  const field = document.activeElement;
  if (!el.contains(field) || !["INPUT", "SELECT"].includes(field.tagName) || ["rgQ", "hallMq"].includes(field.id)) draw();
}
/** Asks for the others' changes while the page is looked at. */
function lookOn() {
  const mine = ++looking;
  later(async () => {
    if (mine !== looking || !$("#guild9")) return;
    if (!document.hidden) await lookGuild().catch(() => {});
    if (mine === looking) lookOn();
  }, LOOK_MS);
}
export function openGuildHall() {
  if (!inGuild()) return;
  Object.assign(view, structuredClone(FRESH));
  resetBoard();
  if (!$("#guild9")) {
    const el = openStage("guild9", "Guild hall", { full: true });
    if (!entered) {
      el.classList.add("enter");
      later(() => el.classList.remove("enter"), 3200);
    }
    entered = true;
    furnish(el, "guild");
  }
  draw();
  if (!guild.info.example && signedIn()) {
    void lookGuild().catch(() => {});
    lookOn();
  }
  void loadNames().then(() => ui.root && renderGuildHall(), () => {}); // the names say which picture an item has
  void loadAlbion(() => ui.root && renderGuildHall());
  loadPrices();
}
/** Prices of everything named on the page that lies in no chest. */
function loadPrices() {
  void fillChestPrices([...new Set([...needsOf(guild.doc).map((x) => x.k), ...boardKeys()])]).then(() => ui.root && renderGuildHall());
}
export const closeGuildHall = () => closeStage("guild9");
/** Escape in the hall: one step back, else out of it. */
export const leaveGuildHall = () => (view.tab === "regears" && boardBack()) || closeGuildHall();
/** A key pressed while the hall is open and nobody types; true when it did something. */
export const hallKey = (e) => !!$("#guild9") && view.tab === "regears" && boardKey(e);

/** Over to the chests on the island with something open there. */
function away(then) {
  closeGuildHall();
  openCv();
  then();
}
async function lookForGuilds(text) {
  view.gq = text;
  const hits = await searchGuilds(text).catch((error) => (toast(esc(error.message)), []));
  if (!ui.root || view.gq !== text || !$("#hallGs")) return;
  view.hits = hits;
  $("#hallGs").innerHTML = hitsHTML() || (text.trim().length > 1 ? '<p class="nn9">No guild with this name on this server.</p>' : "");
}

let typing = 0;

register({
  openGuildHall,
  closeGuildHall,
  guildTab(tab) {
    view.tab = tab;
    draw();
  },
  hallPlayer(name) {
    showPlayer(name);
    view.tab = "regears";
    draw();
  },
  hallSort(by) {
    view.by = by;
    draw();
  },
  hallOnly(only) {
    view.only = only;
    draw();
  },
  hallMembers(text) {
    view.mq = text;
    $("#hallMs").innerHTML = peopleHTML(roster());
  },
  hallAll() {
    view.all = true;
    draw();
  },
  hallAgain() {
    void loadAlbion(() => ui.root && renderGuildHall(), true);
    draw();
  },
  hallNames: (btn) => void copyTxt(roster().filter(ONLY.not[1]).map((x) => x.name).join(", "), btn),
  hallGuilds(text) {
    clearTimeout(typing);
    typing = later(() => void lookForGuilds(text), 350);
  },
  hallChange(on) {
    Object.assign(view, { pick: on, hits: null, gq: "" });
    draw();
  },
  hallConnect(id) {
    const found = view.hits?.find((g) => g.id === id);
    if (!found) return;
    editGuild((doc) => {
      doc.g = { id: found.id, n: found.name, s: found.slug };
    });
    Object.assign(view, { pick: false, hits: null, gq: "" });
    void loadAlbion(() => ui.root && renderGuildHall());
    draw();
  },
  guildRegear: (id) => away(() => rgGo(id)),
  guildNew: () => away(() => cvNew("")),
  hallDo: (what, id, on) => void act(what, { ...(id && { id }), ...(on !== undefined && { on }) }),
  hallNeed: (what, k, cu, on) => void act(what, { k, cu, ...(on !== undefined && { on }) }),
  hallMats() {
    view.mats = !view.mats;
    draw();
  },
  hallNeeds() {
    view.needs = true;
    draw();
  },
  hallCopy: (btn) => void copyTxt(listText(), btn),
  async hallFind(text) {
    await loadNames().catch(() => {});
    const el = $("#hallHits");
    if (!el || $("#hallQ").value !== text) return;
    const e = /\s?[.@]([1-4])\s*$/.exec(text);
    const hits = matchNames(e ? text.slice(0, e.index) : text, 5).map((n) => `${n}|${e ? e[1] : 0}`);
    el.innerHTML = hits.map((k) => `<button class="ln" data-click="hallAdd(${q(k)})"><img src="${icon(itemOf(k).img, 64)}" alt=""><span class="tx"><b>${esc(keyName(k))}</b></span><span class="ms">add</span></button>`).join("");
  },
  async hallAdd(k) {
    $("#hallQ").value = "";
    document.activeElement?.blur();
    const old = (guild.doc.od ?? []).find((o) => o.k === k && !o.c);
    if (await act("order", { k, n: (old?.n ?? 0) + 1 })) loadPrices();
  },
  guildOrder(k, n) {
    document.activeElement?.blur();
    void act("order", { k, n: Math.floor(+n) || 0 });
  },
  hallAs(role) {
    guild.info.role = role;
    const mine = guild.info.members.find((m) => m.id === guild.info.me);
    if (mine) mine.role = role;
    draw();
  }
});

