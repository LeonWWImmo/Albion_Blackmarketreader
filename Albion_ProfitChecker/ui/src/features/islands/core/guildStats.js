// Who put what into the guild's chests and who took it out, from the pasted chest logs. Pure functions on the plan, tested without a browser.

const DAY_MS = 86_400_000;
/** The newest lines of the guild's chest logs that stay. */
export const MOVES_MAX = 600;
/** The same player with the same item at the same chest within this time is one line. */
const TOGETHER_MS = 15 * 60_000;
const NAME_MAX = 24;

/** Notes the lines of a chest log in the guild's plan, the newest first: who, what, how many, which chest. */
export function noteGuildLog(doc, house, chest, rows, now = Date.now()) {
  const list = (doc.mv ??= []);
  for (const r of rows) {
    const line = { at: r.at || now, w: r.who.slice(0, NAME_MAX), k: r.k, n: r.n, h: house, b: chest };
    const same = list.find((m) => Math.abs(line.at - m.at) < TOGETHER_MS && ["w", "k", "h", "b"].every((f) => m[f] === line[f]));
    if (same) {
      same.n += line.n;
      same.at = Math.max(same.at, line.at);
      if (!same.n) list.splice(list.indexOf(same), 1);
    } else list.push(line);
  }
  list.sort((a, b) => b.at - a.at);
  if (list.length > MOVES_MAX) list.length = MOVES_MAX;
}

/** What every player gave and took in the last `days`, in silver at today's prices: name in small letters -> { w, gave, took, at }. */
export function sharesOf(moves, priceOf, days = 30, now = Date.now()) {
  const out = new Map();
  for (const m of moves ?? []) {
    if (m.at < now - days * DAY_MS) continue;
    const id = m.w.toLowerCase();
    const one = out.get(id) ?? { w: m.w, gave: 0, took: 0, at: 0 };
    one[m.n > 0 ? "gave" : "took"] += Math.abs(m.n) * priceOf(m.k);
    one.at = Math.max(one.at, m.at);
    out.set(id, one);
  }
  return out;
}
