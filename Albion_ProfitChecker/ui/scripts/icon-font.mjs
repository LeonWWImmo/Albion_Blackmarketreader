// The icon font (src/shared/ui/icons.woff2, Material Symbols, Apache 2.0) with only the icons the site uses, so no
// page waits for Google. A new icon: node scripts/icon-font.mjs add <name> [<name> ...]; without arguments it makes
// the file again. The names stand in the first line of iconFont.css, src/shared/ui/iconFont.test.ts checks them.
import { readFile, writeFile } from "node:fs/promises";

const CSS = new URL("../src/shared/ui/iconFont.css", import.meta.url);
const FONT = new URL("../src/shared/ui/icons.woff2", import.meta.url);
/** Google answers a browser of today with one woff2 */
const AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const css = (await readFile(CSS, "utf8")).replace(/\r\n/g, "\n");
const LINE = /^\/\* icons: ([a-z0-9_,]+) \*\/$/m;
const listed = css.match(LINE)?.[1].split(",");
if (!listed) throw new Error("iconFont.css: the line with the icons' names is missing");
const [word, ...added] = process.argv.slice(2);
if (word && (word !== "add" || !added.length || added.some((name) => !/^[a-z0-9_]+$/.test(name)))) throw new Error("use: node scripts/icon-font.mjs add <name> ...");
const names = [...new Set([...listed, ...added])].sort();

const ask = async (url) => {
  const res = await fetch(url, { headers: { "User-Agent": AGENT } });
  if (!res.ok) throw new Error(`${res.status} for ${url.slice(0, 80)}: is every name a Material Symbol?`);
  return res;
};
const sheet = await (await ask(`https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght@100..700&icon_names=${names.join(",")}`)).text();
const file = sheet.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('woff2'\)/)?.[1];
if (!file) throw new Error("Google sent no woff2");
const font = Buffer.from(await (await ask(file)).arrayBuffer());
if (font.toString("latin1", 0, 4) !== "wOF2") throw new Error("this is no woff2");
await writeFile(FONT, font);
await writeFile(CSS, css.replace(LINE, `/* icons: ${names.join(",")} */`));
console.log(`${names.length} icons, ${(font.length / 1024).toFixed(1)} KB`);
