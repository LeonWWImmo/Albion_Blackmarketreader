import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(file, "utf8");
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

const prerender = read("scripts/prerender-seo.mjs");
const guides = Object.values(JSON.parse(read("src/shared/content/toolContent.json"))).map((entry) => entry.guide);
/** the pages with an HTML file of their own */
const files = ["/", ...all(prerender, /^ {4}path: "([^"]+)"/gm).map((path) => `/${path}`), ...guides.map((guide) => `/guides/${guide.slug}`)];
const sitemap = all(read("public/sitemap.xml"), /<loc>https:\/\/blackmarketreader\.com([^<]*)<\/loc>/g);

/** A source of vercel.json as the pattern Vercel makes of it. */
const sourcePattern = (source) => new RegExp(`^${source.replace(/\/:\w+\*/g, "(?:/.*)?").replace(/:\w+/g, "[^/]+")}$`);

describe("what search engines and AI crawlers find", () => {
  const sources = JSON.parse(read("vercel.json")).rewrites.map((rule) => sourcePattern(rule.source));
  const served = (path) => files.includes(path) || sources.some((source) => source.test(path));

  it("every page of the app has an address that answers; a new page needs its HTML or a rewrite", () => {
    const pages = all(read("src/App.tsx"), /\["(\/[^"]*)", /g);
    expect(pages.length).toBeGreaterThan(25);
    // a guide's address is one of the files: an unknown one is a 404
    const missing = pages.filter((path) => path !== "/guides/:slug").filter((path) => !served(path.replace(/:\w+/g, "x1")));
    expect(missing).toEqual([]);
  });

  it("an address without a page is a 404, not the homepage once more", () => {
    for (const path of ["/nope", "/guides/nope", "/bandit-ping/nope", "/assets/old-abc.js", "/wp-login.php"]) expect(served(path), path).toBe(false);
  });

  it("the sitemap names only pages that have their own HTML, and every guide", () => {
    expect(sitemap.filter((path) => !files.includes(path))).toEqual([]);
    expect(guides.map((guide) => `/guides/${guide.slug}`).filter((path) => !sitemap.includes(path))).toEqual([]);
  });

  it("titles are short enough to be shown whole", () => {
    const titles = [...all(prerender, /^ {4}title: "([^"]+)"/gm), ...guides.map((guide) => guide.title)];
    expect(titles.length).toBeGreaterThan(30);
    expect(titles.filter((title) => title.length > 65)).toEqual([]);
  });

  it("llms.txt and the links without JavaScript know every tool and guide", () => {
    const tools = sitemap.filter((path) => path !== "/" && path !== "/community" && !path.startsWith("/guides"));
    const llms = read("public/llms.txt");
    expect([...tools, ...guides.map((guide) => `/guides/${guide.slug}`)].filter((path) => !new RegExp(`reader\\.com${path}[\\s]`).test(llms))).toEqual([]);
    const home = read("index.html");
    expect(tools.filter((path) => !home.includes(`<a href="${path}">`) || !prerender.includes(`{ href: "${path}", label:`))).toEqual([]);
  });

  it("the picture under a shared link is there, and every tool has its own", () => {
    const sources = ["index.html", "public/sitemap.xml", "api/_lib/itemPage.js", ...readdirSync("src", { recursive: true }).map((file) => `src/${file}`).filter((file) => file.endsWith("Page.tsx"))];
    const named = sources.flatMap((file) => all(read(file), /blackmarketreader\.com(\/picture\/[^"`<]+)/g).concat(all(read(file), /\$\{SITE\}(\/picture\/[^"`<]+)/g))).filter(Boolean);
    expect(named.length).toBeGreaterThan(15);
    expect([...new Set(named)].filter((path) => !existsSync(`public${path}`))).toEqual([]);
    const tools = sitemap.filter((path) => path !== "/" && path !== "/community" && !path.startsWith("/guides"));
    expect(tools.filter((path) => !existsSync(`public/picture/share${path}.jpg`))).toEqual([]);
  });
});
