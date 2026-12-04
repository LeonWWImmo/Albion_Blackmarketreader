// Builds src/features/enchant-flipper/core/enchantCounts.json from the game data dumps in
// ao-data/ao-bin-dumps: how many runes, souls or relics one enchant step of an item takes.
//
// items.json lists, per item, its enchantments with their upgrade resource (.0 -> .1 T*_RUNE,
// .1 -> .2 T*_SOUL, .2 -> .3 T*_RELIC). The count is the same for every step and every tier
// (one-handed 288, two-handed 384, chest and bag 192, head, shoes, off-hand and cape 96), so the
// file keeps one number per item without its tier: { "MAIN_SWORD": 288, ... }.
//
// Run when Albion adds gear:  node scripts/build-enchant-counts.mjs
import fs from "node:fs/promises";
import path from "node:path";

const DUMPS = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master";
const outFile = path.join(process.cwd(), "src", "features", "enchant-flipper", "core", "enchantCounts.json");
/** gear only: potions and food enchant with other counts and other materials */
const GEAR_COUNTS = new Set([96, 192, 288, 384]);

const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);

const response = await fetch(`${DUMPS}/items.json`, { headers: { "User-Agent": "BlackmarketReader/1.0 (+https://blackmarketreader.com)" } });
if (!response.ok) throw new Error(`items.json: HTTP ${response.status}`);
const items = (await response.json()).items;

const counts = {};
for (const list of Object.values(items)) {
  for (const item of asArray(list)) {
    const id = item?.["@uniquename"];
    const tier = Number(id?.match(/^T(\d)_/)?.[1] ?? 0);
    if (tier < 4 || !item.enchantments) continue;
    const steps = asArray(item.enchantments.enchantment)
      .filter((e) => Number(e["@enchantmentlevel"]) >= 1 && Number(e["@enchantmentlevel"]) <= 3)
      .map((e) => Number(asArray(e.upgraderequirements?.upgraderesource)[0]?.["@count"] ?? 0));
    if (steps.length !== 3 || !GEAR_COUNTS.has(steps[0]) || steps.some((n) => n !== steps[0])) continue;
    const name = id.slice(3);
    if (counts[name] && counts[name] !== steps[0]) throw new Error(`${name}: ${counts[name]} and ${steps[0]} on different tiers`);
    counts[name] = steps[0];
  }
}

const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
await fs.writeFile(outFile, `${JSON.stringify(sorted, null, 1)}\n`);
console.log(`${Object.keys(sorted).length} items -> ${path.relative(process.cwd(), outFile)}`);
