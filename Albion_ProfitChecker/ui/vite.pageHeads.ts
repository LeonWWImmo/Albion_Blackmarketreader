import { mkdir, writeFile } from "node:fs/promises";
import type { Plugin, Rollup } from "vite";
import { REGIONS } from "./src/shared/region/regions";

/**
 * A page asks for everything it needs at once instead of one after the other (the page's HTML, the site's code,
 * the page's code, its data): the build writes what that is for each page, scripts/prerender-seo.mjs puts it into
 * the page's HTML. A page that is not in the list works as well, only a little later.
 */
type PageNeeds = {
  /** the page's own modules, from src/: their files, with all they import and their styles, are asked for */
  code: string[];
  /** what the page fetches first; {r} is the visitor's server, daily files get their version. Only what every
   *  first look at the page loads for certain: scripts/e2e/preloads.mjs finds one that was asked for in vain */
  data?: string[];
  /** the same, only for guests: a player with premium loads the live prices instead */
  guest?: string[];
  /** its deals come through window.__flipper (deals.ts) */
  deals?: true;
  /** it shows pictures of the game's server at once: the browser says hello to it early */
  pictures?: true;
  /** its styles hold up the first paint: the page's HTML has something to show before the code runs */
  styled?: true;
};

const GOLD = REGIONS.map(({ id }) => `/api/aodp/gold?region=${id}&short=1`);
const JOURNALS = "/data/journals-{r}.json";
const CITY_MATERIALS = "/data/materials-cities-{r}.json";
const CRAFTS = ["/items-categorized-crafting.json", "/data/bm-crafter-{r}.json", CITY_MATERIALS, "/data/artefacts-{r}.json", JOURNALS];
const SHOP = "features/price-checker/";

export const PAGES: Record<string, PageNeeds> = {
  "": { code: ["pages/LandingPage.tsx"], deals: true, styled: true },
  dashboard: { code: ["features/dashboard/DashboardPage.tsx"], deals: true, styled: true },
  "bm-crafter": { code: ["features/bm-crafter/ui/BmCrafterPage.tsx"], data: [...CRAFTS, "/data/materials-{r}.json"] },
  "crafting-calculator": { code: ["features/crafting-calculator/CraftingCalculatorPage.tsx"], data: [...CRAFTS, "/data/crafting-{r}.json"] },
  "refining-calculator": { code: ["features/refining-calculator/ui/RefiningCalculatorPage.tsx"], data: [CITY_MATERIALS] },
  "food-potion-crafter": {
    code: ["features/food-potion-crafter/ui/FoodPotionCrafterPage.tsx"],
    data: ["/data/recipes-food.json", "/data/recipes-potions.json", "/data/consumable-ingredients.json", "/data/consumable-ingredient-prices-{r}.json", "/data/food-prices-{r}.json", "/data/potion-prices-{r}.json"]
  },
  "gold-tracker": { code: ["features/gold-tracker/GoldTrackerPage.tsx"], data: GOLD },
  "loot-split": { code: ["features/loot-split/LootSplitPage.tsx"] },
  prices: { code: [`${SHOP}PriceCheckerPage.tsx`], data: ["/data/items.json"] },
  guild: { code: ["features/guild/GuildStartPage.tsx"] },
  "city-flipper": { code: ["features/city-flipper/CityFlipperPage.tsx", "features/city-flipper/journey/Journey.tsx"], data: ["/data/items.json"], guest: ["/api/market/teaser?region={r}&tool=flips"] },
  "enchant-flipper": { code: ["features/enchant-flipper/EnchantFlipperPage.tsx"], pictures: true, data: ["/data/items.json"], guest: ["/api/market/teaser?region={r}&tool=enchant"] },
  "city-crafter": { code: ["features/city-crafter/CityCrafterPage.tsx"], pictures: true, data: [JOURNALS], guest: ["/api/market/teaser?region={r}"] },
  "focus-planner": { code: ["features/focus-planner/FocusPlannerPage.tsx"], data: [JOURNALS], guest: ["/api/market/teaser?region={r}&tool=focus"] },
  premium: { code: ["pages/PremiumPage.tsx"] },
  community: { code: ["pages/CommunityPage.tsx"], data: GOLD },
  login: { code: ["pages/LoginPage.tsx"] },
  legal: { code: ["pages/LegalPage.tsx"] },
  guides: { code: ["pages/GuidesIndexPage.tsx"] },
  // every page below these, by the name of its own HTML file (prerender-seo.mjs, vercel.json)
  "guides/*": { code: ["pages/GuidePage.tsx"] },
  "prices/*": { code: [`${SHOP}ItemPricePage.tsx`], pictures: true, data: ["/data/items.json"] },
  "guild/*": { code: ["features/guild/GuildPage.tsx"] }
};

