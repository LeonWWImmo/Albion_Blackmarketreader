// What the browser checks share: the list of all pages, and the built site served the way Vercel does it
// (files, the rules of vercel.json, item pages, then 404.html). /api is only read, from the live site.
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderItemPage } from "../../api/_lib/itemPage.js";

const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIST = path.join(UI, "dist");
export const LIVE = "https://blackmarketreader.com";

const sitemap = readFileSync(path.join(UI, "public", "sitemap.xml"), "utf8");
/** the pages search engines are told about */
export const LISTED = [...sitemap.matchAll(/<loc>https:\/\/blackmarketreader\.com([^<]*)<\/loc>/g)].map((match) => match[1]);
/** every kind of page there is; the last one has no page behind it */
export const PAGES = [...LISTED, "/prices/adepts-bag", "/guild/eu/the-trix", "/login", "/legal", "/account/password", "/bandit-ping", "/nope"];

/** PAGES=guild,prices/adepts-bag takes only these (without the first slash: Git Bash makes a Windows path of it) */
export const picked = (list) => process.env.PAGES?.split(",").map((page) => `/${page.replace(/^.*\/Git\//, "").replace(/^\//, "")}`) ?? list;

const TYPES = {
  html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", json: "application/json", xml: "application/xml", txt: "text/plain; charset=utf-8",
  png: "image/png", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", woff2: "font/woff2", mp4: "video/mp4"
};

const pattern = (source) => new RegExp(`^${source.replace(/\/:\w+\*/g, "(?:/.*)?").replace(/:\w+/g, "[^/]+")}$`);

/** A file of the build, or null; never one outside it. */
function built(pathname) {
  for (const file of [path.resolve(DIST, `.${pathname}`), path.resolve(DIST, `.${pathname}`, "index.html")]) {
    if (file.startsWith(DIST + path.sep) && existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

/** Serves dist/ on this computer only. Returns its address and how to stop it. */
export async function serveDist() {
  const rules = JSON.parse(readFileSync(path.join(UI, "vercel.json"), "utf8"));
  const items = JSON.parse(readFileSync(path.join(DIST, "data", "items-index.json"), "utf8"));
  const itemTemplate = readFileSync(path.join(DIST, "app-prices.html"), "utf8");
  const answer = async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const send = (file, status = 200) => {
      res.writeHead(status, { "Content-Type": TYPES[path.extname(file).slice(1)] ?? "application/octet-stream" });
      res.end(readFileSync(file));
    };
    if (pathname.startsWith("/_vercel/")) return res.writeHead(204).end();
    if (pathname.startsWith("/api/")) {
      // a check never writes to the live site
      if (req.method !== "GET") return res.writeHead(204).end();
      const live = await fetch(LIVE + req.url, { signal: AbortSignal.timeout(20000) });
      res.writeHead(live.status, { "Content-Type": live.headers.get("content-type") ?? "text/plain" });
      return res.end(Buffer.from(await live.arrayBuffer()));
    }
    const file = built(pathname);
    if (file) return send(file);
    const redirect = rules.redirects.find((rule) => decodeURIComponent(rule.source) === pathname);
    if (redirect) return res.writeHead(308, { Location: redirect.destination }).end();
    const item = /^\/prices\/([^/]+)$/.exec(pathname);
    if (item) {
      const page = renderItemPage(itemTemplate, items, item[1]);
      return res.writeHead(page.status, { "Content-Type": TYPES.html }).end(page.html);
    }
    const rewrite = rules.rewrites.find((rule) => !rule.source.startsWith("/api/") && pattern(rule.source).test(pathname));
    return rewrite ? send(path.join(DIST, rewrite.destination)) : send(path.join(DIST, "404.html"), 404);
  };
  const server = http.createServer((req, res) => answer(req, res).catch(() => (res.headersSent ? res.end() : res.writeHead(502).end())));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { base: `http://127.0.0.1:${server.address().port}`, stop: () => server.close() };
}

/** The way into a protected preview (VERCEL_BYPASS, only from the environment). Send it to our own address only. */
export const doorKey = () => (process.env.VERCEL_BYPASS ? { "x-vercel-protection-bypass": process.env.VERCEL_BYPASS } : {});

/** The same for a browser: a cookie of the preview itself, so that no other server a page asks gets the key. */
export async function enter(context, base) {
  if (process.env.VERCEL_BYPASS && new URL(base).hostname.endsWith(".vercel.app")) await context.request.get(base, { headers: { ...doorKey(), "x-vercel-set-bypass-cookie": "true" } });
}

/**
 * Item pages on a preview: its protection shuts out the function that reads the page's own files (503 there, 200 on
 * the live site), so they say nothing there. Checked on the built site and on the live one.
 */
export const untold = (base, path) => base.endsWith(".vercel.app") && /^\/prices\/./.test(path);

/** Runs the work on a list, a few at a time. */
export async function pool(list, size, work) {
  const queue = [...list];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

/** One line per problem, one of totals; the exit code says whether there were any. */
export function report(what, problems) {
  for (const line of problems) console.log(`  ${line}`);
  console.log(`${problems.length ? "BAD " : "ok  "}${what}${problems.length ? `: ${problems.length} problems` : ""}`);
  process.exitCode = problems.length ? 1 : 0;
}
