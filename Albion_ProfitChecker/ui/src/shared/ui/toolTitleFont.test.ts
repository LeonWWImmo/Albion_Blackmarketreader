import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { TOOL_TABS } from "./toolTabs";

// index.html loads only the letters of the tools' names (text=); a missing one would show in another typeface.
it("has every letter of the tools' names in the title font", () => {
  const html = readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  const text = decodeURIComponent(html.match(/family=Grenze[^"]*?text=([^&"]+)/)?.[1] ?? "");
  const missing = [...new Set(TOOL_TABS.map((tab) => tab.label).join(""))].filter((c) => c !== " " && !text.includes(c));
  expect(missing).toEqual([]);
});