// the same server as RegionService: the stored one, else by the clock (likelyRegion() in regionChoice.ts)
const REGION = `let r;try{r=localStorage.getItem("region")}catch{}if(!/^(${REGIONS.map(({ id }) => id).join("|")})$/.test(r)){const h=-new Date().getTimezoneOffset()/60;r=h<=-2?"us":h>=5.5?"asia":"eu"}`;

function dataScript({ data = [], guest = [], deals }: PageNeeds): string {
  if (deals) return `<script>(()=>{${REGION}const f="data/flipper-"+r+".json",v=(window.__data||{})[f];const data=fetch("/"+f+(v?"?v="+v:"")).then(a=>a.json());data.catch(()=>{});window.__flipper={region:r,data}})()</script>`;
  if (!data.length && !guest.length) return "";
  // a link that brings its own server (?region=) loads other files; who may be signed in (openAuth.ts) no preview
  const list = guest.length ? `${JSON.stringify(data)}.concat(Object.keys(localStorage).some(k=>/^sb-.+-auth-token/.test(k))?[]:${JSON.stringify(guest)})` : JSON.stringify(data);
  return `<script>try{(()=>{if(/[?&]region=/.test(location.search))return;${REGION}for(let u of ${list}){u=u.replace("{r}",r);const v=(window.__data||{})[u.slice(1)],l=document.createElement("link");l.rel="preload";l.as="fetch";l.crossOrigin="";l.href=v?u+"?v="+v:u;document.head.append(l)}})()}catch{}</script>`;
}

/** `script` goes to the head's start, `links` to its end: a script behind a style sheet would wait for it. */
function headOf(bundle: Rollup.OutputBundle, page: PageNeeds) {
  const files = Object.values(bundle);
  const font = files.find((file) => file.type === "asset" && file.names.includes("instrument-sans.woff2"));
  if (!font) throw new Error("vite.pageHeads.ts: the site's font is missing in the build");
  const code = new Set<string>();
  const styles = new Set<string>();
  // what a chunk imports first: the order in which the site itself would load the styles
  const walk = (name: string) => {
    const file = bundle[name];
    if (code.has(name) || file?.type !== "chunk") return;
    code.add(name);
    file.imports.forEach(walk);
    file.viteMetadata?.importedCss.forEach((css) => styles.add(css));
  };
  // the entry and what it imports stand in every page's HTML already
  files.forEach((file) => file.type === "chunk" && file.isEntry && walk(file.fileName));
  const [oldCode, oldStyles] = [new Set(code), new Set(styles)];
  for (const module of page.code) {
    const chunk = files.find((file) => file.type === "chunk" && file.moduleIds.some((id) => id.replace(/\\/g, "/").endsWith(`/src/${module}`)));
    if (!chunk) throw new Error(`vite.pageHeads.ts: ${module} is missing in the build`);
    walk(chunk.fileName);
  }
  const style = page.styled ? 'rel="stylesheet"' : 'rel="preload" as="style"';
  const links = [
    ...[...styles].filter((name) => !oldStyles.has(name)).map((name) => `<link ${style} crossorigin href="/${name}">`),
    ...[...code].filter((name) => !oldCode.has(name)).map((name) => `<link rel="modulepreload" crossorigin href="/${name}">`),
    `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${font.fileName}">`,
    ...(page.pictures ? ['<link rel="preconnect" href="https://render.albiononline.com">'] : [])
  ];
  return { script: dataScript(page), links: links.join("\n    ") };
}

export function pageHeads(): Plugin {
  return {
    name: "page-heads",
    apply: "build",
    async writeBundle(_, bundle) {
      const cache = new URL("node_modules/.cache/", import.meta.url);
      await mkdir(cache, { recursive: true });
      await writeFile(new URL("page-heads.json", cache), JSON.stringify(Object.fromEntries(Object.entries(PAGES).map(([path, page]) => [path, headOf(bundle, page)]))));
    }
  };
}
