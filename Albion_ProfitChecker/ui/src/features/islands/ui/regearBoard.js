// The regears in the guild hall, made for a guild with many of them: a dense list by what comes next, and next to it the one
// that is open, with both sides' gear, item power, what speaks against it and who the player is. Many are decided at once.
import { SLOTS_FIRST, SLOT_NAMES, chestFor, doubtsOf, given, inChest, isLive, isThere, killLink, missingOf, placeOf, valueOf } from "../../../../api/_lib/regears.js";
import { api } from "../core/api.js";
import { ago, esc, fmt, fmtInt } from "../core/format.js";
import { canEdit, editGuild, guild } from "../core/guild.js";
import { albion, fightOfDeath, playerOf } from "../core/guildAlbion.js";
import { exampleKill } from "../core/guildExample.js";
import { ui } from "../core/state.js";
import { register } from "./actions.js";
import { avatarHTML } from "./avatar.js";
import { places } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { channelOf, isLinked } from "./guildChannel.js";
import { act, hall, isMine, lookOf, nameOf, pic, plural, price, qualityOf, since, tierOf } from "./hallKit.js";
import { $, inf } from "./kit.js";

const ROWS = 50;
/** So many deaths of one fight in a list get a heading of their own. */
const TOGETHER = 3;
const WIDE = "(min-width: 1101px)";
/**
 * st: the step shown ("mine", "asked", "ok", "open", "over"), "" until it is picked; q: the search; by: the order; only: "" all,
 * "fine" without doubts, "look" with; sel: chosen ones; id: the open one; rows: how many are shown; rules: the guild's rules are
 * open; off: pieces an officer took out { id: [numbers] }; give: the set given instead { id: name }; no: "why not" is asked; why: the reason.
 */
const FRESH = { st: "", q: "", by: "when", only: "", id: 0, rows: ROWS, rules: false, off: {}, give: {}, no: false, why: "" };
const view = { ...structuredClone(FRESH), sel: new Set() };
/** What the killboard says about a death: number -> its two sides, "load" or { error }. */
const kills = new Map();
export function resetBoard() {
  Object.assign(view, structuredClone(FRESH));
  view.sel.clear();
}
const wide = () => matchMedia(WIDE).matches;

// ---- which ones

const STEPS = { mine: "Yours", asked: "To decide", ok: "Being put together", open: "Ready", over: "Done" };
const stepOf = (r) => (r.st === "wrong" ? "open" : isLive(r) ? r.st : "over");
const inStep = (r, st) => (st === "mine" ? isMine(r) : stepOf(r) === st);
const lastOf = (r) => r.tk ?? r.rt ?? r.ot ?? r.at;
const lostOf = (r) => valueOf(r) || (r.d?.v ?? 0);
const doubts = (r) => doubtsOf(guild.doc, r, Date.now());
const steps = () => Object.keys(STEPS).map((st) => [st, guild.doc.rg.filter((r) => inStep(r, st)).length]).filter(([st, n]) => st !== "mine" || n);
/** The first step where something is to do: an officer decides, a member looks after their own. */
function step() {
  const all = steps();
  if (!view.st || !all.some(([st]) => st === view.st)) view.st = (!canEdit() && all.find(([st]) => st === "mine") ? "mine" : all.find(([st, n]) => st !== "mine" && n)?.[0]) ?? "asked";
  return view.st;
}
function listed() {
  const st = step();
  const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (r) => `${r.w} ${r.pl ?? ""} ${r.d?.by ?? ""} ${r.d?.bg ?? ""} ${r.r} ${r.p.map((p) => nameOf(p.k)).join(" ")}`.toLowerCase();
  const rows = guild.doc.rg.filter((r) => inStep(r, st) && words.every((w) => hay(r).includes(w)) && (st !== "asked" || !view.only || !doubts(r).length === (view.only === "fine")));
  const over = st === "over" || st === "mine";
  const order = { when: (a, b) => (over ? lastOf(b) - lastOf(a) : (a.ot ?? a.at) - (b.ot ?? b.at)), ip: (a, b) => (b.d?.ip ?? 0) - (a.d?.ip ?? 0), silver: (a, b) => lostOf(b) - lostOf(a), name: (a, b) => a.w.localeCompare(b.w) }[view.by];
  const by = rows.sort((a, b) => (b.st === "wrong") - (a.st === "wrong") || order(a, b) || a.id - b.id);
  if (view.by !== "when" || over) return [{ list: by }];
  // the deaths of one fight stand together, the biggest fight first
  const fights = new Map();
  for (const r of by) if (r.d?.b) fights.set(r.d.b, [...(fights.get(r.d.b) ?? []), r]);
  const big = [...fights.values()].filter((list) => list.length >= TOGETHER).sort((a, b) => b.length - a.length);
  const taken = new Set(big.flat());
  const rest = by.filter((r) => !taken.has(r));
  return [...big.map((list) => ({ list, fight: list[0] })), ...(rest.length ? [{ list: rest, title: big.length ? "Others" : "" }] : [])];
}
const flat = (groups) => groups.flatMap((g) => g.list);
const openOne = () => guild.doc.rg.find((r) => r.id === view.id) ?? null;

