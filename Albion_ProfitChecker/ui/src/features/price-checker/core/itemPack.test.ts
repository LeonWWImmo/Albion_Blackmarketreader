import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { packIndex, unpackIndex } from "./itemPack";
import { toEntry, type ItemRow } from "./items";

it("every item of the list comes back as it was", () => {
  const rows = JSON.parse(readFileSync("public/data/items-index.json", "utf8")) as ItemRow[];
  const back = unpackIndex(JSON.parse(JSON.stringify(packIndex(rows))));
  expect(back.map(toEntry)).toEqual(rows.map(toEntry));
});
