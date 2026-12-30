// Regears in the chests of the guild's island: the ones that lie there, a new one by hand (a set of the guild for a player),
// the sets, and what a chest log says about them. Requests are decided in the guild hall (guildHall.js).
import { given, isThere } from "../../../../api/_lib/regears.js";
import { ago, esc, fmt, icon } from "../core/format.js";
import { canEdit, chestRef, doRegear, editGuild, guild, me, openRegears } from "../core/guild.js";
import { loadNames } from "../core/items.js";
import { idByName, itemOf, itemPrice, matchNames } from "../core/market.js";
import { chestAt } from "../core/places.js";
import { S, cv, inGuild, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { redrawIns, renderIns } from "./app.js";
import { cvGo, places, toGuild } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { sayReady } from "./guildHall.js";
import { $, copyTxt, more, secI, toast } from "./kit.js";

const PLAYER_MAX = 24;
const OLD_MS = 48 * 3600e3;

const nameOf = (key) => {
  const o = itemOf(key);
  return o.n + (o.e ? ` .${o.e}` : "");
};
const price = (key) => itemPrice(key) || 0;
const sum = (keys) => keys.reduce((a, k) => a + price(k), 0);
const missing = (r) => given(r).filter((p) => !isThere(p)).map((p) => p.k);
const inside = (r) => given(r).filter(isThere).map((p) => p.k);
export const regearIcon = (r) => icon(itemOf(r.p[0]?.k ?? "").img, 64);

/** House and chest a regear lies in; null when the chest is gone. */
const whereOf = (r) => chestAt(places(), r.h, r.j);
const placeText = (r) => {
  const at = whereOf(r);
  return at ? `${at[0].n}, ${at[1].n}` : "Chest is gone";
};

export function rgLine(r) {
  const gone = missing(r).length;
  const late = Date.now() - r.at > OLD_MS;
  const state = r.st === "wrong" ? `taken by ${esc(r.by)}` : r.st === "taken" ? "picked up" : gone ? `${gone} missing` : ago(r.at);
  return `<button class="ln" data-click="rgGo(${r.id})"><img src="${regearIcon(r)}" alt=""><span class="tx"><b>${esc(r.w)} <i>${esc(r.r)}</i></b><small>${placeText(r)}</small></span><small class="${r.st === "wrong" || gone || late ? "wrn" : "dim"}">${state}</small></button>`;
}

export function rgCard(r) {
  const gone = missing(r);
  const pieces = given(r).map((p) => `<span class="${isThere(p) ? "" : "no"}" title="${esc(nameOf(p.k))}${isThere(p) ? "" : ", not in any chest"}"><img src="${icon(itemOf(p.k).img, 64)}" alt="${esc(nameOf(p.k))}"></span>`).join("");
  const lead = canEdit();
  return `<div class="rg10"><div class="hd"><b>${esc(r.w)}'s regear</b><small class="${r.st === "wrong" ? "wrn" : ""}">${r.st === "wrong" ? `Taken by ${esc(r.by)}` : `${esc(r.r)}, ${ago(r.at)}`}</small></div><div class="pcs">${pieces}</div>${
    gone.length ? `<small class="wrn">Missing: ${gone.map((k) => esc(nameOf(k))).join(", ")}, ${fmt(sum(gone))} to buy</small>` : ""
  }<div class="ac">${lead && r.st === "open" ? `<button class="btn primary" data-click="hallDo('ping',${r.id})">Ping ${esc(r.w)}</button><button class="btn" data-click="copyRegear(${r.id},this)">Copy message</button>` : ""}<button class="btn" data-click="setTaken(${r.id},true)">Picked up</button>${lead ? `<button class="tl8 rm" data-click="cutRegear(${r.id})">Put back</button>` : ""}</div></div>`;
}

export function cvRegears() {
  const open = openRegears().sort((a, b) => (b.st === "wrong") - (a.st === "wrong") || a.at - b.at);
  const taken = guild.doc.rg.filter((r) => r.st === "taken");
  const lead = canEdit();
  let h = `<div class="big8"><b>${open.length}</b><span>waiting in chests, ${fmt(open.reduce((a, r) => a + sum(inside(r)), 0))}</span></div>`;
  if (lead) h += `<div class="ac10"><button class="btn primary" data-click="cvNew('')">New regear</button><button class="btn" data-click="openGuildHall()">All requests</button></div>`;
  h += open.length ? `<div class="lst">${open.map(rgLine).join("")}</div>` : `<div class="sub8">${lead ? "Put a set of gear in a chest for a player and they are told where it lies." : "Nothing is waiting right now."}</div>`;
  if (taken.length)
    h += more(
      `${taken.length} picked up`,
      `<div class="lst">${taken.map((r) => `<button class="ln" data-click="setTaken(${r.id},false)" title="Not picked up after all"><img src="${regearIcon(r)}" alt=""><span class="tx"><b>${esc(r.w)} <i>${esc(r.r)}</i></b><small>${ago(r.tk || r.at)}</small></span><small class="dim">undo</small></button>`).join("")}</div>${lead ? `<button class="tl8 rm" data-click="clearTaken()">Clear the list</button>` : ""}`
    );
  return h;
}

// ---- a new regear

/** Opens the form, for a player and a chest when they are known. */
export function cvNew(player = "", h = null, j = null) {
  if (!canEdit()) return;
  const set = guild.doc.sets.find((s) => s.n === S.lastSet) ?? guild.doc.sets[0];
  cv.draft = { w: player, r: set?.n ?? "", h, j, own: h != null };
  cv.q = "";
  cv.open = null;
  cv.tab = "regear";
  renderIns();
  void fillChestPrices(guild.doc.sets.flatMap((s) => s.items));
  if (!player && innerWidth > 700) $("#rgW")?.focus();
}

/** Where each piece of a set lies: in the chosen chest first, then in that house, then anywhere. */
function piecesFor(keys, h, j) {
  const free = new Map();
  for (const H of places()) for (const c of H.chests) for (const x of c.items) free.set(`${x.key}\n${H.key}\n${c.j}`, x.n);
  return keys.map((k) => {
    const spots = [...free].filter(([at, n]) => n > 0 && at.startsWith(`${k}\n`)).map(([at]) => ({ at, h: at.split("\n")[1], j: +at.split("\n")[2] }));
    const rank = (s) => (s.h !== h ? 2 : s.j !== j ? 1 : 0);
    const best = spots.sort((a, b) => rank(a) - rank(b))[0];
    if (!best) return { k };
    free.set(best.at, free.get(best.at) - 1);
    return { k, h: best.h, j: best.j };
  });
}

/** The chest for a set when none was picked: the one that holds most of it, else the first. */
function bestChest(keys) {
  let best = null;
  for (const H of places())
    for (const c of H.chests) {
      const n = keys.filter((k) => c.items.some((x) => x.key === k)).length;
      if (!best || n > best.n) best = { h: H.key, j: c.j, n };
    }
  return best;
}

export function cvForm() {
  const f = cv.draft;
  const sets = guild.doc.sets;
  const set = sets.find((s) => s.n === f.r) ?? sets[0];
  const back = `<div class="hd8"><button class="ib" data-click="cvDrop()" title="Back"><span class="ms">arrow_back</span></button><div><b>${f.edit ? "Set" : "New regear"}</b><small>${f.edit ? "What belongs to it" : "One full set for a player"}</small></div></div>`;
  if (f.edit) return back + setForm(f.edit);
  const list = places().filter((h) => h.chests.length);
  if (!list.length) return `${back}<div class="emp"><b>No chest yet</b><p>Add a chest to a house first, then paste its log so the tool knows what is in it.</p></div>`;
  if (!f.own) Object.assign(f, bestChest(set?.items ?? []));
  const pieces = piecesFor(set?.items ?? [], f.h, f.j);
  const gone = pieces.filter((p) => !p.h).map((p) => p.k);
  const carry = pieces.filter((p) => p.h && (p.h !== f.h || p.j !== f.j)).length;
  const lieIn = (p) => {
    const [H, c] = chestAt(list, p.h, p.j);
    return `${H.n}, ${c.n}`;
  };
  return `${back}
  <div>${secI("For")}<input class="inp" id="rgW" list="rgL" maxlength="${PLAYER_MAX}" autocomplete="off" placeholder="Player name" value="${esc(f.w)}" data-input="rgName(this.value)"><datalist id="rgL">${guild.info.members.map((m) => `<option value="${esc(m.name)}">`).join("")}</datalist></div>
  <div>${secI("Set", "", `<button class="tl8" data-click="editSet('')">New set</button>`)}<div class="seg fill wr8">${sets.map((s) => `<button class="${s === set ? "on" : ""}" data-click="rgSet(${q(s.n)})">${esc(s.n)}</button>`).join("")}</div><div class="lst">${pieces
    .map((p) => `<div class="ln"><img src="${icon(itemOf(p.k).img, 64)}" alt=""><span class="tx"><b>${esc(nameOf(p.k))}</b><small class="${p.h ? "" : "wrn"}">${p.h ? lieIn(p) : "Not in any chest"}</small></span><b class="num">${fmt(price(p.k))}</b></div>`)
    .join("")}</div>${set ? `<button class="tl8" data-click="editSet(${q(set.n)})">Change this set</button>` : ""}</div>
  <div>${secI("Put it in")}<select class="inp" aria-label="Chest" data-change="rgChest(this.value)">${list.map((h) => `<optgroup label="${h.n}">${h.chests.map((c) => `<option value="${h.key}:${c.j}" ${h.key === f.h && c.j === f.j ? "selected" : ""}>${c.n}</option>`).join("")}</optgroup>`).join("")}</select>${
    carry ? `<div class="sub8">${carry} piece${carry > 1 ? "s lie" : " lies"} in another chest: carry ${carry > 1 ? "them" : "it"} over in game.</div>` : ""
  }${gone.length ? `<div class="sub8 wrn">${gone.length} missing, ${fmt(sum(gone))} to buy.</div>` : ""}</div>
  <button class="btn primary wide" id="rgOk" ${f.w.trim() && set ? "" : "disabled"} data-click="cvMake(true)">It is in the chest, tell the player</button>
  <button class="tl8" id="rgLater" ${f.w.trim() && set ? "" : "disabled"} data-click="cvMake(false)">Not yet: only reserve it, and put what is missing on the list</button>`;
}

/** `there`: it lies in the chest and its player is told; else it is put together first. */
async function cvMake(there) {
  const f = cv.draft;
  const set = guild.doc.sets.find((s) => s.n === f?.r);
  const player = f?.w.trim().slice(0, PLAYER_MAX);
  if (!player || !set) return;
  // where its chests are in the plan this is saved in; a piece whose chest is gone by then is missing
  const lies = ({ h, j }) => {
    const find = h && chestRef(h, j);
    return (doc) => (find && find(doc) >= 0 ? { h, j: find(doc) } : {});
  };
  const pieces = piecesFor(set.items, f.h, f.j).map((p) => ({ k: p.k, at: lies(p) }));
  const place = lies(f);
  const at = Date.now();
  const user = guild.info.members.find((m) => m.name.toLowerCase() === player.toLowerCase());
  const by = me();
  let id = 0;
  editGuild((doc) => {
    id = doc.id++;
    doc.rg.push({ id, w: player, ...(user && { u: user.id }), r: set.n, p: pieces.map((p) => ({ k: p.k, ...p.at(doc) })), ...place(doc), at, st: "ok", ab: by.name, au: by.id, ot: at });
  });
  S.lastSet = set.n;
  cv.draft = null;
  if (!there) {
    renderIns();
    return toast(`<b>Reserved for ${esc(player)}.</b> The guild hall shows what is missing.`, 6000);
  }
  if (await sayReady(() => ({ id, ...place(guild.doc) }))) rgGo(id);
  else renderIns();
}

// ---- sets of gear

const SET_ITEMS_MAX = 12;
function setForm(d) {
  return `<div>${secI("Name")}<input class="inp" maxlength="20" placeholder="Tank, Healer, Scout" value="${esc(d.n)}" data-change="setField(this.value)"></div>
  <div>${secI("Items", "", fmt(sum(d.items)))}<div class="lst">${d.items.map((k, i) => `<div class="ln"><img src="${icon(itemOf(k).img, 64)}" alt=""><span class="tx"><b>${esc(nameOf(k))}</b></span><button class="tl8 rm" data-click="setCut(${i})">Remove</button></div>`).join("")}</div>
  ${d.items.length < SET_ITEMS_MAX ? `<input class="inp" id="setQ" type="search" autocomplete="off" placeholder="Add an item, like Elder's Mace .1" data-input="setFind(this.value)"><div class="lst" id="setHits"></div>` : ""}</div>
  <div class="ac10"><button class="btn primary" data-click="setSave()" ${d.items.length && d.n.trim() ? "" : "disabled"}>Save set</button>${d.was ? `<button class="tl8 rm" data-click="setDrop()">Delete set</button>` : ""}</div>`;
}
export async function editSet(name) {
  const old = guild.doc.sets.find((s) => s.n === name);
  cv.draft.edit = { was: name, n: name, items: [...(old?.items ?? [])] };
  redrawIns();
  await loadNames().catch(() => toast("The item list did not load. Try again in a moment."));
}
/** "elder mace .1" -> the best matching items at that enchantment. */
function setFind(text) {
  const e = /\s?[.@]([1-4])\s*$/.exec(text);
  const hits = matchNames(e ? text.slice(0, e.index) : text, 6);
  $("#setHits").innerHTML = hits
    .map((name) => {
      const key = `${name}|${e ? e[1] : 0}`;
      return `<button class="ln" data-click="setAdd(${q(key)})"><img src="${icon(idByName(name), 64)}" alt=""><span class="tx"><b>${esc(nameOf(key))}</b></span><span class="ms">add</span></button>`;
    })
    .join("");
}
const inSet = (change) => {
  change(cv.draft.edit);
  redrawIns();
};
function setSave() {
  const { was, n, items } = cv.draft.edit;
  const name = n.trim();
  editGuild((doc) => {
    const old = doc.sets.find((s) => s.n === was);
    doc.sets = doc.sets.filter((s) => s === old || s.n !== name);
    if (old) Object.assign(old, { n: name, items });
    else doc.sets.push({ n: name, items });
  });
  cv.draft.edit = null;
  cv.draft.r = name;
  redrawIns();
}
function setDrop() {
  const { was } = cv.draft.edit;
  editGuild((doc) => {
    doc.sets = doc.sets.filter((s) => s.n !== was);
  });
  cv.draft.edit = null;
  cv.draft.r = guild.doc.sets[0]?.n ?? "";
  redrawIns();
}

// ---- finding one, telling the player

/** Opens the chest a regear lies in (from anywhere: sails to the guild's island first). */
export function rgGo(id) {
  const r = guild.doc?.rg.find((x) => x.id === id);
  if (!r) return toast("This regear is not on the list any more.");
  if (!inGuild()) return toGuild(() => rgGo(id));
  cv.tab = "regear";
  if (whereOf(r)) cvGo(r.h, r.j, null, r.id);
  else renderIns();
}

const link = (r) => `${location.origin}/islands?regear=${r.id}&server=${ui.region}`;
function message(r) {
  const at = whereOf(r);
  const gone = missing(r);
  return `${r.w}, your regear is ready.\nWhere: ${guild.info.name} guild island, ${at ? `${at[0].raw}, chest "${at[1].raw}"` : "ask an officer"}\nSet: ${inside(r).map(nameOf).join(", ")}${gone.length ? `\nStill missing: ${gone.map(nameOf).join(", ")}` : ""}\nShow me the way: ${link(r)}`;
}
/**
 * What a chest log says about the regears in it: a player who took every piece of their set has
 * picked it up; reserved pieces taken by somebody else are pointed out. Returns a sentence.
 */
export function noteLog(doc, h, j, rows) {
  const out = rows.filter((r) => r.n < 0).map((r) => ({ who: r.who.toLowerCase(), name: r.who, k: r.k, n: -r.n }));
  // pieces reserved elsewhere that were carried over here now lie here
  for (const { k, n } of rows) {
    let left = n;
    for (const r of doc.rg) for (const p of r.p) if (left > 0 && !p.x && !r.logged && r.h === h && r.j === j && p.k === k && (p.h !== h || p.j !== j)) (p.h = h), (p.j = j), left--;
  }
  // only what is ready can be picked up: before that a member who takes a piece out may be the one putting it together
  const here = doc.rg.filter((r) => !r.logged && r.h === h && r.j === j && r.st !== "ok" && r.st !== "asked" && r.st !== "no");
  const players = new Set(here.map((r) => r.w.toLowerCase()));
  let picked = 0;
  const wrong = [];
  for (const r of here) {
    const keys = inside(r);
    const own = keys.filter((k) => out.some((x) => x.k === k && x.who === r.w.toLowerCase()));
    if (keys.length && own.length === keys.length) {
      Object.assign(r, { st: "taken", tk: r.tk || Date.now(), logged: true });
      delete r.by;
      picked++;
      continue;
    }
    const left = doc.st[h].chests[j].items;
    const lying = given(r).filter((p) => p.h).map((p) => p.k);
    const other = r.st === "open" && out.find((x) => lying.includes(x.k) && !players.has(x.who) && !(left[x.k] > 0));
    if (other) {
      Object.assign(r, { st: "wrong", by: other.name.slice(0, PLAYER_MAX) });
      wrong.push(r);
    }
  }
  return (picked ? ` ${picked} regear${picked > 1 ? "s" : ""} picked up.` : "") + wrong.map((r) => ` ${esc(r.w)}'s regear was taken by ${esc(r.by)}.`).join("");
}

register({
  rgGo,
  cvNew,
  cvMake: (there) => void cvMake(there),
  editSet: (name) => void editSet(name),
  setFind,
  setSave,
  setDrop,
  setField: (v) => inSet((d) => (d.n = v)),
  setAdd: (key) => {
    inSet((d) => d.items.push(key));
    void fillChestPrices([key]);
  },
  setCut: (i) => inSet((d) => d.items.splice(i, 1)),
  cvDrop() {
    if (cv.draft?.edit) cv.draft.edit = null;
    else cv.draft = null;
    redrawIns();
  },
  rgName(v) {
    cv.draft.w = v;
    $("#rgOk").disabled = $("#rgLater").disabled = !v.trim();
  },
  rgSet(name) {
    cv.draft.r = name;
    redrawIns();
  },
  rgChest(v) {
    const [h, j] = v.split(":");
    Object.assign(cv.draft, { h, j: +j, own: true });
    redrawIns();
  },
  setTaken(id, on) {
    doRegear("take", { id, on }).catch((e) => toast(esc(e.message)));
  },
  cutRegear(id) {
    editGuild((doc) => {
      doc.rg = doc.rg.filter((r) => r.id !== id);
    });
    renderIns();
  },
  clearTaken() {
    editGuild((doc) => {
      doc.rg = doc.rg.filter((r) => r.st !== "taken");
    });
    renderIns();
  },
  copyRegear: (id, btn) => void copyTxt(message(guild.doc.rg.find((r) => r.id === id)), btn)
});
