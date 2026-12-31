// Loot splits of a guild island, as pure functions on the guild's plan like regears.js: one file for the server, the
// browser and the example guild. An officer writes down what the loot brought and who was there, everybody gets a part,
// and it stays on the list until each of them was paid.
// doc.ls: [{ id, n: name, at, by: who made it, bu: their account, t: silver it brought, g: percent for the guild, gv: silver for the guild,
//   no?: note, m?: its message on Discord, p: [{ w: player, u?: account, s: share (100 = a full one), r?: silver for repairs, v: silver they get,
//   pd?: when they were paid, pb?: who said so }] }], the newest first. A member's copy has only their own line, and c: how many there are.
import { KEEP_MS, need } from "./regears.js";

export const SPLITS_MAX = 60;
export const PARTS_MAX = 100;
export const SPLIT_NAME_MAX = 40;
export const SHARE_MAX = 200;
export const SILVER_MAX = 1e12;
const LEAD = "Only leaders and officers can do this.";
const GONE = "This loot split is not on the list any more.";

const whole = (n, max) => Math.min(max, Math.max(0, Math.floor(+n) || 0));

/**
 * What everybody gets: repairs come first, then the guild takes its part, the rest goes by share. Loot that brought less than
 * the repairs pays them back in part. Whole silver; what is left over by rounding is the guild's. (The same sum as the Loot Split tool.)
 */
export function shareOut({ t, g, p }) {
  const repairs = p.reduce((sum, x) => sum + (x.r ?? 0), 0);
  const back = repairs ? Math.min(1, t / repairs) : 0;
  const rest = Math.max(0, t - repairs);
  const pool = rest * (1 - g / 100);
  const shares = p.reduce((sum, x) => sum + x.s, 0);
  const parts = p.map((x) => ({ ...x, v: Math.floor((x.r ?? 0) * back + (shares ? (pool * x.s) / shares : 0)) }));
  return { p: parts, gv: Math.max(0, t - parts.reduce((sum, x) => sum + x.v, 0)) };
}

export const isPaid = (s) => s.p.every((x) => x.pd);
export const openSplits = (doc) => (doc.ls ?? []).filter((s) => !isPaid(s));
/** The line of a player, by account only: whoever joins with the name of somebody from outside does not get their silver. */
export const partOf = (s, me) => s.p.find((x) => x.u && x.u === me.id) ?? null;
/** What the guild still owes a player: [{ s, part }]. */
export const owedTo = (doc, me) => (doc.ls ?? []).flatMap((s) => {
  const part = partOf(s, me);
  return part && !part.pd ? [{ s, part }] : [];
});
/** What is still to be paid of one, or of all: { n: players, v: silver }. */
export function unpaidOf(list) {
  const open = list.flatMap((s) => s.p.filter((x) => !x.pd));
  return { n: open.length, v: open.reduce((sum, x) => sum + x.v, 0) };
}

const find = (doc, id) => {
  const s = (doc.ls ?? []).find((x) => x.id === id);
  need(s, 404, GONE);
  return s;
};
/** Paid ones go after a month, and the oldest of them when the list is full. */
function sweep(doc, now) {
  doc.ls = (doc.ls ?? []).filter((s) => !isPaid(s) || now - s.at < KEEP_MS);
  while (doc.ls.length >= SPLITS_MAX) {
    const old = doc.ls.findLastIndex(isPaid);
    need(old >= 0, 409, "The list is full. Pay some loot splits first.");
    doc.ls.splice(old, 1);
  }
}

