// Small AVIF copies of our own pictures, made in the build from the files beside them:
//   public/itemicons/<id>.png       -> public/itemicons/s/<id>.avif     (96 px, 3 KB instead of 7: lists)
//   public/picture/guides/<n>.webp  -> public/picture/guides/s/<n>.avif (800 px, a third: the page; the zoom opens the large one)
// What it made stays in node_modules/.cache, which Vercel keeps from build to build. A missing one is no
// error: the page then shows the larger file (the onError handlers in src/shared/assets/assets.ts).
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, "node_modules/.cache/small-pictures");
const JOBS = [
  { from: "itemicons", match: /\.png$/, to: "itemicons/s", width: 96, quality: 50 },
  { from: "picture/guides", match: /\.webp$/, to: "picture/guides/s", width: 800, quality: 55 }
];

const sharp = await import("sharp").then((m) => m.default, (error) => console.warn(`small pictures: no sharp (${error.message})`));
await mkdir(CACHE, { recursive: true });
const made = new Set(await readdir(CACHE));
const start = Date.now();
let fresh = 0;
let all = 0;
for (const { from, match, to, width, quality } of sharp ? JOBS : []) {
  const out = path.join(ROOT, "public", to);
  await mkdir(out, { recursive: true });
  const queue = (await readdir(path.join(ROOT, "public", from))).filter((name) => match.test(name));
  all += queue.length;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let name; (name = queue.shift()); ) {
        const source = await readFile(path.join(ROOT, "public", from, name));
        const key = `${createHash("sha256").update(source).update(`${width} ${quality}`).digest("hex").slice(0, 20)}.avif`;
        if (!made.has(key)) {
          // tune: sharp's own setting since 0.35 ("iq") makes small pictures soft
          await writeFile(path.join(CACHE, key), await sharp(source).resize({ width, withoutEnlargement: true }).avif({ quality, effort: 4, tune: "ssim" }).toBuffer());
          fresh += 1;
        }
        await copyFile(path.join(CACHE, key), path.join(out, name.replace(match, ".avif")));
      }
    })
  );
}
console.log(`small pictures: ${all}, ${fresh} new in ${Math.round((Date.now() - start) / 1000)} s`);