// ---- the list

const canPick = () => canEdit() && ["asked", "ok", "open"].includes(view.st);
function saysHTML(r) {
  if (r.st === "asked") {
    const list = doubts(r);
    if (!canEdit()) return `<small>Asked ${since(r.at)} ago</small>`;
    return list.length ? `<small class="wrn">${esc(list[0])}${list.length > 1 ? ` +${list.length - 1}` : ""}</small>` : '<small class="up">Nothing to check</small>';
  }
  if (r.st === "ok") {
    const miss = missingOf(r).length;
    return miss ? `<small class="wrn">${miss} of ${given(r).length} missing</small>` : '<small class="up">Everything is there</small>';
  }
  if (r.st === "wrong") return `<small class="wrn">Taken by ${esc(r.by ?? "somebody else")}</small>`;
  if (r.st === "open") return `<small>${esc(placeOf(guild.doc, r)?.chest ?? "The chest is gone")}, ${since(r.rt ?? r.at)}</small>`;
  return `<small>${r.st === "no" ? "Declined" : "Picked up"} ${since(lastOf(r))} ago</small>`;
}
function rowHTML(r, inFight) {
  const { d } = r;
  const on = r.id === view.id;
  const pick = canPick();
  const chosen = view.sel.has(r.id);
  const gear = (view.st === "asked" ? r.p.filter((p, i) => !isOff(r, p, i)) : given(r)).slice(0, 7);
  return `<div class="rw11 ${on ? "on" : ""} ${chosen ? "sel" : ""} ${pick ? "" : "np"}" data-click="rgOpen(${r.id})">
    ${pick ? `<button class="cb11" role="checkbox" aria-checked="${chosen}" aria-label="Choose ${esc(r.w)}" data-click="rgPick(${r.id})"><span class="ms">check</span></button>` : ""}
    <span class="wh11">${avatarHTML(lookOf(r.w), r.w)}<span><button class="nm11" aria-expanded="${on}" data-click="rgOpen(${r.id})">${esc(r.w)}</button><small>${inFight ? `by ${esc(d.by)}` : `${esc(r.pl || r.r)}${d ? `, ${since(d.t)} ago` : ""}`}</small></span></span>
    <span class="ip11">${d?.ip ? `<b class="num">${fmtInt(d.ip)}</b><small>${d.kip ? `vs ${fmtInt(d.kip)}` : "IP"}</small>` : "<small>By hand</small>"}</span>
    <span class="pc11">${gear.map((p) => `<span class="${r.st === "ok" && !isThere(p) ? (p.c ? "mk" : "no") : ""}" title="${esc(`${nameOf(p.k)}${p.q > 1 ? `, ${qualityOf(p.q)}` : ""}`)}">${pic(p.k, p.q, 80)}</span>`).join("")}</span>
    <span class="vl11"><b class="num">${lostOf(r) ? fmt(lostOf(r)) : "–"}</b>${saysHTML(r)}</span></div>`;
}
function headHTML(g, pick) {
  if (!g.fight && !g.title) return "";
  if (!g.fight) return `<div class="gr11"><b>${g.title}</b><span>${fmtInt(g.list.length)}</span></div>`;
  const { d, pl } = g.fight;
  const f = fightOfDeath(d);
  const all = g.list.every((r) => view.sel.has(r.id));
  return `<div class="gr11"><b>${esc(f?.enemy ? `Fight against ${f.enemy}` : (pl ?? "One fight"))}</b><span>${since(d.t)} ago, ${f ? `${fmtInt(f.ours.length)} of you, ` : ""}${plural(g.list.length, "regear")}, ${fmt(g.list.reduce((n, r) => n + lostOf(r), 0))}</span>${pick ? `<button class="tl8" data-click="rgPickFight(${+d.b},${!all})">${all ? "Choose none" : `Choose all ${g.list.length}`}</button>` : ""}</div>`;
}
const EMPTY = { mine: "You have no regears.", asked: "Nothing to decide.", ok: "Nothing is being put together.", open: "Nothing lies ready.", over: "Nothing done in the last 30 days." };
function listHTML(groups) {
  const pick = canPick();
  const all = flat(groups);
  if (!all.length) return `<p class="nn9">${view.q || view.only ? "Nothing like that." : EMPTY[view.st]}</p>`;
  const chosen = pick && all.every((r) => view.sel.has(r.id));
  const sort = (by, text) => `<button class="${view.by === by ? "on" : ""}" aria-pressed="${view.by === by}" data-click="rgSort('${by}')">${text}</button>`;
  let left = view.rows;
  const body = groups.map((g) => {
    const some = g.list.slice(0, Math.max(0, left));
    left -= some.length;
    return some.length ? headHTML(g, pick) + some.map((r) => rowHTML(r, !!g.fight)).join("") : "";
  });
  return `<div class="rw11 hd ${pick ? "" : "np"}">${pick ? `<button class="cb11" role="checkbox" aria-checked="${chosen}" aria-label="Choose all" data-click="rgPickAll(${!chosen})"><span class="ms">check</span></button>` : ""}<span class="wh11">${sort("name", "Player")}${sort("when", view.st === "over" || view.st === "mine" ? "Newest" : "Oldest")}</span><span class="ip11">${sort("ip", "IP")}</span><span class="pc11">Gear</span><span class="vl11">${sort("silver", "Silver")}</span></div>
    ${body.join("")}${all.length > view.rows ? `<button class="btn wide" data-click="rgMore()">Show ${fmtInt(Math.min(ROWS, all.length - view.rows))} more of ${fmtInt(all.length)}</button>` : ""}`;
}

