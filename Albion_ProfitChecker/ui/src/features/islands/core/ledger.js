// The player's money across every island and character: what they own, how it grew day by day, and what
// came in and went out. Kept in the plan (S.worth, S.moves, S.goal), so it is there on every device.
import { storedIn } from "./calc.js";
import { itemPrice } from "./market.js";
import { P, S, ST, chars, save, ui, withCh } from "./state.js";

const DAYS_MAX = 180;
const MOVES_MAX = 400;
/** The same item in and out of the same chest within this time is one line (or none). */
const TOGETHER_MS = 15 * 60_000;

const sum = (list, of) => list.reduce((n, x) => n + of(x), 0);

/** The silver a character has: as the game said, else what the player typed in. */
export const purse = (c) => c.money?.silver ?? withCh(c.id, () => sum(Object.values(ST), (city) => sum(Object.values(city), (s) => +s.silver || 0)));
/** The items in the chests of one island. */
export const itemsOf = (city) => sum(storedIn(city), (x) => x.items);

/** Every island with chests on it, and every character's silver: { silver, items, all, isles: [{ ch, who, city, v, at }] }. */
export function wealth() {
  const isles = chars().flatMap((c) =>
    withCh(c.id, () =>
      Object.keys(P).flatMap((city) => {
        const chests = storedIn(city).flatMap(({ key }) => ST[city]?.[key]?.chests ?? []);
        const read = chests.flatMap((x) => x.at ?? []);
        return chests.length ? [{ ch: c.id, who: c.n, city, v: itemsOf(city), n: chests.length, at: read.length ? Math.min(...read) : 0 }] : [];
      })
    )
  );
  const silver = sum(chars(), purse);
  const items = sum(isles, (x) => x.v);
  return { silver, items, all: silver + items, isles: isles.sort((a, b) => b.v - a.v) };
}

// ---- day by day

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Notes what the player owns today; the last look of a day counts. `known`: every price is there. */
export function noteWorth(known = true, now = Date.now()) {
  if (ui.visit || ui.trial || !known) return;
  const { silver, items, all } = wealth();
  const days = (S.worth ??= []);
  const today = dayOf(now);
  if (!all && !days.length) return;
  const row = { d: today, s: Math.round(silver), i: Math.round(items) };
  const last = days.at(-1);
  if (last?.d === today) {
    if (last.s === row.s && last.i === row.i) return;
    days[days.length - 1] = row;
  } else days.push(row);
  if (days.length > DAYS_MAX) days.splice(0, days.length - DAYS_MAX);
  save();
}
/** The days of the last `n`, each with a value: a day nobody looked keeps the one before. [{ d, s, i, v }] */
export function worthDays(n, now = Date.now()) {
  const days = S.worth ?? [];
  const from = now - (n - 1) * 86_400_000;
  const out = [];
  let k = -1;
  for (let t = from; dayOf(t) <= dayOf(now) && out.length < n; t += 86_400_000) {
    while (days[k + 1] && days[k + 1].d <= dayOf(t)) k++;
    if (k >= 0) out.push({ d: dayOf(t), s: days[k].s, i: days[k].i, v: days[k].s + days[k].i });
  }
  return out;
}

// ---- in and out

/** What changed between two states of a chest: { "Name|0": 5, ... }, taken out below zero. */
export function difference(before, after) {
  const out = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const n = (after[k] || 0) - (before[k] || 0);
    if (n) out[k] = n;
  }
  return out;
}
/** Books one line: `k` an item ("Name|0") or "silver", `n` how many. `where`: { ch, c: city, h: place, b: chest }. */
export function noteMove(k, n, where, at = Date.now()) {
  if (!n || ui.visit) return;
  const list = (S.moves ??= []);
  const same = list.find((m) => Math.abs(at - m.at) < TOGETHER_MS && m.k === k && ["ch", "c", "h", "b"].every((f) => m[f] === where[f]));
  if (same) {
    same.n += n;
    same.at = Math.max(at, same.at);
    if (!same.n) list.splice(list.indexOf(same), 1);
    else list.sort((a, b) => b.at - a.at);
    return;
  }
  list.unshift({ at, k, n, ...where });
  if (list[1]?.at > at) list.sort((a, b) => b.at - a.at); // a pasted log is older
  if (list.length > MOVES_MAX) list.length = MOVES_MAX;
}
/** The lines, newest first, by day: [{ day, inn, out, rows: [{ at, k, n, v, c, h, b, ch }] }]. */
export function movesByDay(list = S.moves ?? []) {
  const days = [];
  for (const m of list) {
    const day = new Date(m.at).toDateString();
    if (days.at(-1)?.day !== day) days.push({ day, at: m.at, inn: 0, out: 0, rows: [] });
    const v = m.n * (m.k === "silver" ? 1 : (itemPrice(m.k) ?? 0));
    const d = days.at(-1);
    d[v < 0 ? "out" : "inn"] += v;
    d.rows.push({ ...m, v });
  }
  return days;
}
