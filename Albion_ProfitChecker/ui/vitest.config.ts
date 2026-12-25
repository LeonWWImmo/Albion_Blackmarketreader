import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guideLinks } from "./vite.guideLinks";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [guideLinks()],
  resolve: {
    alias: {
      "@shared": path.resolve(rootDir, "src/shared")
    }
  },
  test: {
    environment: "node",
    // api/ holds the Vercel functions' shared code (plain JS, see api/_lib), scripts/ the CI jobs
    include: ["src/**/*.test.ts", "api/**/*.test.js", "scripts/**/*.test.mjs"]
  }
});
