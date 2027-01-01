// Every page of the sitemap as Google and the AI crawlers get it, without running JavaScript: status, title,
// description, canonical, heading, text, links, pictures for shared links, structured data.
//   E2E_BASE=https://... node scripts/e2e/crawl.mjs   (npm run check does it on the built site)
import { doorKey, LISTED, LIVE, picked, pool, report, untold } from "./site.mjs";

const BASE = process.env.E2E_BASE ?? LIVE;
const AGENT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const get = (url) => fetch(url, { headers: { "User-Agent": AGENT, ...(BASE.endsWith(".vercel.app") && url.startsWith(`${BASE}/`) ? doorKey() : {}) }, redirect: "manual", signal: AbortSignal.timeout(20000) });
const problems = [];
const pages = new Map();

await pool(picked(LISTED).filter((path) => LISTED.includes(path)), 6, async (path) => {
  const bad = (text) => problems.push(`${path}: ${text}`);
  const res = await get(BASE + path);
  const html = await res.text();
  const one = (pattern) => html.match(pattern)?.[1]?.replace(/&amp;/g, "&").trim() ?? "";
  // a page's own text without JavaScript is its <noscript>; the homepage also has its first screen
  const body = one(/<noscript>([\s\S]*?)<\/noscript>/);
  const page = { title: one(/<title>([^<]*)/), description: one(/name="description"\s+content="([^"]*)/), image: one(/property="og:image"\s+content="([^"]*)/) };
  pages.set(path, { ...page, links: [...html.matchAll(/<a [^>]*href="(\/[^"#?]*)/g)].map((match) => match[1]) });
  if (res.status !== 200) return bad(`status ${res.status}`);
  if (!page.title || page.title.length > 65) bad(`title of ${page.title.length} letters`);
  if (!page.description) bad("no description");
  if (one(/rel="canonical"\s+href="([^"]*)/) !== LIVE + path) bad("another page is named as the original (canonical)");
  if (/content="noindex/.test(html)) bad("noindex, but in the sitemap");
  if ((body.match(/<h1/g) ?? []).length !== 1) bad("not one heading (h1) in the text without JavaScript");
  if (body.replace(/<[^>]+>/g, " ").split(/\s+/).length < 60) bad("hardly any text without JavaScript");
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(json);
      if (data["@type"] === "VideoObject") for (const url of [data.contentUrl, data.thumbnailUrl]) pages.get(path).links.push(url.replace(LIVE, ""));
    } catch {
      bad("structured data that cannot be read");
    }
  }
});

for (const key of ["title", "description"]) {
  for (const [text, group] of Map.groupBy([...pages], ([, page]) => page[key])) if (group.length > 1) problems.push(`${group.map(([path]) => path).join(" ")}: same ${key} "${text.slice(0, 60)}"`);
}
const linked = new Set([...pages.values()].flatMap((page) => [...page.links, page.image.replace(LIVE, "")]).filter((url) => url.startsWith("/")));
if (!process.env.PAGES) for (const path of pages.keys()) if (!linked.has(path)) problems.push(`${path}: no page links to it`);
await pool([...linked].filter((path) => !pages.has(path) && !untold(BASE, path)), 8, async (path) => {
  const { status } = await get(BASE + path);
  if (status !== 200) problems.push(`${path}: linked, but answers ${status}`);
});
const lost = await get(`${BASE}/no-such-page`);
if (lost.status !== 404) problems.push(`an address without a page answers ${lost.status}, not 404`);

report(`search engines: ${pages.size} pages, ${linked.size} links`, problems);
