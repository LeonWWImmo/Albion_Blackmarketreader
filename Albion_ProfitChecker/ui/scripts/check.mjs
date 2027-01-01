// One command for all checks; says only what is wrong, and one line per step.
//   npm run check                 types, tests, build, then the built site: search engines, every page, what it loads
//   npm run check -- quick        types and tests (while working)
//   npm run check -- site         the site built last, without building it again
//   npm run check -- https://…    a preview (VERCEL_BYPASS, given inline) or the live site
// The settings of scripts/e2e/pages.mjs work here too: PAGES=guild, COMPARE=https://blackmarketreader.com, SHOTS=1.
import { spawn } from "node:child_process";
import { picked, serveDist } from "./e2e/site.mjs";

const what = process.argv[2] ?? "all";
if (!/^(all|quick|site|https?:\/\/.+)$/.test(what)) {
  console.error('npm run check -- quick | site | https://…');
  process.exit(2);
}
let failed = 0;

/** Runs one step in the background; its words only when it failed, or when it has something to tell. */
const step = (name, command, { env = {}, tell } = {}) =>
  new Promise((resolve) => {
    const start = Date.now();
    let out = "";
    const child = spawn(command, { shell: true, env: { ...process.env, NO_COLOR: "1", ...env } });
    child.stdout.on("data", (data) => (out += data));
    child.stderr.on("data", (data) => (out += data));
    child.on("close", (code) => {
      if (code) failed += 1;
      console.log(`${code ? "BAD " : "ok  "}${name} (${Math.round((Date.now() - start) / 1000)} s)`);
      const lines = out.split("\n").filter((line) => line.trim());
      const shown = code ? lines.filter((line) => !/^\s*(✓|ok {2}|prerendered |dist\/)/.test(line)).slice(-40) : tell ? lines.filter((line) => tell.test(line)) : [];
      for (const line of shown) console.log(`    ${line.slice(0, 260)}`);
      resolve(code === 0);
    });
  });

let built = true;
if (what === "all" || what === "quick") {
  // the market data first: the tests and the build read the same files
  await step("market data", "node scripts/data-branch.mjs pull");
  const tests = step("tests", "npx vitest run --reporter=dot", { tell: /^\s+Tests / });
  const types = what === "quick" ? step("types", "npx tsc --noEmit -p .") : step("types and build", "npm run build --ignore-scripts");
  [, built] = await Promise.all([tests, types]);
}
if (what !== "quick" && built) {
  const site = /^http/.test(what) ? { base: what.replace(/\/$/, ""), stop() {} } : await serveDist();
  const env = { E2E_BASE: site.base, E2E_CHANNEL: process.env.E2E_CHANNEL ?? "chrome" };
  await Promise.all([
    step("search engines and AI", "node scripts/e2e/crawl.mjs", { env }),
    step("every page", "node scripts/e2e/pages.mjs", { env, tell: /moved|stands|sheet|other than/ })
  ]);
  // alone: it looks at what Chrome says about timing
  await step("what the pages load", "node scripts/e2e/preloads.mjs", { env: process.env.PAGES ? { ...env, PATHS: picked([]).join(",") } : env });
  site.stop();
  if (site.base.endsWith(".vercel.app")) console.log("not checked: item pages (a preview's protection shuts out their function)");
}
console.log(failed ? `${failed} of the checks failed` : "ALL GOOD");
process.exit(failed ? 1 : 0);
