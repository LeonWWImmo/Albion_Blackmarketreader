// When what is ready on a player's islands: every city of every character, put together so that one
// round of planting gives one message, and moved out of the player's quiet hours.
import { cycleH, islandTotals, timerOf } from "./calc.js";
import { CITY_NAMES } from "./data.js";
import { TIMERS, chars, withCh } from "./state.js";

/** What gets ready within this time of the first is told together, once all of it is. */
const TOGETHER_MS = 15 * 60_000;
const MINUTE = 60_000;
/** What nobody harvested is told again this many minutes later. */
const AGAIN_MIN = [30, 60, 120];

/** Moves a time inside the quiet hours (full hours, the browser's time) to their end. */
export function afterQuiet(time, from, to) {
  const d = new Date(time);
  const h = d.getHours();
  if (from === to || !(from > to ? h >= from || h < to : h >= from && h < to)) return time;
  if (from > to && h >= from) d.setDate(d.getDate() + 1);
  return d.setHours(to, 0, 0, 0);
}

/** [{ at, name, img }] -> [{ at, what: ["3x Carrots"], img }], soonest first. */
export function together(list) {
  const groups = [];
  for (const x of [...list].sort((a, b) => a.at - b.at)) {
    const last = groups.at(-1);
    if (last && x.at - last.first <= TOGETHER_MS) {
      last.at = x.at;
      last.names.push(x.name);
    } else groups.push({ first: x.at, at: x.at, names: [x.name], img: x.img });
  }
  return groups.map(({ at, names, img }) => ({ at, img, what: [...new Set(names)].map((n) => ((c) => (c > 1 ? `${c}x ${n}` : n))(names.filter((m) => m === n).length)) }));
}

const count = (list, of) => {
  const groups = new Map();
  for (const x of list) {
    const key = of(x);
    if (!groups.has(key)) groups.set(key, { name: x.name, img: x.img, keys: [], at: 0, h: x.h });
    const g = groups.get(key);
    g.keys.push(x.key);
    g.at = Math.max(g.at, x.at ?? 0);
  }
  return [...groups.values()];
};
/**
 * The spots of one island as a short list, the same thing planted in one round on one line:
 * { ready, running (soonest first), idle (no timer) }, each [{ name, img, keys, at, h }].
 */
export function rounds(spots, now) {
  const timed = spots.filter((x) => x.at).sort((a, b) => a.at - b.at);
  const first = {};
  const round = (x) => {
    if (!(x.at - first[x.name] <= TOGETHER_MS)) first[x.name] = x.at;
    return `${x.name}|${first[x.name]}`;
  };
  return {
    ready: count(timed.filter((x) => x.at <= now), (x) => x.name),
    running: count(timed.filter((x) => x.at > now), round),
    idle: count(spots.filter((x) => !x.at), (x) => x.name)
  };
}

/**
 * Every island with something growing or working on it, for all characters:
 * [{ ch, who, city, spots: [{ key, name, img, h, at }] }]. at: when it is ready, null without a
 * timer; h: the hours it takes. `started`: only islands with a timer.
 */
export function islandTimers(started = false) {
  const now = Date.now();
  const many = chars().length > 1;
  return chars().flatMap((c) =>
    withCh(c.id, () =>
      CITY_NAMES.flatMap((city) => {
        if (started && !Object.keys(TIMERS[city] ?? {}).length) return [];
        const spots = islandTotals(city).rows.flatMap(({ kind, i, name, img }) => {
          const h = cycleH(city, kind, i);
          const t = timerOf(kind, i, city);
          // full minutes, so the same plan always gives the same list
          return h ? [{ key: kind + i, name, img, h, at: t ? Math.ceil((now + t.left - 500) / MINUTE) * MINUTE : null }] : [];
        });
        return spots.length ? [{ ch: c.id, who: many ? c.n : "", city, spots }] : [];
      })
    )
  );
}

/** One message with the ones that repeat it; none of those inside the quiet hours. */
export function repeats(e, quiet) {
  return AGAIN_MIN.map((min, k) => ({ ...e, at: e.at + min * MINUTE, again: k + 1 })).filter((x) => !quiet || afterQuiet(x.at, quiet.from, quiet.to) === x.at);
}

/**
 * Every message still to come: [{ at, city, who, what, img, held, again? }], soonest first. held:
 * moved out of the quiet hours. `quiet`: { from, to } or null; `again`: repeat what nobody harvested;
 * `past`: also those of the last so many ms, as long as nobody harvested.
 */
export function dueList(quiet, again = false, past = 0) {
  const now = Date.now();
  return islandTimers(true)
    .flatMap(({ city, who, spots }) => together(spots.filter((x) => x.at)).map((g) => ({ ...g, city, who })))
    .flatMap((e) => {
      const at = quiet ? afterQuiet(e.at, quiet.from, quiet.to) : e.at;
      const first = { ...e, at, held: at !== e.at };
      return again ? [first, ...repeats(first, quiet)] : [first];
    })
    .filter((e) => e.at > now - past)
    .sort((a, b) => a.at - b.at);
}
