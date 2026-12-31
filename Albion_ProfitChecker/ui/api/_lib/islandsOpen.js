// Whether Islands is open to everybody: false until its launch ("Islands launch" in docs/islands.md). One place for the
// site (src/shared/islands/visible.ts), the functions (api/islands.js: its two jobs) and the build
// (scripts/prerender-seo.mjs: the Windows program under /download).
export const ISLANDS_OPEN = false;

/** On the live site before the launch: there Islands does nothing by itself. Previews and the dev server have all of it. */
export const islandsAsleep = (env = process.env) => !ISLANDS_OPEN && env.VERCEL_ENV === "production";
