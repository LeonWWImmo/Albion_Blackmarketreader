// The item list (items-index.json, 430 KB) column by column, without what a name or an id already says:
// public/data/items.json, a third less on the wire, written by vite.flipper.ts.
import type { ItemRow } from "./items";

export type PackedIndex = {
  ids: string;
  names: string;
  /** a slug only where it is not the name's own */
  slugs: string;
  kinds: [category: string, subcategory: string][];
  kind: string;
  weight: string;
  enchants: (number | string[])[];
  /** 1: craftable, 2: comes in qualities */
  flags: string;
};

/** "Adept's Bag" -> "adepts-bag", as in scripts/build-item-index.mjs. */
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const tierOf = (id: string) => Number(/^T(\d)_/.exec(id)?.[1] ?? 0);

export function packIndex(rows: readonly ItemRow[]): PackedIndex {
  for (const [id, name, , , , tier] of rows) if (name.includes("|") || tier !== tierOf(id)) throw new Error(`itemPack.ts: ${id} does not fit`);
  const kinds = [...new Set(rows.map((row) => `${row[3]}|${row[4]}`))];
  return {
    ids: rows.map((row) => row[0]).join(),
    names: rows.map((row) => row[1]).join("|"),
    slugs: rows.map((row) => (row[2] === slugOf(row[1]) ? "" : row[2])).join(),
    kinds: kinds.map((kind) => kind.split("|") as [string, string]),
    kind: rows.map((row) => kinds.indexOf(`${row[3]}|${row[4]}`)).join(),
    weight: rows.map((row) => row[6]).join(),
    enchants: rows.map((row) => row[7]),
    flags: rows.map((row) => (row[8] ? 1 : 0) + (row[9] ? 2 : 0)).join("")
  };
}

export function unpackIndex(packed: PackedIndex): ItemRow[] {
  const names = packed.names.split("|");
  const slugs = packed.slugs.split(",");
  const kind = packed.kind.split(",");
  const weight = packed.weight.split(",");
  return packed.ids.split(",").map((id, i): ItemRow => {
    const flags = Number(packed.flags[i]);
    const [category, subcategory] = packed.kinds[Number(kind[i])];
    return [id, names[i], slugs[i] || slugOf(names[i]), category, subcategory, tierOf(id), Number(weight[i]), packed.enchants[i], flags & 1 ? 1 : 0, flags & 2 ? 1 : undefined];
  });
}
