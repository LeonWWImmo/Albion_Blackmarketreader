import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import type { Plugin } from "vite";

const PUBLIC = new URL("public/", import.meta.url);
/** the files the data jobs replace, and what the build makes from them (vite.flipper.ts) */
const DAILY = /^(results-.*\.js|.*-(eu|us|asia)\.json|(flipper-)?items\.json)$/;
/** recipes and names, which change only with a game patch: with a version the browser keeps them instead of asking each time */
const STEADY = /^(items-categorized-crafting|recipes-(food|potions)|consumable-ingredients|item-names-en)\.json$/;
let versions: Record<string, string> = {};

/** public/data/versions.json: every daily file and its content's hash (src/shared/data/dataVersion.ts). */
export async function writeVersions() {
  const names = [...(await readdir(PUBLIC)), ...(await readdir(new URL("data/", PUBLIC))).map((name) => `data/${name}`)];
  const daily = names.map((name) => [name, name.replace(/^data\//, "")]).filter(([, file]) => DAILY.test(file) || STEADY.test(file)).map(([name]) => name).sort();
  versions = Object.fromEntries(
    await Promise.all(daily.map(async (name) => [name, createHash("sha256").update(await readFile(new URL(name, PUBLIC))).digest("hex").slice(0, 8)] as const))
  );
  await writeFile(new URL("data/versions.json", PUBLIC), JSON.stringify(versions));
}

/** Puts the list into every page's HTML, which the browser always asks for anew. */
export function dataVersions(): Plugin {
  return {
    name: "data-versions",
    transformIndexHtml: (html) => html.replace("<head>", () => `<head>\n    <script>window.__data=${JSON.stringify(versions)}</script>`)
  };
}