/** Puts a split on the list, or changes one (`id`) nobody was paid from yet. p: [{ w, s, r }]; members: [{ id, name }] of the island. */
export function saveSplit(doc, me, { id, n, t, g, p, no, members = [], now }) {
  need(me.lead, 403, LEAD);
  const old = id && find(doc, id);
  need(!old || !old.p.some((x) => x.pd && x.v), 409, "Somebody was paid from this one already.");
  const total = whole(t, SILVER_MAX);
  need(total, 400, "Say how much silver the loot brought.");
  const seen = new Set();
  const parts = [];
  for (const x of p) {
    const key = x.w.toLowerCase();
    if (!x.w || seen.has(key)) continue;
    seen.add(key);
    const u = members.find((m) => m.name.toLowerCase() === key)?.id;
    parts.push({ w: x.w, ...(u && { u }), s: Math.min(SHARE_MAX, whole(x.s ?? 100, SHARE_MAX)), ...(whole(x.r, SILVER_MAX) && { r: whole(x.r, SILVER_MAX) }) });
  }
  need(parts.length, 400, "Say who was there.");
  need(parts.length <= PARTS_MAX, 400, `More than ${PARTS_MAX} players do not fit into one loot split.`);
  need(parts.some((x) => x.s || x.r), 400, "Somebody has to get a share.");
  if (!old) sweep(doc, now);
  const s = old || { id: doc.id++, at: now, by: me.name, bu: me.id };
  Object.assign(s, { n: n || "Loot split", t: total, g: Math.min(100, whole(g, 100)) }, shareOut({ t: total, g: Math.min(100, whole(g, 100)), p: parts }));
  if (no) s.no = no;
  else delete s.no;
  // without a share and without repairs there is nothing to pay
  for (const x of s.p) if (!x.v) Object.assign(x, { pd: now, pb: me.name });
  if (!old) doc.ls.unshift(s);
  return s;
}
/** Paid, or not after all: officers anybody (without `w` all of them), a player says so for themselves (`own`). */
export function paySplit(doc, me, { id, w, own, on, now }) {
  const s = find(doc, id);
  const mine = partOf(s, me);
  const list = own ? (mine ? [mine] : []) : w ? s.p.filter((x) => x.w.toLowerCase() === w.toLowerCase()) : me.lead ? s.p : mine ? [mine] : [];
  need(list.length, 404, "This player is not in this loot split.");
  need(me.lead || (list.length === 1 && list[0] === mine), 403, LEAD);
  const change = list.filter((x) => x.v && !x.pd === !!on);
  need(change.length, 409, on ? "This was paid already." : "This was not paid yet.");
  need(on || me.lead || mine.pb === me.name, 403, "An officer noted that you were paid. Ask them to change it.");
  for (const x of change)
    if (on) Object.assign(x, { pd: now, pb: me.name });
    else delete x.pd, delete x.pb;
  return s;
}
/** A player was paid several splits at once: `ids` and their sum `v` as the officer saw them, so that nothing newer counts as paid. Answers the splits it changed. */
export function settlePlayer(doc, me, { w, ids, v, now }) {
  need(me.lead, 403, LEAD);
  const mine = (s) => s.p.find((x) => !x.pd && x.w.toLowerCase() === w.toLowerCase());
  const list = openSplits(doc).filter((s) => ids.includes(s.id) && mine(s));
  need(list.length, 409, "This player was paid everything already.");
  need(list.reduce((sum, s) => sum + mine(s).v, 0) === v, 409, "This changed in the meantime. Look at the sum again.");
  return list.map((s) => paySplit(doc, me, { id: s.id, w, on: true, now }));
}
export function dropSplit(doc, me, { id }) {
  need(me.lead, 403, LEAD);
  const s = find(doc, id);
  doc.ls = doc.ls.filter((x) => x !== s);
  return s;
}
/** What a request may do, by name. */
export const SPLIT_ACTIONS = { save: saveSplit, pay: paySplit, settle: settlePlayer, drop: dropSplit };

/** What is open for each player over all splits, the most first: [{ w, ids: splits, v }]. */
export function owedByPlayer(doc) {
  const by = new Map();
  for (const s of openSplits(doc))
    for (const x of s.p) {
      if (x.pd) continue;
      const key = x.w.toLowerCase();
      const one = by.get(key) ?? { w: x.w, ids: [], v: 0 };
      one.ids.push(s.id);
      one.v += x.v;
      by.set(key, one);
    }
  return [...by.values()].sort((a, b) => b.v - a.v || a.w.localeCompare(b.w));
}

/** The splits as one member gets them: their own line only. */
export const splitsFor = (list, me) => list.flatMap((s) => {
  const part = partOf(s, me);
  const { m: _, ...rest } = s;
  return part ? [{ ...rest, p: [part], c: s.p.length }] : [];
});
