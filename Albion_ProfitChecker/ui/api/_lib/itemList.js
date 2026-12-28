// The game's item numbers, for our Windows program: a chest in the game's messages only names numbers,
// and these change with every patch. ao-bin-dumps follows the patches within a day.
const SOURCE = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.txt";

/** One line per item in the game's order, "id" or "id\tname"; an enchanted item has the name of the plain one, so it is left out. */
export function parseItemList(text) {
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+):\s*([A-Z0-9_@]+)\s*(?::\s*(.*?))?\s*$/.exec(line);
    if (m) lines[m[1] - 1] = m[3] && !m[2].includes("@") ? `${m[2]}\t${m[3]}` : m[2];
  }
  return Array.from(lines, (x) => x ?? "").join("\n");
}

export async function loadItemList() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`items.txt: HTTP ${res.status}`);
  const list = parseItemList(await res.text());
  if (list.split("\n").length < 5000) throw new Error("items.txt: too short");
  return list;
}
