# Blackmarket Reader

Free Albion Online tools at https://blackmarketreader.com: React 18 + Vite + TypeScript SPA on Vercel
(Pro plan), Supabase for accounts and the guild data, GitHub Actions for the daily market data.
The user writes German; answer in German, short. Code, comments, commits and UI text are English.

## Hard rules

- **Never push to `main`** unless the user said "auf main pushen" or "auf main releasen" in this
  conversation. Work on `dev`. A hook blocks main pushes; a push the user asked for ends with the
  comment `# user-approved-main`. Earlier approval does not carry over to a later push.
- **Migrations:** the user runs them in the Supabase SQL editor. Write them in `supabase/migrations/`,
  tell the user the file, and do not ship code that needs them before they ran (the Vercel preview
  uses the production database). A new table needs its own `grant ... to service_role`: Supabase gives none by itself since 2026-10-30. Never ask for the service role key. The Supabase MCP is for
  read-only checks; ask before anything else.
- **Test account:** only through the env vars `TEST_EMAIL` / `TEST_PASSWORD`, given inline to the
  command. Never write it into a file or a commit.
- **Discord:** the bot token only through `../tools/discord/lib.mjs` (outside this repo); never print
  it or a webhook URL. Changelog posts go to the private tester channel first; the public post only
  after the user approved it.
- Commits end with the `Co-Authored-By` line the session gives.
- Keep the existing design of a tool when changing it.

## Layout

**Before you change or explain one of these, read its file** (new notes go there, too, not in here):

| Part | File |
|---|---|
| a tool, live or daily prices, premium pages | `docs/tools.md` |
| colours, themes, CSS, header, rail, dialogs, a new tool's icon and tab | `docs/look.md` |
| homepage, guides, a new page or data file, what a page loads, Google and AI search | `docs/pages.md` |
| `api/`, billing, accounts, crons, workflows, market data, AODP, killboard, a game server | `docs/server.md` |
| Islands: `src/features/islands/`, `src/shared/islands/`, `api/islands.js`, `../../reader/` (the Windows program) and in `api/_lib/`: `islands*`, `island*`, `worth.js`, `regear*`, `lootSplits.js`, `splitDo.js`, `guildCards.js`, `guildButtons.js`, `guildChannel.js`, `channelCommands.js`, `discordChannels.js`, `reminders.js`, `webPush.js`, `trophies*` | `docs/islands.md` (hidden behind `ISLANDS_OPEN` until its launch) |

What is easily broken everywhere: no hex colour in a tool's CSS (`--t-…` tokens), never import `authService` or `@shared/index`
into a page that should load fast, daily files only with `fetchData()`, no plain `fetch` to AODP in a job (firewall ban).

| Path | What |
|---|---|
| `Albion_ProfitChecker/ui/` | the web app (everything below is relative to it) |
| `src/features/<tool>/` | one folder per tool: bm-crafter, crafting-calculator, dashboard, food-potion-crafter, gold-tracker, guild, loot-split, price-checker, refining-calculator |
| `src/pages/` | landing, guides, legal, login, community |
| `src/shared/` | account, region switch, theme, item data, SEO, UI pieces (`@shared/...`) |
| `api/` | Vercel functions; shared code in `api/_lib/`, tests in `api/_tests/` |
| `scripts/` | data refresh jobs, prerender, health check; `scripts/e2e/` browser checks |
| `../../supabase/migrations/` | SQL migrations (run by the user) |
| `../../.github/workflows/` | data refresh, Discord changelog, health check |

## Commands (in `Albion_ProfitChecker/ui`)

