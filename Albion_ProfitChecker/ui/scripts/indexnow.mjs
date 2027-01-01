// Tells Bing (and with it Yandex, Seznam, Naver and the searches built on Bing) which pages are new or changed: IndexNow.
// By hand, after a release that changed pages people search for:
//   node scripts/indexnow.mjs          every page of the sitemap
//   node scripts/indexnow.mjs /prices /guides/...
//   DRY=1 ...                          only says what it would send
// The key is public by design: a file of its name on the site proves that the site is ours.
import { readdirSync, readFileSync } from "node:fs";

const SITE = "https://blackmarketreader.com";
const key = readdirSync("public").map((file) => /^([0-9a-f]{32})\.txt$/.exec(file)?.[1]).find(Boolean);
if (!key) throw new Error("no key file in public/");
const sitemap = [...readFileSync("public/sitemap.xml", "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const picked = process.argv.slice(2).map((path) => SITE + path);
const unknown = picked.filter((url) => !sitemap.includes(url));
if (unknown.length) throw new Error(`not in the sitemap: ${unknown.join(", ")}`);
const urlList = picked.length ? picked : sitemap;

const live = await fetch(`${SITE}/${key}.txt`).then(async (answer) => answer.ok && (await answer.text()).trim() === key);
console.log(`${urlList.length} pages, key ${live ? "online" : "NOT online yet: release first"}`);
if (process.env.DRY) process.exit(0);
if (!live) process.exit(1);
const answer = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/${key}.txt`, urlList })
});
console.log(answer.status, answer.ok ? "taken" : await answer.text()); // 200 taken, 202 taken and the key is still being checked
if (!answer.ok) process.exit(1);
