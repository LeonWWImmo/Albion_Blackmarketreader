import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// icons.woff2 holds only the Material Symbols the site uses (scripts/icon-font.mjs). An icon missing from it
// shows as its name in plain text, so every icon in the code has to be in its list.
const root = process.cwd();
const css = readFileSync(path.join(root, "src/shared/ui/iconFont.css"), "utf8");
const listed = (css.match(/^\/\* icons: ([a-z0-9_,]+) \*\/$/m)?.[1] ?? "").split(",").filter(Boolean);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function usedIcons(): Set<string> {
  const used = new Set<string>();
  for (const file of sources(path.join(root, "src"))) {
    const text = readFileSync(file, "utf8");
    if (!text.includes("material-symbols-outlined")) continue;
    for (const line of text.split("\n")) {
      if (!line.includes("material-symbols-outlined")) continue;
      // <span className="material-symbols-outlined">name</span>
      for (const m of line.matchAll(/material-symbols-outlined[^>]*>([a-z0-9_]+)</g)) used.add(m[1]);
      // <span className="material-symbols-outlined">{last ? "check" : "arrow_forward"}</span>
      for (const m of line.matchAll(/material-symbols-outlined[^>]*>\{([^}]*)\}/g)) {
        for (const s of m[1].matchAll(/"([a-z0-9_]+)"/g)) used.add(s[1]);
      }
    }
    // names handed in as data, e.g. { label: "Cooking Scanner", icon: "restaurant" }
    for (const m of text.matchAll(/\bicon: "([a-z0-9_]+)"/g)) used.add(m[1]);
  }
  return used;
}

/** The islands build their HTML as text: <span class="ms">name</span>, and the signs of the 3D view as lists. */
function islandIcons(): string[] {
  const dir = path.join(root, "src", "features", "islands");
  const text = ["ui", "engine"].flatMap((sub) => readdirSync(path.join(dir, sub)).map((name) => readFileSync(path.join(dir, sub, name), "utf8"))).join("\n");
  const inHtml = [...text.matchAll(/class="ms[^"]*">([a-z0-9_]+)</g)].map((m) => m[1]);
  const lists = [...text.matchAll(/SIGN = \{[\s\S]*?\};/g)].join("\n");
  const signs = [...lists.matchAll(/: \["([a-z0-9_]+)"/g)].map((m) => m[1]);
  expect(signs.length).toBeGreaterThan(3);
  return [...inHtml, ...signs, "lock", "inventory_2", "swords", "trophy"];
}

describe("Material Symbols subset", () => {
  it("is sorted, as Google Fonts needs", () => {
    expect(listed.length).toBeGreaterThan(0);
    expect(listed).toEqual([...listed].sort());
  });

  it("comes from the site itself: no page waits for Google", () => {
    const html = readFileSync(path.join(root, "index.html"), "utf8");
    const styles = readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"));
    expect(styles.filter((name) => /@import url|fonts\.g/.test(readFileSync(path.join(root, "src", name), "utf8")))).toEqual([]);
    expect(html).not.toContain("fonts.g");
  });

  it("has every icon the code uses", () => {
    const missing = [...usedIcons(), ...islandIcons()].filter((name) => !listed.includes(name));
    expect(missing).toEqual([]);
  }, 30_000); // reads every source file: slow while the other tests use the disk
});
