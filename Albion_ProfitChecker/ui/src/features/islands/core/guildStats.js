// Who put what into the guild's chests and who took it out, from the pasted chest logs; the bank shows it at each item. Pure, tested without a browser.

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