// ---- the open one

const isOff = (r, p, i) => (view.off[r.id] ? view.off[r.id].includes(i) : !!p.x);
/** What the player would get as it is picked now. */
function gets(r) {
  const set = r.st === "asked" && view.give[r.id] && guild.doc.sets.find((s) => s.n === view.give[r.id]);
  return set ? set.items.map((k) => ({ k })) : r.p.filter((p, i) => (r.st === "asked" ? !isOff(r, p, i) : !p.x));
}
/** The killboard's answer about a death; asked once. */
function killOf(d) {
  if (!d) return null;
  if (d.e < 0) return exampleKill(d);
  if (!kills.has(d.e)) {
    kills.set(d.e, "load");
    api.kill(ui.region, d.e).then(
      (kill) => kills.set(d.e, kill),
      (error) => kills.set(d.e, { error: error.message })
    ).then(() => ui.root && view.id && openOne()?.d?.e === d.e && hall.draw());
  }
  return kills.get(d.e);
}
/** The places of Albion's own kill screen. */
const DOLL = ["Bag", "Head", "Cape", "MainHand", "Armor", "OffHand", "Potion", "Shoes", "Food", "Mount"];
function dollHTML(pieces, label) {
  const at = new Map(pieces.filter((p) => p.s).map((p) => [p.s, p]));
  return `<div class="do11" role="img" aria-label="${esc(label)}">${DOLL.map((s) => {
    const p = at.get(s);
    return `<span style="grid-area:${s}"${p ? ` title="${esc(`${nameOf(p.k)}${p.q ? `, ${qualityOf(p.q)}` : ""}${p.v ? `, ${fmt(p.v)}` : ""}`)}"` : ""}>${p ? `${pic(p.k, p.q, 128)}<i>${tierOf(p.k)}</i>` : ""}</span>`;
  }).join("")}</div>`;
}
function fightHTML(r) {
  const { d } = r;
  if (!d) return `<div class="nk11"><b>Told by hand</b><span>There is no death from the killboard${r.no ? "" : ", and no note"}.</span></div>`;
  const kill = killOf(d);
  const known = kill && kill !== "load" && !kill.error ? kill : null;
  const lost = known?.v.p ?? (r.p.some((p) => p.s) ? r.p : []);
  const foe = known ? dollHTML(known.k.p, `What ${d.by} wore`) : `<div class="do11 no">${kill === "load" ? "<em>Asking the killboard</em>" : `<em>${esc(kill?.error ?? "")}</em>${d.kw ? `<span>${pic(d.kw, d.kq, 128)}</span>` : ""}<button class="tl8" data-click="rgKill(${+d.e})">Try again</button>`}</div>`;
  const side = (name, sub, ip, doll, cls) => `<div class="si11 ${cls}"><b>${esc(name)}</b><small>${esc(sub || "No guild")}</small><strong class="num">${ip ? fmtInt(ip) : "–"}<i>IP</i></strong>${doll}</div>`;
  const gap = d.kip && d.ip ? d.ip - d.kip : 0;
  const by = known?.by ?? [];
  const damage = by.reduce((n, x) => n + x.d, 0);
  const helpers = by.length > 1 && damage ? `<div class="hp11">${by.slice(0, 3).map((x) => `<span><b>${esc(x.n)}</b><i style="--w:${((x.d / damage) * 100).toFixed(0)}%"></i><small class="num">${Math.round((x.d / damage) * 100)} %${x.ip ? `, ${fmtInt(x.ip)} IP` : ""}</small></span>`).join("")}</div>` : "";
  const bag = known?.bag.length ? `<div class="bg11"><span>In the bag</span>${known.bag.slice(0, 6).map((x) => `<span class="it" title="${esc(`${fmtInt(x.n)}x ${nameOf(x.k)}${x.v ? `, ${fmt(x.v)}` : ""}`)}">${pic(x.k, x.q, 64)}</span>`).join("")}${known.bag.length > 6 ? `<small>+${known.bag.length - 6}</small>` : ""}<small class="num">${fmt(known.bag.reduce((n, x) => n + x.v, 0))}, not replaced</small></div>` : "";
  return `<div class="vs11">${side(d.n || r.w, albion.page?.guild.name ?? guild.info.name, d.ip, dollHTML(lost, `What ${d.n || r.w} wore`), "")}${side(d.by, d.bg, d.kip, foe, "foe")}</div>
    <div class="ln11"><span>${d.c > 1 ? plural(d.c, "player") : "Alone"} against them${gap ? `, ${fmtInt(Math.abs(gap))} IP ${gap < 0 ? "below" : "above"} the killer` : ""}</span>${d.e > 0 ? `<a class="tl8" href="${killLink(ui.region, d.e)}" target="_blank" rel="noopener">Killboard</a>` : ""}</div>${helpers}${bag}`;
}
function gearHTML(r) {
  const lead = canEdit();
  const pick = lead && r.st === "asked";
  const set = pick && view.give[r.id];
  const list = set ? gets(r) : r.p;
  const line = (p, i) => {
    const out = set ? false : pick ? isOff(r, p, i) : !!p.x;
    if (out && !pick) return "";
    const at = p.h ? placeOf(guild.doc, p) : null;
    const where = r.st !== "ok" ? "" : at ? `${at.house}, ${at.chest}` : p.y ? `Brought by ${p.y}` : p.c ? `${p.c} crafts it` : "Missing";
    const v = p.v ?? price(p.k);
    const inner = `${pick && !set ? `<i class="sw11"></i>` : ""}${pic(p.k, p.q, 80)}<span class="tx"><b>${esc(nameOf(p.k))}</b><small class="${where === "Missing" ? "wrn" : ""}">${where ? esc(where) : [tierOf(p.k) && `T${tierOf(p.k)}`, qualityOf(p.q)].filter(Boolean).join(", ")}</small></span><b class="num">${v ? fmt(v) : ""}</b>`;
    return pick && !set ? `<button class="pl11 ${out ? "x" : ""}" role="switch" aria-checked="${!out}" data-click="rgPiece(${r.id},${i})">${inner}</button>` : `<div class="pl11">${inner}</div>`;
  };
  const sets = pick && guild.doc.sets.length ? `<select class="inp" aria-label="What ${esc(r.w)} gets" data-change="rgGive(${r.id},this.value)"><option value="">${r.p.length ? "What was lost" : "Pick a set"}</option>${guild.doc.sets.map((s) => `<option value="${esc(s.n)}" ${s.n === set ? "selected" : ""}>Set: ${esc(s.n)}</option>`).join("")}</select>` : "";
  const sum = gets(r).reduce((n, p) => n + (p.v ?? price(p.k)), 0);
  return `<div class="sc11"><h4>${pick ? `${esc(r.w)} gets` : r.st === "no" ? "Asked for" : "The regear"}</h4><span class="num">${sum ? fmt(sum) : ""}</span>${sets}</div>${list.map(line).join("") || '<p class="nn9">No gear picked yet.</p>'}`;
}
function playerHTML(r) {
  const { of, fights, got } = playerOf(r);
  const facts = [
    ["Regears, 30 days", got.n ? `${got.n}, ${fmt(got.v)}` : "None"],
    ...(fights ? [["Last guild fights", `${fights[0]} of ${fights[1]}`]] : []),
    ...(of ? [["Last seen", of.lastActive ? dayText(of.lastActive) : "Not known"], ["In the guild since", of.joinedOn ? dayText(of.joinedOn) : "Not known"]] : [])
  ];
  const stranger = albion.state === "ok" && !of ? `<p class="wrn">${esc(r.w)} is not in ${esc(albion.page.guild.name)} on Albion's killboard.</p>` : "";
  return `<dl class="fa11">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl>${stranger}`;
}
/** "today", "yesterday", "5 days ago" for a day of Albion's. */
export function dayText(day) {
  const n = Math.max(0, Math.round((Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000));
  return n === 0 ? "Today" : n === 1 ? "Yesterday" : `${fmtInt(n)} days ago`;
}
/** Where an approved one goes: the officer sees the chest and can take another. */
function chestPick(r) {
  const at = chestFor(structuredClone(guild.doc), r);
  const list = places().filter((h) => h.chests.length);
  if (!list.length) return "";
  return `<select class="inp" id="hallAt${r.id}" aria-label="Chest">${list.map((h) => `<optgroup label="${h.n}">${h.chests.map((c) => `<option value="${h.key}:${c.j}" ${h.key === at.h && c.j === at.j ? "selected" : ""}>${h.n}, ${c.n}</option>`).join("")}</optgroup>`).join("")}</select>`;
}
const key = (k) => (wide() ? `<kbd>${k}</kbd>` : "");
function actsHTML(r) {
  const lead = canEdit();
  const mine = isMine(r);
  if (view.no && lead) return `<input class="inp" id="hallWhy" maxlength="200" autocomplete="off" aria-label="Why not" placeholder="Why not? ${esc(r.w)} reads it" value="${esc(view.why)}" data-input="rgWhy(this.value)" data-enter="rgNo(true)"><button class="btn" data-click="rgNo(true)">${r.st === "ok" ? "Call it off" : "Decline"}</button><button class="tl8" data-click="rgAskNo(false)">Back</button>`;
  if (r.st === "asked") {
    if (lead) return `<button class="btn primary" data-click="rgYes(${r.id})" ${gets(r).length ? "" : "disabled"}>Approve${key("A")}</button><button class="btn" data-click="rgAskNo(true)">Decline${key("D")}</button>${mine ? `<button class="tl8 rm" data-click="hallDo('withdraw',${r.id})">Take it back</button>` : ""}`;
    return `<span class="dim">An officer decides</span>${mine ? `<button class="tl8 rm" data-click="hallDo('withdraw',${r.id})">Take it back</button>` : ""}`;
  }
  if (r.st === "ok") return lead ? `${chestPick(r)}<button class="btn ${missingOf(r).length ? "" : "primary"}" data-click="rgReady(${r.id})">It is in the chest</button><button class="tl8 rm" data-click="rgAskNo(true)">Call it off</button>` : `<span class="dim">Your officers put it together</span>`;
  if (inChest(r)) {
    const at = placeOf(guild.doc, r);
    const again = r.st === "wrong" && lead ? `<button class="btn primary" data-click="rgReady(${r.id})">It is in the chest again</button>` : "";
    return `${lead || mine ? `<button class="btn ${mine ? "primary" : ""}" data-click="hallDo('take',${r.id},true)">${mine ? "I have it" : "Picked up"}</button>` : ""}${again}${lead && r.st === "open" && !mine ? `<button class="btn" data-click="hallDo('ping',${r.id})">Ping again</button>` : ""}${at ? `<button class="tl8" data-click="guildRegear(${r.id})">Show me the way</button>` : ""}`;
  }
  if (r.st === "no") return lead ? `<button class="btn" data-click="rgYes(${r.id})">Approve after all</button>` : "";
  return lead || mine ? `<button class="tl8" data-click="hallDo('take',${r.id},false)">Not picked up after all</button>` : "";
}
const whenOf = (r) => ({ asked: `Asked ${ago(r.at)}`, ok: `Approved${r.ab ? ` by ${esc(r.ab)}` : ""}, ${ago(r.ot ?? r.at)}`, open: `In the chest since ${ago(r.rt ?? r.at)}`, wrong: `Taken by ${esc(r.by ?? "somebody else")}`, no: `Declined${r.ab ? ` by ${esc(r.ab)}` : ""}, ${ago(r.ot ?? r.at)}`, taken: `Picked up ${ago(r.tk ?? r.at)}` })[r.st];
function openHTML(r) {
  const at = inChest(r) && placeOf(guild.doc, r);
  const list = r.st === "asked" && canEdit() ? doubts(r) : [];
  return `<div class="dt11" id="rgD"><header>${avatarHTML(lookOf(r.w), r.w)}<span><b>${esc(r.w)}</b><small class="${r.st === "wrong" ? "wrn" : ""}">${whenOf(r)}</small></span><button class="ib bk11" data-click="rgOpen(0)" aria-label="Close"><span class="ms">close</span></button></header>
    <div class="wo11"><b>${esc(r.pl || r.r)}</b>${r.d ? `<small>${ago(r.d.t)}</small>` : ""}</div>
    ${r.no ? `<p class="qt11">“${esc(r.no)}”</p>` : ""}${r.st === "no" && r.why ? `<p class="qt11">Why not: “${esc(r.why)}”</p>` : ""}${at ? `<p class="qt11">Lies in <b>${esc(at.house)}</b>, chest <b>${esc(at.chest)}</b></p>` : ""}
    ${list.length ? `<ul class="ck11">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${fightHTML(r)}${gearHTML(r)}${playerHTML(r)}<footer>${actsHTML(r)}</footer></div>`;
}

// ---- the guild's rules

function rulesHTML() {
  const on = guild.doc.sl ?? SLOTS_FIRST;
  const { ip = "", wk = "" } = guild.doc.ru ?? {};
  return `<div class="ru11"><div><b>Your guild replaces</b><div class="ch10">${Object.entries(SLOT_NAMES).map(([s, name]) => `<button class="${on.includes(s) ? "on" : ""}" aria-pressed="${on.includes(s)}" data-click="hallSlot('${s}')">${name}</button>`).join("")}</div></div>
    <label><b>Lowest item power</b><input class="inp" type="number" min="0" max="3000" step="50" placeholder="Any" value="${ip}" data-change="rgRule('ip',this.value)"></label>
    <label><b>Regears a player gets in 7 days</b><input class="inp" type="number" min="0" max="99" placeholder="Any" value="${wk}" data-change="rgRule('wk',this.value)"></label>
    <small>Nobody is declined by these: a request outside of them is marked, so you see at once which ones to look at.</small></div>`;
}

// ---- all of it

function barHTML(rows) {
  const some = rows.filter((r) => view.sel.has(r.id));
  if (!some.length) return "";
  const silver = some.reduce((n, r) => n + lostOf(r), 0);
  const go = {
    asked: () => `<button class="btn primary" data-click="rgMany('yes')">Approve ${some.length}</button><button class="btn" data-click="rgMany('no')">Decline</button>`,
    ok: () => `<button class="btn primary" data-click="rgMany('ready')">${some.length === 1 ? "It is" : "All are"} in the chest</button>`,
    open: () => `<button class="btn primary" data-click="rgMany('take')">Picked up</button>`
  }[view.st]();
  return `<div class="br11" role="toolbar" aria-label="For the chosen ones"><b>${fmtInt(some.length)} chosen</b><span class="num">${fmt(silver)}</span>${go}<button class="ib" data-click="rgPickAll(false)" aria-label="Choose none"><span class="ms">close</span></button></div>`;
}
/** How many wait for an officer, for the tab over it. */
export const waiting = () => guild.doc.rg.filter((r) => r.st === "asked").length;
export function boardHTML() {
  const lead = canEdit();
  const st = step();
  const groups = listed();
  const rows = flat(groups);
  for (const id of view.sel) if (!rows.some((r) => r.id === id)) view.sel.delete(id);
  // on a wide page there is always one open next to the list
  if (wide() && rows.length && !rows.some((r) => r.id === view.id)) Object.assign(view, { id: rows[0].id, no: false, why: "" });
  const one = openOne();
  const asked = st === "asked" && lead ? guild.doc.rg.filter((r) => r.st === "asked") : [];
  const fine = asked.filter((r) => !doubts(r).length).length;
  const chip = (only, text, n) => `<button class="${view.only === only ? "on" : ""}" aria-pressed="${view.only === only}" data-click="rgOnly('${only}')">${text} <i>${fmtInt(n)}</i></button>`;
  const ready = guild.doc.rg.filter((r) => r.st === "open").length;
  const chips = asked.length && fine && fine < asked.length ? `<div class="ch10">${chip("", "All", asked.length)}${chip("fine", "Nothing to check", fine)}${chip("look", "To check", asked.length - fine)}</div>` : "";
  const ping = lead && st === "open" && ready > 1 && channelOf() ? `<button class="tl8" data-click="hallDo('ping')">Ping everybody waiting</button>` : "";
  const hint = channelOf() && isLinked() === false ? '<p class="nn9 li10">You are not pinged yet when your regear is ready. <button class="tl8" data-click="closeGuildHall();openGuild()">Connect your Discord</button></p>' : "";
  return `<div class="tb11"><div class="seg" role="group" aria-label="Which regears">${steps().map(([k, n]) => `<button class="${k === st ? "on" : ""}" aria-pressed="${k === st}" data-click="rgStep('${k}')">${k === "asked" && !lead ? "Asked for" : STEPS[k]} <i>${fmtInt(n)}</i></button>`).join("")}</div>
      <input class="search" type="search" id="rgQ" placeholder="Player, place, item, killer" aria-label="Search the regears" value="${esc(view.q)}" data-input="rgFind(this.value)">
      ${lead ? `<button class="tl8" aria-expanded="${view.rules}" data-click="rgRules()">Rules</button><button class="tl8" data-click="guildNew()">By hand</button><button class="btn" data-click="openFights()">Whole fight</button>` : ""}<button class="btn primary" data-click="askRegear()">Ask for a regear</button>${inf(lead ? "Members ask with a death from the killboard, or you give regears for a whole fight. What no chest holds goes on the list to craft or buy, and the player is told when it lies in the chest." : "Ask with a death from the killboard. An officer decides, and you are told when it lies in the chest.")}</div>
    ${lead && view.rules ? rulesHTML() : ""}${hint}${chips || ping ? `<div class="sb11">${chips}${ping}</div>` : ""}
    <div class="bo11 ${one ? "op" : ""}"><div class="li11" id="rgL">${listHTML(groups)}</div>${one ? openHTML(one) : ""}</div>${canPick() ? barHTML(rows) : ""}`;
}
/** Prices of what the lists name; the killboard gave most of them. */
export const boardKeys = () => guild.doc.rg.filter(isLive).flatMap((r) => r.p.filter((p) => !p.v).map((p) => p.k));

/** The next one in the list, so that an officer goes through them without looking for it. */
function after(id) {
  const rows = flat(listed());
  const i = rows.findIndex((r) => r.id === id);
  return (rows[i + 1] ?? rows[i - 1])?.id ?? 0;
}
async function decide(what, r, data) {
  const next = wide() ? after(r.id) : 0;
  const was = view.id;
  Object.assign(view, { no: false, why: "" });
  if (!(await act(what, { id: r.id, ...data }))) return;
  delete view.off[r.id];
  delete view.give[r.id];
  if (view.id === was) view.id = next;
  hall.draw();
}
function show(id) {
  Object.assign(view, { id, no: false, why: "" });
  hall.draw();
  const el = $("#rgD");
  if (el) el.scrollTop = 0;
  $(`.rw11.on`)?.scrollIntoView({ block: "nearest" });
}
/** Keys for going through many: up and down, X to choose, A to approve, D to decline. */
export function boardKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || view.no) return false;
  const k = e.key.toLowerCase();
  const rows = flat(listed());
  const move = { arrowdown: 1, j: 1, arrowup: -1, k: -1 }[k];
  const r = openOne();
  if (move) {
    const i = rows.findIndex((x) => x.id === view.id);
    const to = rows[Math.min(rows.length - 1, Math.max(0, i + move))];
    if (!to || !wide()) return false;
    if (to.id !== view.id) show(to.id);
    return true;
  }
  if (!r || !canEdit()) return false;
  if (k === "x" && canPick()) pickOne(r.id);
  else if (k === "a" && r.st === "asked") void yes(r.id);
  else if (k === "d" && r.st === "asked") askNo(true);
  else return false;
  return true;
}
/** Escape: back to the list on a phone, or out of "why not"; false when there is nothing to go back from. */
export function boardBack() {
  if (view.no) askNo(false);
  else if (view.sel.size) {
    view.sel.clear();
    hall.draw();
  } else if (!wide() && view.id) show(0);
  else return false;
  return true;
}
function pickOne(id) {
  if (!view.sel.delete(id)) view.sel.add(id);
  hall.draw();
}
const yes = (id) => {
  const r = guild.doc.rg.find((x) => x.id === id);
  if (!r || !gets(r).length) return;
  const set = view.give[id];
  return decide("yes", r, set ? { set } : view.off[id] ? { off: view.off[id] } : {});
};
function askNo(on) {
  document.activeElement?.blur();
  Object.assign(view, { no: on, why: "" });
  hall.draw();
  if (on) $("#hallWhy")?.focus();
}
/** Shows the ones being put together, after a whole fight was approved. */
export const showApproved = () => Object.assign(view, structuredClone(FRESH), { st: "ok" });
/** Shows a player's regears, from the members. */
export function showPlayer(name) {
  const all = guild.doc.rg.filter((r) => r.w.toLowerCase() === name.toLowerCase());
  Object.assign(view, structuredClone(FRESH), { q: name, st: stepOf(all.find(isLive) ?? all.at(-1) ?? { st: "taken" }) });
}

register({
  rgOpen: show,
  rgPick: pickOne,
  rgPickAll(on) {
    const rows = flat(listed());
    view.sel = new Set(on ? rows.map((r) => r.id) : []);
    hall.draw();
  },
  rgPickFight(b, on) {
    for (const r of flat(listed())) if (r.d?.b === b) view.sel[on ? "add" : "delete"](r.id);
    hall.draw();
  },
  rgSort(by) {
    view.by = by;
    hall.draw();
  },
  rgStep(st) {
    Object.assign(view, { st, only: "", id: 0, rows: ROWS, no: false });
    view.sel.clear();
    hall.draw();
  },
  rgOnly(only) {
    view.only = only;
    hall.draw();
  },
  rgFind(text) {
    Object.assign(view, { q: text, rows: ROWS });
    $("#rgL").innerHTML = listHTML(listed());
  },
  rgMore() {
    view.rows += ROWS;
    hall.draw();
  },
  rgRules() {
    view.rules = !view.rules;
    hall.draw();
  },
  rgRule(name, value) {
    const n = Math.max(0, Math.round(+value) || 0);
    editGuild((doc) => {
      doc.ru = { ...doc.ru, [name]: n };
      if (!n) delete doc.ru[name];
    });
    document.activeElement?.blur();
    hall.draw();
  },
  hallSlot(slot) {
    editGuild((doc) => {
      const on = doc.sl ?? SLOTS_FIRST;
      doc.sl = on.includes(slot) ? on.filter((s) => s !== slot) : [...on, slot];
    });
    hall.draw();
  },
  rgKill(e) {
    kills.delete(e);
    hall.draw();
  },
  rgPiece(id, i) {
    const r = guild.doc.rg.find((x) => x.id === id);
    if (!r) return;
    const off = (view.off[id] ??= r.p.flatMap((p, n) => (p.x ? [n] : [])));
    view.off[id] = off.includes(i) ? off.filter((n) => n !== i) : [...off, i];
    hall.draw();
  },
  rgGive(id, set) {
    view.give[id] = set;
    document.activeElement?.blur();
    hall.draw();
    if (set) void fillChestPrices(guild.doc.sets.find((s) => s.n === set)?.items ?? []).then(() => ui.root && hall.draw());
  },
  rgYes: (id) => void yes(id),
  rgAskNo: askNo,
  rgWhy(text) {
    view.why = text;
  },
  rgNo() {
    const r = openOne();
    const why = view.why.trim();
    document.activeElement?.blur();
    if (r) void decide("no", r, { why });
  },
  rgReady(id) {
    const [h, j] = $(`#hallAt${id}`)?.value.split(":") ?? [];
    const r = guild.doc.rg.find((x) => x.id === id);
    const miss = r ? missingOf(r).length : 0;
    if (miss && !confirm(`${miss === 1 ? "One piece is" : `${miss} pieces are`} not in any chest log yet. Does everything lie in the chest?`)) return;
    if (r) void decide("ready", r, h ? { h, j: +j } : {});
  },
  async rgMany(what) {
    const ids = [...view.sel];
    const open = what === "ready" ? guild.doc.rg.filter((r) => view.sel.has(r.id) && missingOf(r).length).length : 0;
    if (open && !confirm(`${open} of them still miss pieces in the chest logs. Does everything lie in the chests?`)) return;
    if (what === "no" && !confirm(`Decline ${plural(ids.length, "request")} without a reason?`)) return;
    if (await act("many", { ids, what })) view.sel.clear();
    hall.draw();
  }
});
