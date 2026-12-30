// The search of the bank: chests by name or number, houses, banks and islands to open, and items. Somebody
// with a hundred chests types "chest 23", "kiste 23" or only "23".

const CHEST = /^(chests?|kisten?|truhen?|box|boxes|tabs?)$/;
const BANK = /^(banks?|banken)$/;
/** At most so many of each kind. */
const MAX = { chests: 6, places: 4, items: 5 };

/** How well a word fits a name: 0 exactly (a number: that very number), 1 how a word starts, 2 somewhere inside, null not at all. */
function fits(word, name) {
  const parts = name.split(/[^\p{L}\p{N}]+/u);
  if (/^\d+$/.test(word)) {
    const numbers = name.match(/\d+/g) ?? [];
    return numbers.some((n) => +n === +word) ? 0 : numbers.some((n) => n.startsWith(word)) ? 1 : null;
  }
  return parts.includes(word) ? 0 : parts.some((p) => p.startsWith(word)) ? 1 : name.includes(word) ? 2 : null;
}
/** The names in order of what counts most; a word found only in a later one weighs a little more. Null when a word is in none. */
function score(words, names) {
  let sum = 0;
  for (const w of words) {
    const at = names.map((n, i) => [fits(w, n.toLowerCase()), i]).filter(([f]) => f !== null).map(([f, i]) => f + i * 3);
    if (!at.length) return null;
    sum += Math.min(...at);
  }
  return sum;
}
/** Whether an item shows up in the list below the search: by its name and tier, or by where it lies. `where`: names of its chests and houses. */
export function fitsItem(text, name, where) {
  const words = text.toLowerCase().split(/\s+/).filter((w) => w && !CHEST.test(w));
  return score(words, [name, ...where]) !== null;
}
const best = (list, max) => ({ list: list.sort((a, b) => a.by - b.by).slice(0, max), more: Math.max(0, list.length - max) });

/**
 * isles: the islands of the bank ({ name, city, houses: [{ key, raw, chests: [{ raw }] }] }), items: what lies in them, the
 * most valuable first ({ raw, id }). Answers { chests, places, items }, each { list, more }: chests { h, c }, places { x, h? }, items { x }.
 */
export function findInBank(isles, items, text) {
  const all = text.toLowerCase().split(/\s+/).filter(Boolean);
  const onlyChests = all.some((w) => CHEST.test(w));
  const words = all.filter((w) => !CHEST.test(w));
  const chests = [];
  const places = [];
  if (all.length)
    for (const x of isles) {
      const isle = `${x.city} ${x.raw ?? ""}`;
      if (!onlyChests && isles.length > 1) {
        const by = score(words, [isle]);
        if (by !== null) places.push({ x, by });
      }
      for (const h of x.houses) {
        if (!onlyChests && (h.key === "bank" || h.chests.length)) {
          const name = score(words, [h.raw]);
          const by = score(words, [h.raw, isle]);
          // the island alone does not list all of its houses, but "bank martlock" finds the bank there
          if (by !== null && (name !== null || words.some((w) => fits(w, h.raw.toLowerCase()) !== null || (h.key === "bank" && BANK.test(w))))) places.push({ x, h, by: by + 0.5 });
        }
        for (const c of h.chests) {
          const by = score(words, [c.raw, h.raw, isle]);
          // somewhere in the name of the chest, unless only chests were asked for
          if (by !== null && (onlyChests || words.some((w) => fits(w, c.raw.toLowerCase()) !== null))) chests.push({ h, c, by });
        }
      }
    }
  const found = [];
  if (words.length && !onlyChests)
    for (const [i, x] of items.entries()) {
      const by = /^\d+$/.test(words.join("")) ? null : score(words, [x.raw, /^T\d/.exec(x.id)?.[0] ?? ""]);
      if (by !== null) found.push({ x, by: by + i / 1e4 });
    }
  return { chests: best(chests, MAX.chests), places: best(places, MAX.places), items: best(found, MAX.items) };
}
