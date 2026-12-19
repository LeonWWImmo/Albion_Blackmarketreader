// The daily price data (files the GitHub data jobs write, listed in DATA_FILES) lives on its own
// branch "data", not on main. That branch always has exactly one commit: every update replaces it,
// so the repository does not grow by a new copy of every file each day (it did by ~100 MB a month).
//
//   node scripts/data-branch.mjs pull [--if-missing] [file ...]
//       copies the data files from the branch into public/ (all, or the files named). Fails, and
//       copies nothing, when a file is missing or broken: the Vercel build (prebuild) then fails
//       and the last good deployment stays live.
//   node scripts/data-branch.mjs push "<commit message>" <file> [file ...]
//       a data job saves its own files (paths relative to public/) onto the branch. Checks them
//       first, keeps the other jobs' files, retries when another job pushed in between, then
//       starts a production build through VERCEL_DEPLOY_HOOK_URL (required in GitHub Actions).
//       Needs GH_TOKEN in GitHub Actions; locally git's own login is used.
//   node scripts/data-branch.mjs seed
//       creates the branch once from the local files (fails if it exists).
//
// The branch keeps the repository's paths (Albion_ProfitChecker/ui/public/...) and holds a
// vercel.json that turns Vercel deployments off for it.
//
// A new server's files (PENDING_FILES; none now) may be missing on the branch until its first
// data is there: pull skips such a file with a note instead of failing, push skips it when its job
// did not write it. Every other missing file stays an error.
//
// Test runs never touch the live data: a GitHub run started from any branch but main, and a Vercel
// preview build, read and write the branch "data-test" instead (made from "data" on first use),
// and start no site build. Only main's runs, production builds and local use work on "data".
//   node scripts/data-branch.mjs reset-test
//       makes "data-test" a fresh copy of "data" again (for a new round of tests).
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
export const BRANCH = "data";
export const TEST_BRANCH = "data-test";
export const PREFIX = "Albion_ProfitChecker/ui/public";
const DEFAULT_REPO = "LeonWWImmo/Albion_Blackmarketreader";
const BOT = ["-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com"];
const VERCEL_OFF = '{ "git": { "deploymentEnabled": false } }\n';
const HOOK = /^https:\/\/api\.vercel\.com\/v1\/integrations\/deploy\//;

/** Every file a data job writes, relative to public/. Also in .gitignore (a test keeps both equal). */
export const DATA_FILES = [
  "avg-profit-history.json",
  "results-1.js",
  "results-2.js",
  "results-eu-1.js",
  "results-eu-2.js",
  "results-asia-1.js",
  "results-asia-2.js",
  ...["artefacts", "bm-crafter", "consumable-ingredient-prices", "crafting-results", "food-prices", "journals", "materials-cities", "materials", "potion-prices", "raw-materials-cities"].flatMap((name) => [`data/${name}-eu.json`, `data/${name}-us.json`, `data/${name}-asia.json`]),
  "data/bm-crafter-metadata.json"
];

/**
 * Data files that may still be missing on the branch: a new server's, until its first data reached
 * "data" (Asia's were, 2026-12-18 to 2026-12-20). Empty again afterwards, so a missing file fails
 * the build for every server.
 */
export const PENDING_FILES = Object.freeze([]);

/** The wanted files split into those to copy and the pending ones the branch does not have yet. */
export function presentOnBranch(wanted, exists) {
  const skipped = wanted.filter((f) => PENDING_FILES.includes(f) && !exists(f));
  return { files: wanted.filter((f) => !skipped.includes(f)), skipped };
}

/** What is wrong with a data file's content, or null. results-*.js are `window.results = [...]`. */
export function contentProblem(file, text) {
  if (text.trim().length < 20) return "is empty";
  let json = text.replace(/^﻿/, "");
  if (file.endsWith(".js")) {
    if (!/^window\.results\s*=/.test(json)) return "does not start with window.results =";
    json = json.replace(/^window\.results\s*=\s*/, "").replace(/;?\s*$/, "");
  }
  try {
    JSON.parse(json);
  } catch {
    return "is not valid JSON";
  }
  return null;
}

