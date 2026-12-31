// The Blackmarket Flipper's item pictures: the game's own PNG of every item in the daily deals as AVIF
// in two sizes, public/itemicons/deals/<id>.avif (96 px) and <id>-l.avif (217 px, as the game sends it).
// They look the same and weigh a tenth to a fifteenth. Runs in the build (npm run build); what it made
// stays in node_modules/.cache, which Vercel keeps from build to build, so a build only fetches items
// that are new in the deals. A picture that is missing is no error: the page then shows the game's PNG.
import { copyFile, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, "node_modules/.cache/flipper-icons-1"); // a new number when the pictures are made differently
const OUT = path.join(ROOT, "public/itemicons/deals");
/** new pictures end here, the next build goes on */
const BUDGET_MS = 240_000;
const AT_ONCE = 8;

const results = (await readdir(path.join(ROOT, "public"))).filter((file) => /^results.*\.js$/.test(file));
const texts = await Promise.all(results.map((file) => readFile(path.join(ROOT, "public", file), "utf8")));
const ids = [...new Set(texts.flatMap((text) => text.match(/T\d_[A-Z0-9_]+(?:@\d)?/g) ?? []))];

await mkdir(CACHE, { recursive: true });
await mkdir(OUT, { recursive: true });
const made = new Set(await readdir(CACHE));
const missing = ids.filter((id) => !made.has(`${id}.avif`) || !made.has(`${id}-l.avif`));

const start = Date.now();
// a build without them is fine, one that fails is not
const sharp = missing.length ? await import("sharp").then((m) => m.default, (error) => console.warn(`flipper icons: no sharp (${error.message})`)) : null;
let failed = 0;
let inARow = 0;
let done = 0;

async function make(id) {
  const response = await fetch(`https://render.albiononline.com/v1/item/${id}.png?size=217`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const png = Buffer.from(await response.arrayBuffer());
  const avif = { quality: 55, effort: 4, tune: "ssim" }; // sharp's own setting since 0.35 ("iq") makes small pictures soft
  const large = await sharp(png).avif(avif).toBuffer();
  const small = await sharp(png).resize(96, 96).avif(avif).toBuffer();
  for (const [name, data] of [[`${id}-l.avif`, large], [`${id}.avif`, small]]) {
    await writeFile(path.join(CACHE, `${name}.part`), data);
    await rename(path.join(CACHE, `${name}.part`), path.join(CACHE, name));
  }
}

const queue = sharp ? [...missing] : [];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    // the game's server is down or refuses: leave it alone
    while (queue.length && inARow < 12 && Date.now() - start < BUDGET_MS) {
      try {
        await make(queue.shift());
        done += 1;
        inARow = 0;
      } catch {
        failed += 1;
        inARow += 1;
      }
    }
  })
);

const ready = new Set(await readdir(CACHE));
const files = ids.flatMap((id) => [`${id}.avif`, `${id}-l.avif`]).filter((file) => ready.has(file));
await Promise.all(files.map((file) => copyFile(path.join(CACHE, file), path.join(OUT, file))));
console.log(`flipper icons: ${files.length / 2} of ${ids.length} items, ${done} new in ${Math.round((Date.now() - start) / 1000)} s${failed ? `, ${failed} failed` : ""}${queue.length ? `, ${queue.length} left for the next build` : ""}`);
