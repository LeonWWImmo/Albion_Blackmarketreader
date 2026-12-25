import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * `virtual:guide-links`: of toolContent.json (all guide texts, 33 KB gzipped) only what the guide bar
 * at the foot of a tool shows, so the tools do not load every guide.
 */
export function guideLinks(): Plugin {
  const id = "virtual:guide-links";
  const file = fileURLToPath(new URL("src/shared/content/toolContent.json", import.meta.url));
  return {
    name: "guide-links",
    resolveId: (source) => (source === id ? `\0${id}` : null),
    async load(source) {
      if (source !== `\0${id}`) return null;
      this.addWatchFile(file);
      const content: Record<string, { guide: { slug: string; h1: string; description: string } }> = JSON.parse(await readFile(file, "utf8"));
      const links = Object.fromEntries(Object.entries(content).map(([tool, { guide }]) => [tool, { slug: guide.slug, h1: guide.h1, description: guide.description }]));
      return `export default ${JSON.stringify(links)};`;
    }
  };
}
