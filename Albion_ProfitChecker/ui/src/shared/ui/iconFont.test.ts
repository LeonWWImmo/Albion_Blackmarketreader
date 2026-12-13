import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// index.html loads only the Material Symbols the app uses (icon_names). An icon missing from that
// list shows as its name in plain text, so every icon in the code has to be in it.
const root = process.cwd();
const html = readFileSync(path.join(root, "index.html"), "utf8");
const listed = (html.match(/Material\+Symbols\+Outlined[^"]*icon_names=([a-z0-9_,]+)/)?.[1] ?? "").split(",").filter(Boolean);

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

describe("Material Symbols subset", () => {
  it("is sorted, as Google Fonts needs", () => {
    expect(listed.length).toBeGreaterThan(0);
    expect(listed).toEqual([...listed].sort());
  });

  it("is the same request in index.html and bmCrafter.css (its @import keeps the CSS order icon sizes rely on)", () => {
    const url = (text: string) => text.match(/https:\/\/fonts\.googleapis\.com\/css2\?family=Material\+Symbols\+Outlined[^"]*/)?.[0];
    const css = readFileSync(path.join(root, "src", "features", "bm-crafter", "ui", "bmCrafter.css"), "utf8");
    expect(url(css)).toBeDefined();
    expect(url(css)).toBe(url(html));
  });

  it("has every icon the code uses", () => {
    const missing = [...usedIcons()].filter((name) => !listed.includes(name));
    expect(missing).toEqual([]);
  });
});