- `npm run data:pull`: the daily market data from the `data` branch into `public/` (needed for `npm test` and the tools locally; `npm run dev` fetches it when missing).
- **`npm run check`**: everything in one go (about 2.5 min), prints only what is wrong: types, tests, build, then the built site for
  search engines and every page in Chrome (errors, missing files, empty, too wide, headings). `-- quick` types and tests while
  working, `-- site` the last build again, `-- https://…` a preview or the live site. `PAGES=guild,prices` only these.
  Instead of looking at pictures: `COMPARE=https://blackmarketreader.com` says what stands elsewhere than live; only when the
  look really changed `SHOTS=1`: all pages of a width on one picture (`.mobile-shots/`). A check needed twice goes in there.
- `npm test` (vitest, ~1050 tests), `npx tsc --noEmit -p .` (types only), `npm run build`
  (tsc + the flipper's item pictures + vite + prerender of the SEO pages; Vercel runs this, not the tests).
- `npx vite --port 5199 --strictPort`: dev server with the guild API in memory (no database).
- `node scripts/e2e/guild.e2e.mjs` with `E2E_BASE` (default localhost:5199) and the test account
  env vars: every guild tab, guest + signed in, desktop + phone, then the account flows (mark,
  regear tick + marked fight, bank log + split), left as found. `E2E_QUICK=1` for guest/desktop only.
- `graphify` (`ui/CLAUDE.md`) only where it is installed; else Grep.
- `src/features/bm-crafter/hooks/parity.integration.test.ts` checks the daily data (`npm run data:pull`): when it
  fails right after a data refresh it is the market data, not the code.

## Release (only after "auf main releasen")

1. On `dev`: `git fetch && git merge --no-edit origin/main` (main has no bot commits since the data moved to the `data` branch), tests,
   build, push `dev`.
2. `git checkout main && git merge --ff-only dev && git push origin main # user-approved-main`,
   back to `dev`.
3. Wait for the Vercel production deployment (`gh api repos/{owner}/{repo}/deployments?sha=...`),
   then the live check: `E2E_BASE=https://blackmarketreader.com node scripts/e2e/guild.e2e.mjs`.
4. Pages people search for changed: `node scripts/indexnow.mjs [/page ...]` tells Bing (once the release is live).
5. Changelog posts are manual only, never automatic: when the user asks, run the "Discord Changelog"
   workflow with target `tester`, and with target `public` only after the user approved that preview.

## Launches

- **Premium is live** since 2026-12-25 (`PREMIUM_OPEN = true`, `PREMIUM_LAUNCHED=1`). Its switches, for looking up only: `docs/premium-launch.md`.
- **Islands is not**: only after the user said so, steps in `docs/islands.md` under "Islands launch".

## Conventions

- Line endings: `.gitattributes` stores LF; whatever an editor writes is normalized on commit. A
  hook warns before a commit that rewrites whole files.
- `CHANGELOG.md`: player-friendly bullets under `## Unreleased`, no emoji.
- Material Symbols: only the icons in the first line of `src/shared/ui/iconFont.css` are in our own small font
  (`icons.woff2`); a new one: `node scripts/icon-font.mjs add <name>` (`src/shared/ui/iconFont.test.ts` checks). No Google
  Fonts on the site: the CSP does not allow them, and `/legal` does not name them.
  Images: `public/itemicons` are 168 px, a PNG (the source) and the WebP the pages load (`itemIcon()`), crests 256 px; `python scripts/webp-icons.py` makes the missing ones; the picture under a shared link (og:image) is `public/picture/share/<tool>.jpg`, made by `scripts/e2e/share-shots.mjs` (the old preview PNGs are only for changelog banners); Albion render icons take `?size=` (e.g. 160) when shown small.
- Guild data is private per account for now (shared guild-wide data is a later step).
- Albion's cache in front of the killboard sometimes serves pages that are days old (`Age` header):
  `api/_lib/gameinfo.js` asks such a page once more past it. The Americas host gets a 16 s timeout.
- Albion's killboard (gameinfo API) is unofficial and goes down at times (502, timeouts, a whole
  server for hours): the public guild pages say "Albion's API for <server> is down" and offer the
  other server (`down` in the error answer); it is not our bug.
