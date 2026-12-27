// When what is ready on a player's islands: every city of every character, put together so that one
// round of planting gives one message, and moved out of the player's quiet hours.
import { islandTotals, timerOf } from "./calc.js";
import { CITY_NAMES } from "./data.js";
import { S, TIMERS, chars, ui, withCh } from "./state.js";

/** What gets ready within this time of the first is told together, once all of it is. */
const TOGETHER_MS = 15 * 60_000;
const MINUTE = 60_000;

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

/** Everything still to come: [{ at, city, who, what, img, held }], soonest first; held: moved out of the quiet hours. `quiet`: { from, to } or null. */
export function dueList(quiet) {
  const now = Date.now();
  const many = chars().length > 1;
  const all = chars().flatMap((c) =>
    withCh(c.id, () =>
      CITY_NAMES.flatMap((city) => {
        if (!Object.keys(TIMERS[city] ?? {}).length) return [];
        const spots = islandTotals(city).rows.flatMap(({ kind, i, name, img }) => {
          const t = timerOf(kind, i, city);
          // without the hours looked ahead; full minutes, so the same plan always gives the same list
          return t ? [{ at: Math.ceil((now + t.left + ui.lapse * 3600e3 - 500) / MINUTE) * MINUTE, name, img }] : [];
        });
        return together(spots).map((g) => ({ ...g, city, who: many ? c.n : "" }));
      })
    )
  );
  return all
    .map((e) => {
      const at = quiet ? afterQuiet(e.at, quiet.from, quiet.to) : e.at;
      return { ...e, at, held: at !== e.at };
    })
    .filter((e) => e.at > now)
    .sort((a, b) => a.at - b.at);
}