/** Only known data files, no paths outside public/. */
export function checkNames(files) {
  const unknown = files.filter((f) => !DATA_FILES.includes(f));
  if (unknown.length) throw new Error(`not a data file: ${unknown.join(", ")} (see DATA_FILES)`);
  if (!files.length) throw new Error("no files given");
}

/**
 * The branch this run works on: "data" for main's GitHub runs, Vercel production builds and local
 * use; "data-test" for GitHub runs from other branches and for Vercel preview builds.
 */
export function targetBranch(env = process.env) {
  // a build reads the live data unless Vercel says for sure that it is a preview
  if (env.VERCEL) return env.VERCEL_ENV === "preview" ? TEST_BRANCH : BRANCH;
  if (env.GITHUB_ACTIONS) return env.GITHUB_REF === "refs/heads/main" ? BRANCH : TEST_BRANCH;
  return BRANCH;
}

const repo = () =>
  process.env.GITHUB_REPOSITORY ||
  (process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}` : DEFAULT_REPO);
const token = () => process.env.GH_TOKEN || "";
// the token is only ever part of the remote URL; every error text goes through hide()
const remote = (withToken) => `https://${withToken && token() ? `x-access-token:${token()}@` : ""}github.com/${repo()}.git`;
const hide = (text) => (token() ? String(text).split(token()).join("***") : String(text));

function git(args, cwd) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 }).trim();
  } catch (error) {
    throw new Error(hide(`git ${args.find((a, i) => !a.startsWith("-") && args[i - 1] !== "-c") ?? ""} failed: ${(error.stderr || error.message || "").trim()}`));
  }
}

