import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it("every item icon has the WebP the pages load (python scripts/webp-icons.py makes them)", () => {
  const files = new Set(readdirSync(path.join(process.cwd(), "public", "itemicons")));
  const missing = [...files].filter((name) => name.endsWith(".png") && !files.has(name.replace(/\.png$/, ".webp")));
  expect(missing).toEqual([]);
});
