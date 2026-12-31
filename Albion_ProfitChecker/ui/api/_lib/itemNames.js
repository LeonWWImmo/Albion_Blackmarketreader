// The killboard says item numbers, the guild's chests say names: "T6_2H_WARBOW@1" <-> "Master's Warbow|1".
import { createRequire } from "node:module";

// a plain require() with a fixed path, so Vercel's file tracer packs the list into the function
const require = createRequire(import.meta.url);
let byName = null;
let byType = null;
function load() {
  if (byName) return;
  byName = new Map(Object.entries(require("../../public/data/item-names-en.json")));
  byType = new Map([...byName].map(([name, id]) => [id, name]));
}

/** The key an item has in the guild's chests. One without a name keeps its number, still readable for an officer. */
export function itemKey(type) {
  load();
  const [id, step] = String(type).split("@");
  const e = /^[1-4]$/.test(step ?? "") ? step : "0";
  return `${byType.get(id) ?? byType.get(type) ?? id}|${e}`;
}
/** The other way round, for its picture; null for a name nobody knows. */
export function itemType(key) {
  load();
  const [name, step] = key.split("|");
  const id = byName.get(name) ?? (/^T\d_[A-Z0-9_]+$/.test(name) ? name : null);
  return id && (+step && !id.includes("@") ? `${id}@${step}` : id);
}