const tempDir = () => mkdtempSync(path.join(os.tmpdir(), "bmr-data-"));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A branch's files into `dir`: git, or GitHub's tarball where git is missing or fails. */
async function download(dir, branch) {
  try {
    // the files exactly as stored (LF), also on Windows with core.autocrlf
    git(["-c", "core.autocrlf=false", "clone", "--quiet", "--depth", "1", "--branch", branch, "--single-branch", remote(false), dir]);
    return git(["log", "-1", "--format=%h %cI"], dir);
  } catch (error) {
    console.log(`git clone did not work (${error.message.split("\n")[0]}), trying the tarball`);
  }
  const res = await fetch(`https://codeload.github.com/${repo()}/tar.gz/refs/heads/${branch}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`tarball of the ${branch} branch: HTTP ${res.status}`);
  const archive = path.join(dir, "..", `${path.basename(dir)}.tar.gz`);
  writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  mkdirSync(dir, { recursive: true });
  // relative path: GNU tar on Windows reads a "C:" path as a remote host
  execFileSync("tar", ["-xzf", path.join("..", path.basename(archive)), "--strip-components=1"], { cwd: dir, stdio: "ignore", timeout: 120000 });
  rmSync(archive, { force: true });
  return "tarball";
}

async function pull(args) {
  const ifMissing = args.includes("--if-missing");
  const files = args.filter((a) => !a.startsWith("--"));
  const wanted = files.length ? files : DATA_FILES;
  checkNames(wanted);
  if (ifMissing && wanted.filter((f) => !PENDING_FILES.includes(f)).every((f) => existsSync(path.join(PUBLIC, f)))) return console.log("data: all files are here already");
  const dir = path.join(tempDir(), "branch");
  let branch = targetBranch();
  try {
    let version;
    try {
      version = await download(dir, branch);
    } catch (error) {
      // a test run before "data-test" exists reads the live data (read only)
      if (branch === BRANCH) throw error;
      console.log(`no ${branch} branch yet, reading ${BRANCH}`);
      rmSync(dir, { recursive: true, force: true });
      branch = BRANCH;
      version = await download(dir, branch);
    }
    const { files: found, skipped } = presentOnBranch(wanted, (f) => existsSync(path.join(dir, PREFIX, f)));
    if (skipped.length) console.log(`data: not on the ${branch} branch yet, skipped: ${skipped.join(", ")}`);
    // check everything first, then copy: a broken branch leaves public/ as it was
    const problems = found.flatMap((f) => {
      const source = path.join(dir, PREFIX, f);
      if (!existsSync(source)) return [`${f} is missing on the ${branch} branch`];
      const problem = contentProblem(f, readFileSync(source, "utf8"));
      return problem ? [`${f} ${problem}`] : [];
    });
    if (problems.length) throw new Error(`data branch not usable:\n  ${problems.join("\n  ")}`);
    for (const f of found) {
      mkdirSync(path.dirname(path.join(PUBLIC, f)), { recursive: true });
      copyFileSync(path.join(dir, PREFIX, f), path.join(PUBLIC, f));
    }
    console.log(`data: ${found.length} files from the ${branch} branch (${version})`);
  } finally {
    rmSync(path.dirname(dir), { recursive: true, force: true });
  }
}

async function deploy() {
  const hook = process.env.VERCEL_DEPLOY_HOOK_URL || "";
  if (!hook) {
    if (process.env.GITHUB_ACTIONS) throw new Error("VERCEL_DEPLOY_HOOK_URL is not set: the data is saved but the site is not rebuilt");
    return console.log("no VERCEL_DEPLOY_HOOK_URL: not starting a site build");
  }
  if (!HOOK.test(hook)) throw new Error("VERCEL_DEPLOY_HOOK_URL is not a Vercel deploy hook URL");
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(hook, { method: "POST", signal: AbortSignal.timeout(30000) }).catch((error) => ({ ok: false, status: error.message }));
    if (res.ok) return console.log("site build started (Vercel deploy hook)");
    console.log(`deploy hook attempt ${attempt}: ${res.status}`);
    await sleep(attempt * 5000);
  }
  throw new Error("the Vercel deploy hook did not answer: the data is saved but the site is not rebuilt");
}

async function push([message, ...named]) {
  if (!message || message.startsWith("-")) throw new Error('push "<commit message>" <file> [file ...]');
  checkNames(named);
  // a pending (new server's) file its job did not write, e.g. no data for it yet: the others are saved
  const written = presentOnBranch(named, (f) => existsSync(path.join(PUBLIC, f)));
  if (written.skipped.length) console.log(`data: not written, skipped: ${written.skipped.join(", ")}`);
  // any other file its job did not write (that region failed): the other regions' fresh files are
  // still saved, then the save fails so the run shows red
  const missing = written.files.filter((f) => !existsSync(path.join(PUBLIC, f)));
  const files = written.files.filter((f) => !missing.includes(f));
  const notWritten = () => {
    if (missing.length) throw new Error(`not written (its region failed), the rest is saved: ${missing.join(", ")}`);
  };
  if (!files.length) {
    notWritten();
    return console.log("data: nothing to save");
  }
  const problems = files.flatMap((f) => {
    const local = path.join(PUBLIC, f);
    const problem = contentProblem(f, readFileSync(local, "utf8"));
    return problem ? [`${f} ${problem}`] : [];
  });
  if (problems.length) throw new Error(`not saving broken data:\n  ${problems.join("\n  ")}`);
  if (process.env.GITHUB_ACTIONS && !token()) throw new Error("GH_TOKEN is not set");
  const branch = targetBranch();
  if (branch !== BRANCH) console.log(`test run: saving to the ${branch} branch, the live data stays as it is`);

  // each attempt starts from a fresh copy of the branch, so another job's files saved in between
  // stay; --force-with-lease refuses when the branch moved since that copy
  for (let attempt = 1; ; attempt++) {
    const base = tempDir();
    const dir = path.join(base, "branch");
    let changed;
    try {
      // "data-test" starts as a copy of "data": then the lease expects that it does not exist yet
      let before = "";
      try {
        git(["clone", "--quiet", "--depth", "1", "--branch", branch, "--single-branch", remote(true), dir]);
        before = git(["rev-parse", "HEAD"], dir);
      } catch (error) {
        if (branch === BRANCH) throw error;
        rmSync(dir, { recursive: true, force: true });
        git(["clone", "--quiet", "--depth", "1", "--branch", BRANCH, "--single-branch", remote(true), dir]);
      }
      for (const f of files) {
        mkdirSync(path.dirname(path.join(dir, PREFIX, f)), { recursive: true });
        copyFileSync(path.join(PUBLIC, f), path.join(dir, PREFIX, f));
      }
      git(["add", "--", ...files.map((f) => `${PREFIX}/${f}`)], dir);
      changed = Boolean(git(["status", "--porcelain"], dir));
      if (changed) {
        // replace the one commit: the branch never grows a history
        git([...BOT, "commit", "--quiet", "--amend", "--reset-author", "-m", message], dir);
        git(["push", "--quiet", `--force-with-lease=refs/heads/${branch}:${before}`, "origin", `HEAD:refs/heads/${branch}`], dir);
      }
    } catch (error) {
      if (attempt === 6) throw error;
      const lines = error.message.split("\n");
      console.log(`attempt ${attempt}: ${lines.find((l) => /rejected|error|fatal|stale/i.test(l))?.trim() ?? lines[0]}; trying again (another job may have saved in between)`);
      await sleep(attempt * 10000);
      continue;
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
    // unchanged after a failed attempt: that push may have gone through after all, so still deploy
    if (!changed && attempt === 1) {
      console.log(`data: ${files.join(", ")} unchanged, nothing to save`);
      return notWritten();
    }
    console.log(`data: ${changed ? "saved" : "already on the branch:"} ${files.join(", ")} (attempt ${attempt})`);
    break;
  }
  // the site is built from "data" only
  if (branch === BRANCH) await deploy();
  else console.log("test run: no site build");
  notWritten();
}

/** "data-test" becomes a copy of "data" (one commit, as "data"). */
async function resetTest() {
  const base = tempDir();
  const dir = path.join(base, "branch");
  try {
    git(["clone", "--quiet", "--depth", "1", "--branch", BRANCH, "--single-branch", remote(true), dir]);
    git(["push", "--quiet", "--force", "origin", `HEAD:refs/heads/${TEST_BRANCH}`], dir);
    console.log(`data: ${TEST_BRANCH} is now a copy of ${BRANCH} (${git(["log", "-1", "--format=%h %cI"], dir)})`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

async function seed() {
  const base = tempDir();
  const dir = path.join(base, "branch");
  // pending files only when they are here
  const files = presentOnBranch(DATA_FILES, (f) => existsSync(path.join(PUBLIC, f))).files;
  try {
    checkNames(DATA_FILES);
    for (const f of files) {
      const problem = contentProblem(f, readFileSync(path.join(PUBLIC, f), "utf8"));
      if (problem) throw new Error(`${f} ${problem}`);
    }
    git(["init", "--quiet", "-b", BRANCH, dir]);
    for (const f of files) {
      mkdirSync(path.dirname(path.join(dir, PREFIX, f)), { recursive: true });
      copyFileSync(path.join(PUBLIC, f), path.join(dir, PREFIX, f));
    }
    writeFileSync(path.join(dir, "Albion_ProfitChecker/ui/vercel.json"), VERCEL_OFF);
    writeFileSync(path.join(dir, "README.md"), "Daily price data of blackmarketreader.com, written by the GitHub data jobs.\nOne commit only, replaced on every update. See Albion_ProfitChecker/ui/scripts/data-branch.mjs on main.\n");
    git(["add", "-A"], dir);
    git([...BOT, "commit", "--quiet", "-m", "chore: daily price data"], dir);
    git(["push", "--quiet", remote(true), `HEAD:refs/heads/${BRANCH}`], dir);
    console.log(`data: ${BRANCH} branch created with ${files.length} files`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  const run = { pull, push, seed, "reset-test": resetTest }[command];
  if (!run) {
    console.error("usage: data-branch.mjs pull [--if-missing] [file ...] | push <message> <file ...> | reset-test | seed");
    process.exit(2);
  }
  run(args).catch((error) => {
    console.error(`data-branch ${command}: ${hide(error.message)}`);
    process.exit(1);
  });
}
