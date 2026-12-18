import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DATA_FILES, PENDING_FILES, checkNames, contentProblem, presentOnBranch } from "./data-branch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = path.resolve(ROOT, "../../.github/workflows");
const workflows = readdirSync(WORKFLOWS)
  .filter((f) => f.endsWith(".yml"))
  .map((file) => ({ file, text: readFileSync(path.join(WORKFLOWS, file), "utf8") }));
const commands = (verb) =>
  workflows.flatMap(({ file, text }) =>
    [...text.matchAll(new RegExp(`data-branch\\.mjs ${verb}(?: "[^"]*")?([^\\n]*)`, "g"))].map((m) => ({ file, files: m[1].trim().split(/\s+/).filter(Boolean) }))
  );

describe("data branch", () => {
  it("keeps every data file out of main (.gitignore)", () => {
    const ignored = readFileSync(path.join(ROOT, ".gitignore"), "utf8")
      .split("\n")
      .filter((l) => l.startsWith("/public/"))
      .map((l) => l.slice("/public/".length));
    expect([...ignored].sort()).toEqual([...DATA_FILES].sort());
  });

  it("has a job that writes every data file, and no job pushes to main", () => {
    const pushed = commands("push").flatMap((c) => c.files);
    expect([...new Set(pushed)].sort()).toEqual([...DATA_FILES].sort());
    // each file has exactly one writer, so two jobs never fight over it
    expect(pushed.length).toBe(new Set(pushed).size);
    for (const { file, text } of workflows) if (file !== "test-two-items.yml") expect(text, file).not.toMatch(/git push/);
  });

  it("loads the data before a job reads it", () => {
    const pulls = commands("pull");
    for (const c of pulls) checkNames(c.files.length ? c.files : DATA_FILES);
    const pulling = new Set(pulls.map((c) => c.file));
    for (const file of ["market-live.yml", "discord-daily.yml", "merge-results.yml", "merge-results-eu.yml", "daily-avg-history.yml"]) expect(pulling, file).toContain(file);
    // the site build pulls first; a failed pull fails the build and the last deploy stays live
    expect(JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts.prebuild).toBe("node scripts/data-branch.mjs pull");
  });

  it("has an Asia sibling of every Europe file, and only those are pending", () => {
    const eu = DATA_FILES.filter((f) => /-eu(-\d)?\.(js|json)$/.test(f));
    expect(eu.length).toBe(12);
    for (const f of eu) expect(DATA_FILES, f).toContain(f.replace("-eu", "-asia"));
    expect([...PENDING_FILES].sort()).toEqual(eu.map((f) => f.replace("-eu", "-asia")).sort());
  });

  it("skips a pending Asia file the branch does not have yet; a missing Europe/America file still fails", () => {
    const onBranch = new Set(DATA_FILES.filter((f) => !f.includes("-asia")));
    // main today: no Asia file on "data" yet, every other file is copied
    expect(presentOnBranch(DATA_FILES, (f) => onBranch.has(f))).toEqual({ files: [...onBranch], skipped: PENDING_FILES });
    // a missing Europe file is not skipped: pull checks it and fails
    onBranch.delete("data/journals-eu.json");
    expect(presentOnBranch(["data/journals-eu.json"], (f) => onBranch.has(f))).toEqual({ files: ["data/journals-eu.json"], skipped: [] });
    // once an Asia file is there (data-test after a test run, or data after the release) it is copied
    onBranch.add("data/journals-asia.json");
    expect(presentOnBranch(["data/journals-asia.json", "data/bm-crafter-asia.json"], (f) => onBranch.has(f))).toEqual({ files: ["data/journals-asia.json"], skipped: ["data/bm-crafter-asia.json"] });
  });

  it("accepts only known data files", () => {
    expect(() => checkNames(["data/journals-eu.json"])).not.toThrow();
    expect(() => checkNames(["data/items-index.json"])).toThrow(/not a data file/);
    expect(() => checkNames(["../../.env"])).toThrow(/not a data file/);
    expect(() => checkNames([])).toThrow(/no files/);
  });

  it("refuses empty or broken files", () => {
    expect(contentProblem("data/journals-eu.json", '{"generatedAt":"2026-12-16","items":[]}')).toBeNull();
    expect(contentProblem("data/journals-eu.json", "")).toBe("is empty");
    expect(contentProblem("data/journals-eu.json", '{"generatedAt":"2026-12-16","items":[')).toBe("is not valid JSON");
    expect(contentProblem("results-1.js", 'window.results = [["Lymhurst","T4_BAG",1,2,3]];')).toBeNull();
    expect(contentProblem("results-1.js", '﻿window.results=[["Lymhurst","T4_BAG"]]')).toBeNull();
    expect(contentProblem("results-1.js", '[["Lymhurst","T4_BAG",1,2,3]]')).toMatch(/window.results/);
    expect(contentProblem("results-1.js", "window.results = [[1,2]")).toBe("is not valid JSON");
  });

  it("is not tracked on main any more", () => {
    const tracked = execFileSync("git", ["ls-files", "public"], { cwd: ROOT, encoding: "utf8" }).split("\n").map((l) => l.replace(/^public\//, ""));
    expect(DATA_FILES.filter((f) => tracked.includes(f))).toEqual([]);
  });

  it("writes run commands that GitHub can parse", () => {
    // a plain `run:` value with ": " in it (e.g. a "chore: ..." message) is invalid YAML and the
    // whole workflow fails to start; such commands need `run: |`
    for (const { file, text } of workflows) {
      const bad = text.split("\n").filter((l) => /^\s+(- )?run: (?![|>])/.test(l) && /: /.test(l.replace(/^\s+(- )?run: /, "")));
      expect(bad, file).toEqual([]);
    }
  });

  const pulled = DATA_FILES.filter((f) => !PENDING_FILES.includes(f) || existsSync(path.join(ROOT, "public", f)));
  it.skipIf(!pulled.every((f) => existsSync(path.join(ROOT, "public", f))))("accepts today's real files (after npm run data:pull)", () => {
    for (const f of pulled) expect(contentProblem(f, readFileSync(path.join(ROOT, "public", f), "utf8")), f).toBeNull();
  });
});

describe("test runs stay off the live data", () => {
  it("only main's GitHub runs, production builds and local use work on the data branch", async () => {
    const { targetBranch } = await import("./data-branch.mjs");
    expect(targetBranch({})).toBe("data");
    expect(targetBranch({ GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/main" })).toBe("data");
    expect(targetBranch({ GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/dev" })).toBe("data-test");
    expect(targetBranch({ GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/asia" })).toBe("data-test");
    expect(targetBranch({ GITHUB_ACTIONS: "true" })).toBe("data-test");
    expect(targetBranch({ VERCEL: "1", VERCEL_ENV: "production" })).toBe("data");
    expect(targetBranch({ VERCEL: "1" })).toBe("data");
    expect(targetBranch({ VERCEL: "1", VERCEL_ENV: "preview" })).toBe("data-test");
  });

  it("the extra deploy hook of merge-results only runs on main", () => {
    const text = readFileSync(path.join(ROOT, "../../.github/workflows/merge-results.yml"), "utf8");
    expect(text).toMatch(/if: github\.ref == 'refs\/heads\/main'/);
  });

  it("the live market job writes the snapshot and checks the alerts only on main", () => {
    const text = readFileSync(path.join(ROOT, "../../.github/workflows/market-live.yml"), "utf8");
    expect(text).toContain("MARKET_DRY: ${{ github.ref != 'refs/heads/main' && '1' || '' }}");
    expect(text).toContain("if: always() && github.ref == 'refs/heads/main'");
  });
});
