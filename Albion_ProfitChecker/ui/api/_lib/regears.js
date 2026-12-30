// Regears of a guild island from the request to the pick-up: a member asks with a death from Albion's
// killboard, a leader or officer decides, what no chest holds is crafted or bought, then it lies in a chest
// and the player is told. Pure functions on the guild's plan (doc), one file for the server
// (api/_lib/regearDo.js) and the browser (the example guild, the pages of the Islands tool).
//
// A regear (doc.rg): { id, w: player, u?: their account, r: what it is, p: pieces, at, st, h?, j?: the chest to pick it up from,
//   d?: the death { e: kill number, t, n: who died, by, bg, ip, v: silver, f: fame, c: how many fought, b?: the fight's number,
//       kip?: the killer's item power, kw?, kq?: their weapon and its quality },
//   pl?: where, no?: note, ab?, au?: who decided, why?: why not, rt?: in the chest since, tk?, by?, logged?, m?: its message on Discord }
// st: "asked" -> "ok" (approved, being put together) or "no" -> "open" (in the chest) -> "taken"; "wrong": somebody else took it.
// A piece: { k: "Name|enchantment", s?: slot, q?: the quality it was lost in (1-5), v?: silver it was worth then, x?: not replaced, h?, j?: the chest a log says it lies in,
//   y?: who says that it is there, c?, cu?: who crafts it }.
// doc.od: what the guild needs besides [{ id, k, n, c?, cu?, at }]; doc.sl: the slots the guild replaces;
// doc.rc: the chest of the last regear { h, j }; doc.ev: deaths that were asked for; doc.ru: what is checked by itself
// { ip: lowest item power, wk: regears a player gets in 7 days }; doc.g: the guild on Albion's killboard { id, n, s: its address here }.

