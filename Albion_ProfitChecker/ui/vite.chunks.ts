import type { ManualChunksOption } from "rollup";

/** React and the other packages every page has, with the build's helpers they use: were those in "site", the two files would wait for each other */
const PACKAGE = /[\\/]node_modules[\\/]|commonjs/i;
/** what this many of the pages import goes into a file they share */
const MANY = 14;
/** the pages with little code of their own: they get no code that only the calculators need */
const LIGHT = /LandingPage|features\/dashboard|CommunityPage|LoginPage|Guide|LegalPage/;

/**
 * Which file a module goes into. Left alone, the build makes a file of its own for every small piece two pages
 * share: fifty requests for a tool. So: "react" (changes far less often than the site, players keep it from one
 * release to the next), "site" (every page), "shell" (nearly every page, the light ones too) and "tools" (what
 * the tools have in common). Everything else stays where the build puts it.
 *
 * A page that imports from a collecting index.ts counts as importing all of it: import from the file itself.
 */
export function chunks(): ManualChunksOption {
  const place = new Map<string, string>();
  return (id, { getModuleIds, getModuleInfo }) => {
    if (!place.size) {
      const reach = (from: string) => {
        const seen = new Set<string>();
        const next = [from];
        for (let one; (one = next.pop()); ) {
          if (seen.has(one)) continue;
          seen.add(one);
          next.push(...(getModuleInfo(one)?.importedIds ?? []));
        }
        return seen;
      };
      const all = [...getModuleIds()];
      const app = all.find((one) => /[\\/]src[\\/]App\.tsx$/.test(one));
      if (!app) throw new Error("vite.chunks.ts: src/App.tsx is missing");
      const entries = all.filter((one) => getModuleInfo(one)?.isEntry);
      for (const one of entries.flatMap((entry) => [...reach(entry)])) if (!entries.includes(one)) place.set(one, PACKAGE.test(one) ? "react" : "site");
      const pages = new Map<string, { count: number; light: boolean }>();
      for (const page of getModuleInfo(app)!.dynamicallyImportedIds) {
        const light = LIGHT.test(page.replace(/\\/g, "/"));
        for (const one of reach(page)) {
          const known = pages.get(one);
          pages.set(one, { count: (known?.count ?? 0) + 1, light: light || !!known?.light });
        }
      }
      for (const [one, { count, light }] of pages) if (count >= MANY && !place.has(one) && /[\\/](src|api)[\\/]/.test(one)) place.set(one, light ? "shell" : "tools");
    }
    return place.get(id);
  };
}
