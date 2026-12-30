// The guild hall: one page over the guild's island. Regears from the request to the pick-up, what has to be crafted or
// bought for them, who put in and took out what, and the members.
import { SLOTS_FIRST, SLOT_NAMES, chestFor, given, inChest, isLive, isThere, keyName, killLink, missingOf, needsOf, placeOf } from "../../../../api/_lib/regears.js";
import { signedIn } from "../core/api.js";
import { ago, esc, fmt, fmtInt, icon, nm } from "../core/format.js";
import { canEdit, doRegear, editGuild, guild, lookGuild, me } from "../core/guild.js";
import { sharesOf } from "../core/guildStats.js";
import { loadNames, loadRecipes, materialsFor } from "../core/items.js";
import { idPrice, itemOf, itemPrice, matchNames } from "../core/market.js";
import { inGuild, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { avatarHTML } from "./avatar.js";
import { openCv, places } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { channelOf, isLinked } from "./guildChannel.js";
import { $, copyTxt, inf, later, runNumbers, toast } from "./kit.js";
import { cvNew, rgGo } from "./regears.js";
import { closeStage, furnish, openStage } from "./stage.js";

const SHARE_DAYS = 30;
const LINES = 12;
const NEEDS = 10;
const OVER = 5;
/** The others are asked for what changed this often while the page is looked at. */
const LOOK_MS = 45_000;
/**
 * q, who, all: in and out (text, one player only, every line); off: pieces an officer took out of a request { id: [numbers] };
 * give: the set given instead { id: name }; no: the request being declined; why: its reason; mats: the materials are open.
 */
const FRESH = { q: "", who: "", all: false, off: {}, give: {}, no: 0, why: "", mats: false, needs: false, over: false };
const view = structuredClone(FRESH);
const numbers = new Map();
let entered = false;
let recipes = null;
let busy = false;
let looking = 0;

const plural = (n, one) => `${fmtInt(n)} ${one}${n === 1 ? "" : "s"}`;
const price = (key) => itemPrice(key) || 0;
const nameOf = (key) => {
  const o = itemOf(key);
  return o.n + (o.e ? ` .${o.e}` : "");
};
const picture = (key) => `<img src="${icon(esc(itemOf(key).img), 96)}" alt="" loading="lazy">`;
const isMine = (r) => (r.u ? r.u === me().id : r.w.toLowerCase() === me().name.toLowerCase());
const lookOf = (name) => guild.info.members.find((m) => m.name.toLowerCase() === name.toLowerCase())?.look;

// ---- regears

const ORDER = { asked: 0, wrong: 1, ok: 2, open: 3, no: 4, taken: 5 };
const whenOf = (r) => ({ asked: `Asked ${ago(r.at)}`, ok: `Approved${r.ab ? ` by ${esc(r.ab)}` : ""}, ${ago(r.ot ?? r.at)}`, open: `In the chest, ${ago(r.rt ?? r.at)}`, wrong: `Taken by ${esc(r.by ?? "somebody else")}`, no: `Declined${r.ab ? ` by ${esc(r.ab)}` : ""}`, taken: `Picked up ${ago(r.tk ?? r.at)}` })[r.st];

function deathHTML(r) {
  const { d } = r;
  if (!d) return r.pl || r.no ? `<div class="de10"><b>${esc(r.pl ?? "")}</b><small>Told by hand${r.no ? `: ${esc(r.no)}` : ""}</small></div>` : `<div class="de10"><b>${esc(r.r)}</b></div>`;
  const other = d.n && d.n.toLowerCase() !== r.w.toLowerCase();
  const fight = `Killed by ${esc(d.by)}${d.bg ? ` (${esc(d.bg)})` : ""}${d.c > 1 ? `, ${fmtInt(d.c)} players` : ""}, ${ago(d.t)}`;
  // the example's deaths have no page on the killboard
  const see = d.e > 0 ? ` <a class="tl8" href="${killLink(ui.region, d.e)}" target="_blank" rel="noopener">See it on the killboard</a>` : "";
  return `<div class="de10"><b>${esc(r.pl || "Place not said")}${d.v ? ` <em class="num">${fmt(d.v)} lost</em>` : ""}</b><small>${fight}</small>${r.no ? `<small class="qt">“${esc(r.no)}”</small>` : ""}${other ? `<small class="wrn">This is a death of ${esc(d.n)}, not of ${esc(r.w)}</small>` : ""}${see}</div>`;
}
/** The pieces; `pick`: an officer taps out what is not replaced. */
function piecesHTML(r, pick) {
  const give = pick && view.give[r.id];
  if (give) return `<div class="pc10">${guild.doc.sets.find((s) => s.n === give)?.items.map((k) => `<span title="${esc(nameOf(k))}">${picture(k)}</span>`).join("") ?? ""}</div>`;
  const off = view.off[r.id];
  const one = (p, i) => {
    const out = off ? off.includes(i) : !!p.x;
    const state = out ? "not replaced" : r.st !== "ok" ? "" : p.h ? "in a chest" : p.y ? "there" : p.c ? `${p.c} crafts it` : "missing";
    const title = `title="${esc(nameOf(p.k))}${state ? `: ${esc(state)}` : ""}"`;
    if (pick) return `<button class="${out ? "x" : ""}" aria-pressed="${!out}" data-click="hallPick(${r.id},${i})" ${title}>${picture(p.k)}</button>`;
    return out ? "" : `<span class="${r.st === "ok" && !isThere(p) ? (p.c ? "mk" : "no") : ""}" ${title}>${picture(p.k)}</span>`;
  };
  return `<div class="pc10">${r.p.map(one).join("")}</div>`;
}
function askedHTML(r, lead) {
  if (!lead) return `<div class="ac10b"><span class="dim">An officer decides</span>${isMine(r) ? `<button class="tl8 rm" data-click="hallDo('withdraw',${r.id})">Take it back</button>` : ""}</div>`;
  if (view.no === r.id) return `<div class="ac10b"><input class="inp" id="hallWhy" maxlength="200" autocomplete="off" aria-label="Why not" placeholder="Why not? ${esc(r.w)} reads it" value="${esc(view.why)}" data-input="hallWhy(this.value)" data-enter="hallNo(${r.id},true)"><button class="btn" data-click="hallNo(${r.id},true)">Decline</button><button class="tl8" data-click="hallNo(0)">Back</button></div>`;
  const give = view.give[r.id] ?? "";
  const sets = `<select class="inp" aria-label="What ${esc(r.w)} gets" data-change="hallGive(${r.id},this.value)"><option value="">${r.p.length ? "What was lost" : "Pick a set"}</option>${guild.doc.sets.map((s) => `<option value="${esc(s.n)}" ${s.n === give ? "selected" : ""}>Set: ${esc(s.n)}</option>`).join("")}</select>`;
  return `<div class="ac10b">${sets}<button class="btn primary" data-click="hallYes(${r.id})" ${give || r.p.some((p, i) => !(view.off[r.id] ? view.off[r.id].includes(i) : p.x)) ? "" : "disabled"}>Approve</button><button class="btn" data-click="hallNo(${r.id})">Decline</button></div>`;
}
/** Where an approved one goes: the officer sees the chest and can take another. */
function chestPick(r) {
  const at = chestFor(structuredClone(guild.doc), r);
  const list = places().filter((h) => h.chests.length);
  if (!list.length) return "";
  return `<select class="inp" id="hallAt${r.id}" aria-label="Chest">${list.map((h) => `<optgroup label="${h.n}">${h.chests.map((c) => `<option value="${h.key}:${c.j}" ${h.key === at.h && c.j === at.j ? "selected" : ""}>${c.n}</option>`).join("")}</optgroup>`).join("")}</select>`;
}
function stepHTML(r, lead) {
  if (r.st === "asked") return askedHTML(r, lead);
  if (r.st === "ok") {
    const miss = missingOf(r);
    const says = !miss.length ? '<span class="up">Everything is there</span>' : `<span class="dim">${miss.some((p) => !p.c) ? `${miss.length} of ${given(r).length} missing` : "Being crafted"}</span>`;
    return `<div class="ac10b">${says}${lead ? `${chestPick(r)}<button class="btn ${miss.length ? "" : "primary"}" data-click="hallReady(${r.id})">It is in the chest</button><button class="tl8 rm" data-click="hallNo(${r.id},true)">Call it off</button>` : ""}</div>`;
  }
  if (inChest(r)) {
    const at = placeOf(guild.doc, r);
    const where = at ? `<button class="tl8" data-click="guildRegear(${r.id})">${esc(at.house)}, ${esc(at.chest)}</button>` : '<span class="wrn">The chest is gone</span>';
    const again = r.st === "wrong" && lead ? `<button class="btn" data-click="hallDo('ready',${r.id})">Put in again</button>` : "";
    return `<div class="ac10b">${where}${again}${lead && r.st === "open" && !isMine(r) ? `<button class="btn" data-click="hallDo('ping',${r.id})">Ping again</button>` : ""}${lead || isMine(r) ? `<button class="btn ${isMine(r) ? "primary" : ""}" data-click="hallDo('take',${r.id},true)">${isMine(r) ? "I have it" : "Picked up"}</button>` : ""}</div>`;
  }
  if (r.st === "no") return `<div class="ac10b"><span class="dim">${r.why ? `“${esc(r.why)}”` : "No reason given"}</span>${lead ? `<button class="tl8" data-click="hallYes(${r.id})">Approve after all</button>` : ""}</div>`;
  return `<div class="ac10b">${lead || isMine(r) ? `<button class="tl8" data-click="hallDo('take',${r.id},false)">Not picked up after all</button>` : ""}</div>`;
}
const STATE = { asked: "To decide", wrong: "Taken by somebody else", ok: "Being put together", open: "Ready" };
function regearHTML(r) {
  const lead = canEdit();
  return `<article class="rg11 ${r.st}"><div class="wh">${avatarHTML(lookOf(r.w), r.w)}<span><b>${esc(r.w)}</b><small class="${r.st === "wrong" ? "wrn" : ""}">${whenOf(r)}</small></span></div>${deathHTML(r)}${piecesHTML(r, lead && r.st === "asked")}${stepHTML(r, lead)}</article>`;
}
function slotsHTML() {
  const on = guild.doc.sl ?? SLOTS_FIRST;
  return `<details class="sl10"${view.slots ? " open" : ""} data-toggle="hallSlots(this.open)"><summary>What your guild replaces<span class="ms">expand_more</span></summary><div class="ch10">${Object.entries(SLOT_NAMES).map(([s, name]) => `<button class="${on.includes(s) ? "on" : ""}" aria-pressed="${on.includes(s)}" data-click="hallSlot('${s}')">${name}</button>`).join("")}</div><small>For new requests. You can still change it for each one.</small></details>`;
}
function regearsHTML() {
  const { rg } = guild.doc;
  const lead = canEdit();
  const list = rg.filter(isLive).sort((a, b) => ORDER[a.st] - ORDER[b.st] || a.at - b.at);
  const over = rg.filter((r) => !isLive(r)).sort((a, b) => (b.tk ?? b.ot ?? b.at) - (a.tk ?? a.ot ?? a.at));
  // the player's own answer is not hidden under the old ones
  const told = over.filter((r) => r.st === "no" && isMine(r) && Date.now() - (r.ot ?? r.at) < 3 * 86_400_000);
  const ready = list.filter((r) => r.st === "open").length;
  const groups = ["asked", "wrong", "ok", "open"].map((st) => [st, list.filter((r) => r.st === st)]).filter(([, some]) => some.length);
  const body = groups.map(([st, some]) => `<h4>${st === "asked" && !lead ? "Asked for" : STATE[st]} <i>${some.length}</i></h4>${some.map(regearHTML).join("")}`).join("");
  const channel = channelOf();
  const hint = channel && isLinked() === false ? '<p class="nn9 li10">You are not pinged yet when your regear is ready. <button class="tl8" data-click="closeGuildHall();openGuild()">Connect your Discord</button></p>' : "";
  const rest = over.filter((r) => !told.includes(r));
  return `<section><div class="hd10"><h3>Regears ${inf("Ask with a death from the killboard. An officer decides, what is missing goes on the list below, and you are told when it lies in the chest.")}</h3>${lead && ready > 1 && channel ? `<button class="tl8" data-click="hallDo('ping')">Ping everybody waiting</button>` : ""}${lead ? '<button class="btn" data-click="guildNew()">Make one yourself</button>' : ""}<button class="btn primary" data-click="askRegear()">Ask for a regear</button></div>${hint}
    ${told.length ? `<h4>Your answer</h4>${told.map(regearHTML).join("")}` : ""}${body || '<p class="nn9">Nobody waits for gear.</p>'}
    ${rest.length ? `<details class="sl10"${view.over ? " open" : ""} data-toggle="hallOver(this.open)"><summary>${fmtInt(rest.length)} done<span class="ms">expand_more</span></summary>${rest.slice(0, OVER * 4).map(regearHTML).join("")}${lead ? '<button class="tl8 rm" data-click="hallClear()">Clear this list</button>' : ""}</details>` : ""}${lead ? slotsHTML() : ""}</section>`;
}

// ---- what to craft or buy

function forWhom(x) {
  const some = x.who.slice(0, 3).map(esc);
  const more = x.who.length - some.length;
  return [...some, ...(more > 0 ? [`${more} more`] : []), ...(x.own ? [`${x.who.length ? `${x.own} ` : ""}for the guild`] : [])].join(", ");
}
function needHTML(x) {
  const { id, lead } = me();
  const mine = !!x.c && x.cu === id;
  const cost = x.n * price(x.k);
  const count = lead && x.own && !x.c && !x.who.length ? `<input class="qt10" type="number" min="0" max="999" value="${x.n}" aria-label="How many" data-change="hallOrder(${q(x.k)},this.value)">` : `<b class="num ct">${fmtInt(x.n)}×</b>`;
  const buttons = mine
    ? `<button class="btn primary" data-click="hallNeed('bring',${q(x.k)},${q(x.cu)})">It is in the guild</button><button class="tl8" data-click="hallNeed('craft',${q(x.k)},'',false)">Give it back</button>`
    : x.c
      ? `<span class="dim">${esc(x.c)} crafts it</span>${lead ? `<button class="tl8" data-click="hallNeed('bring',${q(x.k)},${q(x.cu)})">It is there</button><button class="tl8" data-click="hallNeed('craft',${q(x.k)},'',false)">Free it</button>` : ""}`
      : `<button class="btn" data-click="hallNeed('craft',${q(x.k)},'',true)">I craft it</button>${lead ? `<button class="tl8" data-click="hallNeed('bring',${q(x.k)},'')">Bought</button>` : ""}`;
  return `<div class="nd10 ${mine ? "my" : ""}">${count}${picture(x.k)}<span class="tx"><b>${esc(nameOf(x.k))}</b><small>${forWhom(x)}</small></span><span class="num pr">${cost ? fmt(cost) : ""}</span><span class="ac">${buttons}</span></div>`;
}
/** The materials for what one crafts oneself, or for everything while one crafts nothing: what the guild has of it, what to buy. */
function matsHTML(rows) {
  if (!view.mats) return "";
  if (!recipes) {
    loadRecipes().then((r) => ((recipes = r), renderGuildHall()), () => toast("The recipes did not load. Try again in a moment."));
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
  return `<section><div class="hd10"><h3>To craft or buy ${inf("What no chest holds: for approved regears, and what your officers add. As soon as it lies in a chest it goes from this list by itself.")}</h3>${cost ? `<span>${fmt(cost)} on the market</span>` : ""}${tools}</div>
    ${some.map(needHTML).join("") || '<p class="nn9">Nothing is missing.</p>'}${rows.length > some.length ? `<button class="btn wide" data-click="hallNeeds()">Show all ${rows.length}</button>` : ""}${add}${rows.length ? matsHTML(rows) : ""}</section>`;
}
const listText = () => `${guild.info.name} needs:\n${needsOf(guild.doc).map((x) => `- ${x.n}x ${nameOf(x.k)}${x.c ? ` (${x.c} crafts it)` : price(x.k) ? ` (${fmt(x.n * price(x.k))})` : ""}`).join("\n")}`;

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
  return `<section><div class="hd10"><h3>In and out ${inf("Comes from the chest logs your officers paste: open the chest in game, Log, Copy, and paste it at the same chest here. Nothing is read by itself. Everybody on this guild island sees it.")}</h3>${who ? `<button class="tl8" data-click="guildWho('')">Only ${esc(who)}, show all</button>` : ""}${search}</div><div id="guildM">${movesHTML()}</div></section>`;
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

/** Everything in the guild's chests, also what is kept for a regear: [[item, how many]]. */
const stored = () => Object.values(guild.doc.st).flatMap((s) => s.chests ?? []).flatMap((c) => Object.entries(c.items)).filter(([, n]) => n > 0);

/** What a new guild does first; gone as soon as all is done. */
function startHTML() {
  if (!canEdit()) return "";
  const steps = [
    [guild.info.members.length > 1, "Invite your guild", "closeGuildHall();openGuild()"],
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
  const { name, city, members, example } = guild.info;
  const { rg } = guild.doc;
  const worth = stored().reduce((n, [k, m]) => n + m * price(k), 0);
  const needs = needsOf(guild.doc);
  const number = (v, key, as = "") => `<b data-n="${Math.round(v)}" data-key="${key}"${as ? ` data-as="${as}"` : ""}>${as ? fmt(v) : fmtInt(v)}</b>`;
  const asked = rg.filter((r) => r.st === "asked").length;
  const first = canEdit() ? `<span>To decide</span>${number(asked, "ask")}<small>${plural(rg.filter(inChest).length, "regear")} ready</small>` : `<span>Regears ready</span>${number(rg.filter(inChest).length, "rg")}<small>${asked ? `${asked} asked for` : ""}</small>`;
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeGuildHall()" aria-label="Close"><span class="ms">close</span></button>
    <div class="bk9 gh9"><header><div><h2>${esc(name)}</h2><small>Guild island in ${city}, ${plural(members.length, "member")}</small></div>${example ? sidesHTML() : ""}</header>
    <div class="bt9"><div>${first}</div><div class="big"><span>Stored by your guild</span>${number(worth, "all", "short")}<small>at today's prices</small></div><div><span>To craft or buy</span>${number(needs.reduce((n, x) => n + x.n, 0), "need")}<small>${plural(needs.length, "kind")} of item</small></div></div>
    ${startHTML()}${regearsHTML()}${needsHTML()}<div class="gh9-2">${flowHTML()}${membersHTML()}</div></div></div>`;
  el.scrollTop = scrollTop;
  runNumbers(el, numbers, el.classList.contains("enter") ? 1300 : 0);
}
/** Draws it again after a change; not while somebody types or picks in it. */
export function renderGuildHall() {
  const el = $("#guild9");
  if (!el) return;
  if (!inGuild()) return closeGuildHall();
  const field = document.activeElement;
  if (el.contains(field) && field.id === "guildQ") $("#guildM").innerHTML = movesHTML();
  else if (!el.contains(field) || !["INPUT", "SELECT"].includes(field.tagName)) draw();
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
  if (!guild.info.example && signedIn()) {
    void lookGuild().catch(() => {});
    lookOn();
  }
  loadPrices();
}
/** Prices of everything named on the page that lies in no chest. */
function loadPrices() {
  const { mv = [], rg } = guild.doc;
  const keys = new Set([...mv.map((m) => m.k), ...needsOf(guild.doc).map((x) => x.k), ...rg.filter(isLive).flatMap((r) => r.p.map((p) => p.k))]);
  void fillChestPrices([...keys]).then(() => ui.root && renderGuildHall());
}
export const closeGuildHall = () => closeStage("guild9");

/** Over to the chests on the island with something open there. */
function away(then) {
  closeGuildHall();
  openCv();
  then();
}

// ---- what a click does

/** Who heard of it, in words. */
function reached(what, did, r) {
  const who = r ? esc(r.w) : "";
  if (did.example) return { ready: `<b>In your own guild ${who} gets a ping now.</b> Here on the example nobody does.`, ping: "<b>In your own guild a ping goes out now.</b>", list: "<b>In your own guild this goes into your Discord channel.</b>" }[what];
  if (what === "list") return "<b>Posted in your Discord channel.</b>";
  if (what === "ping" && !r) return did.ping ? "<b>Everybody waiting got a ping.</b>" : "<b>Posted in your Discord channel.</b> Nobody of them has connected their Discord yet, so nobody was pinged.";
  if (what !== "ready" && what !== "ping") return "";
  if (did.ping) return `<b>${who} got a ping in your Discord channel.</b>`;
  if (did.own) return `<b>${who} got a message in their own Discord channel.</b>`;
  if (did.push) return `<b>${who} got a message on their device.</b>`;
  if (r && isMine(r)) return "";
  return `<b>${did.post ? `Posted, but ${who} was not pinged` : `Tell ${who} yourself`}.</b> ${who} has not connected Discord. <button class="tl8" data-click="copyRegear(${r.id},this)">Copy a message for them</button>`;
}
async function act(what, data, btn) {
  if (busy) return false;
  busy = true;
  if (btn) btn.disabled = true;
  try {
    const did = await doRegear(what, data);
    if (!ui.root) return true;
    const { id } = typeof data === "function" ? {} : data;
    const said = reached(what, did, guild.doc?.rg.find((r) => r.id === (id ?? did.id)));
    if (said) toast(said, 9000);
    draw();
    return true;
  } catch (error) {
    if (ui.root) toast(esc(error.message), 6000);
    if (!guild.info?.example) await lookGuild().catch(() => {}); // it was decided on an old state
    return false;
  } finally {
    busy = false;
    if (btn) btn.disabled = false;
  }
}
/** Tells a player that their regear lies in the chest, from the form for one by hand (regears.js). */
export const sayReady = (data) => act("ready", data);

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
  guildRegear: (id) => away(() => rgGo(id)),
  guildNew: () => away(() => cvNew("")),
  hallDo: (what, id, on) => void act(what, { ...(id && { id }), ...(on !== undefined && { on }) }),
  hallNeed: (what, k, cu, on) => void act(what, { k, cu, ...(on !== undefined && { on }) }),
  hallPick(id, i) {
    const r = guild.doc.rg.find((x) => x.id === id);
    if (!r) return;
    const off = (view.off[id] ??= r.p.flatMap((p, n) => (p.x ? [n] : [])));
    view.off[id] = off.includes(i) ? off.filter((n) => n !== i) : [...off, i];
    draw();
  },
  hallGive(id, set) {
    view.give[id] = set;
    document.activeElement?.blur();
    draw();
    if (set) void fillChestPrices(guild.doc.sets.find((s) => s.n === set)?.items ?? []);
  },
  async hallYes(id) {
    const set = view.give[id];
    if (!(await act("yes", { id, ...(set ? { set } : view.off[id] && { off: view.off[id] }) }))) return;
    delete view.off[id];
    delete view.give[id];
  },
  hallWhy(text) {
    view.why = text;
  },
  async hallNo(id, sure) {
    const r = guild.doc.rg.find((x) => x.id === id);
    if (sure && r?.st === "ok" && !confirm(`Call off ${r.w}'s regear?`)) return;
    if (sure) {
      const why = view.no === id ? view.why.trim() : "";
      document.activeElement?.blur();
      Object.assign(view, { no: 0, why: "" });
      return void act("no", { id, why });
    }
    Object.assign(view, { no: id, why: "" });
    document.activeElement?.blur();
    draw();
    $("#hallWhy")?.focus();
  },
  hallReady(id) {
    const [h, j] = $(`#hallAt${id}`)?.value.split(":") ?? [];
    const r = guild.doc.rg.find((x) => x.id === id);
    const miss = r ? missingOf(r).length : 0;
    if (miss && !confirm(`${miss === 1 ? "One piece is" : `${miss} pieces are`} not in any chest log yet. Does everything lie in the chest?`)) return;
    void act("ready", { id, ...(h && { h, j: +j }) });
  },
  hallSlot(slot) {
    editGuild((doc) => {
      const on = doc.sl ?? SLOTS_FIRST;
      doc.sl = on.includes(slot) ? on.filter((s) => s !== slot) : [...on, slot];
    });
    view.slots = true;
    draw();
  },
  hallSlots: (open) => void (view.slots = open),
  hallOver: (open) => void (view.over = open),
  hallClear() {
    editGuild((doc) => {
      doc.rg = doc.rg.filter(isLive);
    });
    draw();
  },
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
  hallOrder(k, n) {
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