/** An error the player gets to read. */
export class Refused extends Error {
  constructor(status, message, body = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}
export const need = (ok, status, message) => {
  if (!ok) throw new Refused(status, message);
};

export const SLOT_NAMES = { MainHand: "Weapon", OffHand: "Off-hand", Head: "Head", Armor: "Armor", Shoes: "Shoes", Cape: "Cape", Bag: "Bag", Mount: "Mount", Potion: "Potion", Food: "Food" };
/** What a guild replaces until it says otherwise. */
export const SLOTS_FIRST = ["MainHand", "OffHand", "Head", "Armor", "Shoes", "Cape"];
/** More than a big guild has open at once; the oldest finished ones make room by themselves. */
export const REGEARS_MAX = 500;
/** Finished ones stay this long: they say how much a player got lately. */
export const KEEP_MS = 30 * 86_400_000;
const WEEK_MS = 7 * 86_400_000;
/** Decided or put in a chest with one click. */
export const MANY_MAX = 100;
export const ORDERS_MAX = 100;
export const EVENTS_MAX = 2000;
/** Requests of one member waiting for an answer at the same time. */
export const ASKED_MAX = 10;
/** What a regear is called: its set, or the weapon that was lost. */
export const LABEL_MAX = 40;
const PIECES_MAX = 14;
const COUNT_MAX = 999;

const SETS = [
  { n: "Tank", items: ["Elder's Mace|0", "Elder's Shield|0", "Elder's Soldier Helmet|0", "Elder's Guardian Armor|0", "Elder's Soldier Boots|0"] },
  { n: "Healer", items: ["Elder's Great Holy Staff|0", "Elder's Cleric Cowl|0", "Elder's Cleric Robe|0", "Elder's Scholar Sandals|0"] },
  { n: "DPS", items: ["Vendetta's Wrath|0", "Elder's Assassin Hood|0", "Elder's Mercenary Jacket|0", "Elder's Mercenary Shoes|0"] }
];
/** The first plan of a new guild island: four houses to put chests in. */
export const freshDoc = () => ({
  farm: ["Regears", "Weapons", "Armor", "Materials"].map((n) => ({ type: "house", t: 8, lab: null, n })),
  st: {},
  rg: [],
  sets: structuredClone(SETS),
  craft: {},
  id: 1
});

export const inChest = (r) => r.st === "open" || r.st === "wrong";
/** Not over yet: asked, being put together or waiting in a chest. */
export const isLive = (r) => r.st !== "taken" && r.st !== "no";
/** The pieces the player gets. */
export const given = (r) => r.p.filter((p) => !p.x);
export const isThere = (p) => !!(p.h || p.y);
export const missingOf = (r) => given(r).filter((p) => !isThere(p));
export const isComplete = (r) => given(r).length > 0 && !missingOf(r).length;
/** Since when it waits for what comes next. */
export const sinceOf = (r) => (inChest(r) && r.rt) || r.at;
export const QUALITY_NAMES = ["", "Normal", "Good", "Outstanding", "Excellent", "Masterpiece"];
/** What the pieces the player gets were worth when they were lost. */
export const valueOf = (r) => given(r).reduce((sum, p) => sum + (p.v ?? 0), 0);
const samePlayer = (a, b) => (a.u && b.u ? a.u === b.u : a.w.toLowerCase() === b.w.toLowerCase());
/** What a player got approved within `ms` before `now`, this one left out: { n, v }. */
export function gotLately(doc, r, now, ms = KEEP_MS) {
  const some = doc.rg.filter((x) => x.id !== r.id && x.st !== "asked" && x.st !== "no" && samePlayer(x, r) && now - (x.ot ?? x.at) < ms);
  return { n: some.length, v: some.reduce((sum, x) => sum + (valueOf(x) || (x.d?.v ?? 0)), 0) };
}
/** What an officer should look at before approving, as words; empty when nothing speaks against it. */
export function doubtsOf(doc, r, now) {
  const { ip, wk } = doc.ru ?? {};
  const out = [];
  if (!r.d) out.push("Told by hand");
  else {
    if (r.d.n && r.d.n.toLowerCase() !== r.w.toLowerCase()) out.push(`Death of ${r.d.n}`);
    if (ip && r.d.ip < ip) out.push(`Under ${ip} IP`);
  }
  const had = wk ? gotLately(doc, r, now, WEEK_MS).n : 0;
  if (had >= wk && wk) out.push(`${had} in 7 days already`);
  if (!given(r).length) out.push("No gear picked");
  return out;
}
/** "Elder's Mace|1" -> "Elder's Mace .1" */
export const keyName = (key) => {
  const [name, step] = key.split("|");
  return +step ? `${name} .${step}` : name;
};

/** Albion's own names of its servers, in the addresses of its killboard. */
const KILL_SERVER = { eu: "ams", us: "us", asia: "sgp" };
export const killLink = (region, e) => `https://albiononline.com/killboard/kill/${+e}?server=live_${KILL_SERVER[region] ?? region}`;
/** A pasted link to a kill, or its number: { e, other: true when it is on another server }; e is 0 for anything else. */
export function readKill(text, region) {
  const said = String(text ?? "");
  const e = +(/(?:kill\/|^\s*)(\d{4,13})(?!\d)/.exec(said)?.[1] ?? 0);
  const server = /[?&]server=live_(\w+)/.exec(said)?.[1];
  return { e, other: !!server && server !== KILL_SERVER[region] };
}

const chestOf = (doc, { h, j }) => (h ? doc.st?.[h]?.chests?.[j] ?? null : null);
const houseName = (doc, h) => (h === "bank" ? "Bank" : doc.farm?.[+h.slice(4)]?.n || "House");
/** House and chest by name: { house, chest }, or null when there is none (any more). */
export function placeOf(doc, at) {
  const chest = chestOf(doc, at);
  return chest && { house: houseName(doc, at.h), chest: chest.n };
}

/** Every chest, the bank first: [{ h, j, chest }]. */
function chestsOf(doc) {
  const keys = ["bank", ...(doc.farm ?? []).flatMap((p, i) => (p ? [`farm${i}`] : []))];
  return keys.flatMap((h) => (doc.st?.[h]?.chests ?? []).map((chest, j) => ({ h, j, chest })));
}
const holds = (r) => (r.logged || r.st === "asked" || r.st === "no" ? [] : r.p.filter((p) => p.h && !p.x));

/**
 * Brings the pieces of approved regears and the chests together: what a chest no longer holds is missing
 * again, what lies free somewhere is kept for the one approved first. Called after everything that changes either.
 */
export function fillRegears(doc) {
  const free = new Map(chestsOf(doc).map(({ h, j, chest }) => [`${h}:${j}`, { h, j, items: { ...chest.items } }]));
  const waiting = doc.rg.filter((r) => r.st === "ok" || inChest(r)).sort((a, b) => (a.ot ?? a.at) - (b.ot ?? b.at));
  const book = (r, p) => {
    const at = free.get(`${p.h}:${p.j}`);
    if (!at) return delete p.h, delete p.j; // the chest is gone
    at.items[p.k] = (at.items[p.k] ?? 0) - 1;
    // the one waiting in its chest is not doubted: its player may be on the way with it
    if (at.items[p.k] < 0 && r.st === "ok") (at.items[p.k] += 1), delete p.h, delete p.j;
  };
  for (const r of doc.rg) if (r.st === "taken" || inChest(r)) for (const p of holds(r)) book(r, p);
  for (const r of waiting) if (r.st === "ok") for (const p of holds(r)) book(r, p);
  for (const r of waiting)
    for (const p of missingOf(r)) {
      const spots = [...free.values()].filter((at) => at.items[p.k] > 0);
      const spot = spots.find((at) => at.h === r.h && at.j === r.j) ?? spots.find((at) => at.h === r.h) ?? spots[0];
      if (!spot) continue;
      spot.items[p.k] -= 1;
      Object.assign(p, { h: spot.h, j: spot.j });
      delete p.c;
      delete p.cu;
    }
}

/** The chest a regear goes into when nobody picked one: the one used last, one that says so, the one with most of it; a new one when there is none. */
export function chestFor(doc, r) {
  const all = chestsOf(doc);
  const at = [r, doc.rc].find((x) => x && chestOf(doc, x));
  if (at) return { h: at.h, j: at.j };
  const named = all.find(({ h, chest }) => /re-?gear/i.test(`${chest.n} ${houseName(doc, h)}`));
  if (named) return { h: named.h, j: named.j };
  const most = all.map((x) => ({ ...x, n: r.p.filter((p) => p.h === x.h && p.j === x.j).length })).sort((a, b) => b.n - a.n)[0];
  if (most) return { h: most.h, j: most.j };
  const houses = (doc.farm ?? []).flatMap((p, i) => (p ? [{ h: `farm${i}`, n: p.n ?? "" }] : []));
  const h = (houses.find((x) => /re-?gear/i.test(x.n)) ?? houses[0])?.h ?? "bank";
  (doc.st[h] ??= { chests: [] }).chests.push({ n: "Regears", items: {}, seen: [] });
  return { h, j: doc.st[h].chests.length - 1 };
}

/** A chest (or without a number its whole house) goes: what lay ready in it has to be put together again, the chests behind it move up. */
export function chestGone(doc, h, j = null) {
  for (const r of doc.rg)
    for (const x of [r, ...r.p]) {
      if (x.h !== h) continue;
      if (j === null || x.j === j) {
        delete x.h;
        delete x.j;
        if (x === r && inChest(r)) r.st = "ok";
      } else if (x.j > j) x.j--;
    }
  if (doc.rc?.h !== h) return;
  if (j === null || doc.rc.j === j) delete doc.rc;
  else if (doc.rc.j > j) doc.rc.j--;
}

// ---- what is missing

/**
 * What has to be crafted or bought, for the regears and the guild's own orders: [{ k, n, c: who crafts it or "",
 * cu, who: [players waiting for it], own: how many of it are orders, q: { quality it was lost in: how many } }], what nobody does yet first.
 */
export function needsOf(doc) {
  const rows = new Map();
  const add = (k, c, cu, n, who, q = 1) => {
    const id = `${k}\n${cu ?? c ?? ""}`;
    const row = rows.get(id) ?? { k, c: c ?? "", cu: cu ?? "", n: 0, who: [], own: 0, q: {} };
    row.n += n;
    if (who) row.q[q] = (row.q[q] ?? 0) + 1;
    if (who && !row.who.includes(who)) row.who.push(who);
    if (!who) row.own += n;
    rows.set(id, row);
  };
  for (const r of doc.rg) if (r.st === "ok") for (const p of missingOf(r)) add(p.k, p.c, p.cu, 1, r.w, p.q);
  for (const o of doc.od ?? []) add(o.k, o.c, o.cu, o.n, "");
  return [...rows.values()].sort((a, b) => !!a.c - !!b.c || b.n - a.n || a.k.localeCompare(b.k));
}
/** The pieces and orders of one item that are still missing: of one regear (id), or all. */
function missing(doc, k, id) {
  const pieces = doc.rg.filter((r) => r.st === "ok" && (id == null || r.id === id)).flatMap((r) => missingOf(r).filter((p) => p.k === k).map((x) => ({ x, r })));
  return [...pieces, ...(id == null ? (doc.od ?? []).filter((o) => o.k === k).map((x) => ({ x, r: null })) : [])];
}

// ---- what people do. me: { id: account, name, lead: leader or officer }. Each changes the plan or throws Refused, and answers the regear.

/** Makes room: finished ones go after a month, and the oldest of them when the list is full. */
function sweep(doc, now, room = 1) {
  const when = (r) => r.tk ?? r.ot ?? r.at;
  doc.rg = doc.rg.filter((r) => isLive(r) || now - when(r) < KEEP_MS);
  const over = doc.rg.length + room - REGEARS_MAX;
  if (over <= 0) return;
  const old = new Set(doc.rg.filter((r) => !isLive(r)).sort((a, b) => when(a) - when(b)).slice(0, over));
  doc.rg = doc.rg.filter((r) => !old.has(r));
}
/** Marks what the guild does not replace. */
function pickSlots(doc, r) {
  const slots = doc.sl ?? SLOTS_FIRST;
  for (const x of r.p) if (x.s && !slots.includes(x.s)) x.x = true;
}
const noteDeath = (doc, e) => (doc.ev = [...(doc.ev ?? []), e].slice(-EVENTS_MAX));

const LEAD = "Only leaders and officers can do this.";
const GONE = "This regear is not on the list any more.";
const find = (doc, id) => {
  const r = doc.rg.find((x) => x.id === id);
  need(r, 404, GONE);
  return r;
};
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
/** Whose regear it is: by account, one made by hand by the name. */
export const isMine = (r, me) => (r.u ? r.u === me.id : same(r.w, me.name));
const labelOf = (pieces) => (pieces[0] ? pieces[0].k.split("|")[0].slice(0, LABEL_MAX) : "By hand");

/** Asks for a regear: `d` a death of the killboard (with `p`, its pieces) or none, told by hand. */
export function askRegear(doc, me, { d, p = [], pl, no, now }) {
  need(pl, 400, "Say where it happened.");
  need(d || p.length || no, 400, "Say what you lost.");
  const before = d && doc.rg.find((r) => r.d?.e === d.e);
  if (before) {
    const by = before.ab ? ` by ${before.ab}` : "";
    throw new Refused(409, { no: `This death was declined${by}${before.why ? `: ${before.why}` : ""}.`, taken: "You got the regear for this death already." }[before.st] ?? "You asked for this death already.");
  }
  need(!d || !(doc.ev ?? []).includes(d.e), 409, "The regear for this death was dealt with already.");
  need(doc.rg.filter((r) => r.st === "asked" && r.u === me.id).length < ASKED_MAX, 409, "You have a lot of requests waiting. Let an officer look at them first.");
  sweep(doc, now);
  need(doc.rg.length < REGEARS_MAX, 409, "The list is full. Your officers have to finish some regears first.");
  const pieces = p.slice(0, PIECES_MAX);
  const r = { id: doc.id++, w: me.name, u: me.id, r: labelOf(pieces), p: pieces, at: now, st: "asked", ...(d && { d }), pl, ...(no && { no }) };
  pickSlots(doc, r);
  doc.rg.push(r);
  if (d) noteDeath(doc, d.e);
  return r;
}
/** An officer gives regears for the deaths of one fight, asked for or not: list [{ d, p, u?: the account of who died }]. Answers all of them. */
export function fightRegears(doc, me, { list, pl, now }) {
  need(me.lead, 403, LEAD);
  need(list.length, 400, "Pick at least one death.");
  sweep(doc, now, list.length);
  const over = new Set(doc.ev ?? []);
  const out = [];
  for (const { d, p, u } of list.slice(0, MANY_MAX)) {
    const asked = doc.rg.find((r) => r.d?.e === d.e);
    if (asked ? asked.st !== "asked" : over.has(d.e) || doc.rg.length >= REGEARS_MAX) continue;
    const r = asked ?? { id: doc.id++, w: d.n, ...(u && { u }), r: labelOf(p), p: p.slice(0, PIECES_MAX), at: now, st: "asked", d, pl };
    if (!asked) {
      pickSlots(doc, r);
      if (!given(r).length) continue;
      doc.rg.push(r);
      noteDeath(doc, d.e);
    }
    if (!given(r).length) continue;
    Object.assign(r, { st: "ok", ab: me.name, au: me.id, ot: now });
    out.push(r);
  }
  need(out.length, 409, "These deaths were dealt with already.");
  fillRegears(doc);
  return out;
}
/** The player does not want it any more. */
export function withdrawRegear(doc, me, { id }) {
  const r = find(doc, id);
  need(isMine(r, me), 403, `This regear is for ${r.w}.`);
  need(r.st === "asked", 409, "An officer has decided already.");
  doc.rg = doc.rg.filter((x) => x !== r);
  if (r.d) doc.ev = (doc.ev ?? []).filter((e) => e !== r.d.e);
  return r;
}
/** `off`: the numbers of the pieces that are not replaced; `set`: a set of the guild instead of what was lost. */
export function approveRegear(doc, me, { id, off, set, now }) {
  need(me.lead, 403, LEAD);
  const r = find(doc, id);
  need(r.st === "asked" || r.st === "no", 409, `${r.ab || "Somebody"} approved this already.`);
  const other = set && doc.sets.find((s) => s.n === set);
  need(!set || other, 404, "This set is gone. Pick another one.");
  if (other) {
    r.p = other.items.map((k) => ({ k }));
    r.r = other.n;
  } else if (Array.isArray(off)) r.p.forEach((p, i) => (off.includes(i) ? (p.x = true) : delete p.x));
  need(given(r).length, 400, "Pick what the player gets.");
  Object.assign(r, { st: "ok", ab: me.name, au: me.id, ot: now });
  delete r.why;
  fillRegears(doc);
  return r;
}
export function declineRegear(doc, me, { id, why, now }) {
  need(me.lead, 403, LEAD);
  const r = find(doc, id);
  need(r.st === "asked" || r.st === "ok", 409, r.st === "no" ? `${r.ab} declined this already.` : "This one lies in a chest already.");
  Object.assign(r, { st: "no", ab: me.name, au: me.id, ot: now });
  if (why) r.why = why;
  else delete r.why;
  for (const p of r.p) for (const f of ["h", "j", "y", "c", "cu"]) delete p[f];
  delete r.h;
  delete r.j;
  fillRegears(doc); // what was kept for it goes to the next one
  return r;
}
/** It lies in the chest: what no log knows is there because an officer says so. */
export function readyRegear(doc, me, { id, h, j, now }) {
  need(me.lead, 403, LEAD);
  const r = find(doc, id);
  need(r.st === "ok" || r.st === "wrong", 409, r.st === "open" ? "It is marked as in the chest already." : r.st === "taken" ? "It was picked up already." : "Approve it first.");
  const at = chestOf(doc, { h, j }) ? { h, j } : chestFor(doc, r);
  for (const p of missingOf(r)) {
    p.y = me.name;
    delete p.c;
    delete p.cu;
  }
  Object.assign(r, at, { st: "open", rt: now });
  delete r.by;
  doc.rc = at;
  return r;
}
/** Picked up, or not after all: officers any, members their own. */
export function takeRegear(doc, me, { id, on, now }) {
  const r = find(doc, id);
  need(me.lead || isMine(r, me), 403, `This regear is for ${r.w}.`);
  need(on ? inChest(r) : r.st === "taken", 409, on ? (r.st === "taken" ? "It was picked up already." : "It is not in a chest yet.") : "This one was not picked up.");
  delete r.by;
  delete r.tk;
  delete r.logged; // back in the chest: its pieces are kept for it again
  r.st = on ? "taken" : "open";
  if (on) r.tk = now;
  return r;
}

/** Somebody crafts an item that is missing (`on`), or gives it back. Answers the regears it is for. */
export function craftNeed(doc, me, { k, id, on }) {
  const list = missing(doc, k, id).filter(({ x }) => (on ? !x.c : x.cu === me.id || (me.lead && x.c)));
  need(list.length, 409, on ? "Somebody else took this already, or it is not missing any more." : "You are not crafting this.");
  for (const { x } of list)
    if (on) Object.assign(x, { c: me.name, cu: me.id });
    else delete x.c, delete x.cu;
  return [...new Set(list.map(({ r }) => r).filter(Boolean))];
}
/** An item is there now: crafted by `cu`, or bought. Answers the regears that got a piece. */
export function bringNeed(doc, me, { k, cu = "" }) {
  need(me.lead || cu === me.id, 403, cu ? "Only who crafts it, or an officer, can say so." : LEAD);
  const list = missing(doc, k).filter(({ x }) => (x.cu ?? "") === cu);
  need(list.length, 409, "This is not missing any more.");
  for (const { x, r } of list) {
    delete x.c;
    delete x.cu;
    if (r) x.y = me.name;
  }
  const orders = new Set(list.filter(({ r }) => !r).map(({ x }) => x));
  if (orders.size) doc.od = doc.od.filter((o) => !orders.has(o));
  return [...new Set(list.map(({ r }) => r).filter(Boolean))];
}
/** The guild needs something besides the regears; 0 takes it off the list. */
export function orderNeed(doc, me, { k, n, now }) {
  need(me.lead, 403, LEAD);
  const count = Math.min(COUNT_MAX, Math.max(0, Math.floor(+n) || 0));
  const open = (doc.od ??= []).filter((o) => o.k === k && !o.c);
  if (!count) doc.od = doc.od.filter((o) => !open.includes(o));
  else if (open[0]) open[0].n = count;
  else {
    need(doc.od.length < ORDERS_MAX, 409, "The list is full.");
    doc.od.push({ id: doc.id++, k, n: count, at: now });
  }
  return [];
}
/** Somebody left the guild island: their open requests go, and what they crafted is free again. */
export function forgetMember(doc, userId) {
  doc.rg = doc.rg.filter((r) => !(r.u === userId && r.st === "asked"));
  for (const x of [...doc.rg.flatMap((r) => r.p), ...(doc.od ?? [])]) if (x.cu === userId) delete x.c, delete x.cu;
}

/** The same answer to many at once: `what` of MANY. The ones it does not fit any more are left out. */
const MANY = { yes: approveRegear, no: declineRegear, ready: readyRegear, take: takeRegear };
export function manyRegears(doc, me, { ids, what, why, now }) {
  need(Object.hasOwn(MANY, what), 400, "Unknown action.");
  let refused = null;
  const done = [...new Set(ids)].slice(0, MANY_MAX).flatMap((id) => {
    try {
      return [MANY[what](doc, me, { id, now, ...(what === "no" && { why }), ...(what === "take" && { on: true }) })];
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      refused = error;
      return [];
    }
  });
  if (!done.length) throw refused ?? new Refused(400, "Pick at least one regear.");
  return done;
}

/** The answers to a regear's question, by their name in a request. */
export const REGEAR_ACTIONS = { many: manyRegears, fight: fightRegears, ask: askRegear, withdraw: withdrawRegear, yes: approveRegear, no: declineRegear, ready: readyRegear, take: takeRegear, craft: craftNeed, bring: bringNeed, order: orderNeed };
