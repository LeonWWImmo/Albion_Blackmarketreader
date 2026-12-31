import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REGIONS } from "@shared/region/regions";

// first.html is the homepage's first screen, written out: the same words as the page that takes its place.
const read = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");
const words = (html: string) => html.replace(/<!--[\s\S]*?-->|<i\b[^>]*>.*?<\/i>/g, "").match(/>[^<>]*[a-z][^<>]*</gi)!.map((text) => text.slice(1, -1).trim());

describe("the homepage's first screen", () => {
  it("says what the page says", () => {
    const page = read("pages/LandingPage.tsx") + read("shared/ui/SiteBar.tsx") + REGIONS.map(({ name }) => name).join();
    const said = words(read("pages/home/first.html"));
    expect(said).toContain("Profit always.");
    expect(said.filter((text) => !page.includes(text))).toEqual([]);
  });
});
