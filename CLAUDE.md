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
  uses the production database). Never ask for the service role key. The Supabase MCP is for
  read-only checks; ask before anything else.
- **Test account:** only through the env vars `TEST_EMAIL` / `TEST_PASSWORD`, given inline to the
  command. Never write it into a file or a commit.
- **Discord:** the bot token only through `../tools/discord/lib.mjs` (outside this repo); never print
  it or a webhook URL. Changelog posts go to the private tester channel first; the public post only
  after the user approved it.
- Commits end with the `Co-Authored-By` line the session gives.
- Keep the existing design of a tool when changing it.

## Layout

| Path | What |
|---|---|
| `Albion_ProfitChecker/ui/` | the web app (everything below is relative to it) |
| `src/features/<tool>/` | one folder per tool: bm-crafter, crafting-calculator, dashboard, food-potion-crafter, gold-tracker, guild, loot-split, price-checker, refining-calculator |
| `src/pages/` | landing, guides, legal, login, community |
| `src/shared/` | account, region switch, theme, item data, SEO, UI pieces (`@shared/...`) |
| `src/shared/content/toolContent.json` | all guide texts (guide pages are prerendered from it) |
| `api/` | Vercel functions; shared code in `api/_lib/`, tests in `api/_tests/` |
| `api/guild.js` → `api/_lib/guildApi.js` | the guild API, one function, `/api/guild/<action>` |
| `api/_lib/guildStore.js` / `guildMemoryStore.js` | Supabase store / in-memory store (tests, `npm run dev`) |
| `api/billing.js` → `api/_lib/billing.js` | premium via Stripe: `/api/billing/webhook`, `status`, `checkout`, `portal` (env `STRIPE_*`); free trial `TRIAL_DAYS` (3, card needed) for accounts that never had a subscription, one per card (`public.trial_cards`, Stripe card fingerprint; the webhook ends a repeat card's trial, so the live key needs Payment Methods read + Subscriptions write), reminder mail a day before the end by the hourly cron `/api/billing/trial-reminders` (`CRON_SECRET`, `RESEND_API_KEY`, `subscriptions.trial_reminded_at`); every purchase, trial, cancellation and failed payment is posted to the private Discord #💎-premium channel as one embed tile each (`saleEvent`, `saleTile`, through the channel webhook `DISCORD_PREMIUM_WEBHOOK`, production only; the bot may not post embeds; channel made by `tools/discord/premiumchannel.mjs`); before the launch only `PREMIUM_TESTERS` (user ids) can buy or use it, `PREMIUM_LAUNCHED=1` opens it; premium features check `hasPremium()` |
| `api/market.js` → `api/_lib/marketLive.js`, `src/shared/live/` | live market (premium): snapshot of all dashboard items in 8 markets every 30 min (gear listed above Normal also keeps each quality's cheapest sell order: cells of 9 numbers) (job `scripts/market-live.mjs` → `/api/market/ingest` → table `market_live`), `/api/market/live` for premium players only; the City Flipper computes the flips (`city-flipper/core/flips.ts`). AODP has no order quantities |
| `src/features/city-crafter/` | City Crafter (premium, `/city-crafter`): craft and sell in one city, materials from there, the cheapest city or a picked one; prices Live / Live + daily / Daily (`core/books.ts`), journals on by default, ranked by profit a day. Without premium: `/api/market/teaser` (public, CDN cached) = Lymhurst's top 3 worked out on the server (`api/_lib/cityTeaser.js`, a JS copy of `core/cityCraft.ts` kept equal by `api/_tests/city-teaser.test.js`), nothing more reaches the browser |
| `src/features/focus-planner/` | Focus Planner (premium, `/focus-planner`): crafts with focus ranked by silver per focus point, a day's plan for the player's focus, specs shared with the Crafting Calculator (`useCraftingSpecs`); journals on by default; sells at the quality odds of the player's specs or one picked quality (`city-crafter/core/quality.ts`, quality points in `specs/data.ts` `computeQualityBonus`; mechanics from Albion Free Market's write-up) |
| `src/features/dashboard/` | Blackmarket Flipper (`/dashboard`): `deals.ts` the numbers (filters, order, the silver in the pot = profit times pieces sold a day, an item of several cities once), `DealBoard.tsx` the page: the cities as tabs (`CityTabs`), the list (`DealTable.tsx`) and the details of the line in hand beside it (`DealSide.tsx`: own prices, tax, pieces, the other cities, bought); hover shows, a click holds, arrows and Escape; up to 1180px the details are a sheet. `FlipperBar.tsx` order, tiers, the Filters button and the average profit, one line on every desktop width (container queries in `flipper.css`; phones: a sheet) (opened: `MarketPanel.tsx`, loaded then, as is `AccountPanel.tsx`). **It loads as little as it can, keep it so**: the build packs the daily files into `public/data/flipper-<region>.json` (`pack.ts`, `vite.flipper.ts`; unpacked in `deals.ts`), the pictures are the items without their frame (`public/itemicons/cut/`, one per kind of item, AVIF; a missing one falls back to the build's small ones, `scripts/flipper-icons.mjs` → `public/itemicons/deals/`, then to the game's) and `/dashboard` has its own HTML that asks for code, data and the font at once (`scripts/prerender-seo.mjs`); the sign-in code only loads where a sign-in is stored. Import from the file, not from `@shared/index`. `dashboard.css` is only the page's frame |
| `src/features/city-flipper/journey/` | the City Flipper as an island on the sea: `Journey.tsx` the page, `island.js` the 3D map (three, its own chunk; it stands still, the user wants no movement with the mouse), `FlipTable.tsx` the list, the two cities with `CityPick` |
| `src/features/islands/` | Islands (`/islands`, free, `noindex` so far): plain JS modules in a React frame (`IslandsPage.tsx` → `index.js` `openIslands`). `core/` plan, prices, maths, sync; `ui/` HTML strings whose `data-click` etc. only reach functions registered with `register()` (`ui/actions.js`; player text always through `esc()` / `q()`); `engine/` the 3D island (three, its own chunk; the sky, the sea and the hours' colours are shaders (`sky.js`, `WATER_FRAG`, `SKIES` in `light.js`), nothing to download; still parts of a model go through `bake()`, one draw call instead of dozens); `maps/` the real island maps, loaded per city. Its tabs, "Connect game", reminders and settings sit in the site's header (`BAR` in `ui/shell.js`, `.isl-bar`), outside `#islands`; battle trophies (`ui/hall.js`) and the bank (`ui/bank.js`, also the guild's) are pages of their own over the island (`openStage(…, { full: true })`, the 3D view rests), and so is the ranking (`ui/ranking.js`, leagues by what somebody owns), each with a rendered still of a room on top (`furnish()` / `changeStill()` in `ui/stage.js`, `public/picture/islands/`: AVIF, WebP and a `-fire` layer that flickers; `vault0`-`vault5` by wealth; made with Blender from CC0 models of Poly Haven, no 3D in the browser; what stands on it is placed in % of the picture). The bank below its picture is one list of everything on every island (`ui/bank.js`: filters, sorting, pictures, an item up close with its cities and movements; the user wants no other tabs there); `core/ledger.js` keeps the wealth day by day `S.worth` and the movements `S.moves`; the ranking below its picture is one list in one column with filters, a click opens a player's history (`ui/curve.js` draws every line day by day, also the kill fame in the hall); `ui/today.js` is the to-do list, `openRoute()` in `core/places.js` the way past chests that were never opened or not for 5 days; houses look like their tier in the game (`engine/houses.js`, `LOOK`; T2 and T5 are sure, the others after stills of videos); the header has no background and lies over the map (`--head` is its height). All CSS sits under `#islands`. The plan lives in localStorage and, signed in, on the server. "Fill with test" marks its spots with `demo` (`ui/demo.js`, the button in the middle of the map); the first facts from the game replace them |
| `api/_lib/worth.js`, `src/features/islands/core/bankSearch.js`, `core/avatar.js`, `core/guildStats.js`, `engine/mini.js`, `ui/guildHall.js` | Islands, the newer parts. What an item is worth: `worthOf()` (one file for browser and functions; the cheapest offer, for rarely offered things like mounts what they really sold for (`/api/aodp/sales`), else the best bid), `src` says which one and the bank shows it; a player's own price (`S.px`) counts in their bank only, never in the ranking. `bankSearch.js` finds chests, houses, cities and items for the bank's search field. Avatars: Albion gives out no pictures, only the names in the killboard's kills; `avatar.js` shows each by the closest item in a coloured ring (`island_fighters.avatar`, `ring`: `20261231120000_island_avatars.sql`; without the columns everybody has a plain one). `mini.js` builds small islands with what stands on them (neighbours and the sea map). The guild hall (`openGuildHall()`, the board on the guild's island): full sets ready against the number wanted (`sets[].want`), shopping list, regears, members, and who put in or took out what (`doc.mv`, written by `noteGuildLog()` from pasted chest logs, newest 600; described in `/legal`). A new field of the guild's plan also goes into `cleanGuildDoc()` (`api/_lib/islandPlan.js`), else the server drops it |
| `api/islands.js` → `api/_lib/islandsApi.js` | `/api/islands/<action>`: plan sync, ranking by what is stored (items in the chests at market prices + silver, the one read in the game if there is one, else the one typed in; worked out on the server, `storedValue.js`; what was built does not count), visits, guild islands with versioned saves (409 = merge and retry); a player's plan is saved with the time of the one it was made from (`base`, 409 = the player picks), signed kill trophies; stores `islandsStore.js` / `islandsMemoryStore.js` (`npm run dev`); tables in `20261224120000_islands.sql`. Prices: `/api/aodp/island` |
| `api/_lib/reminders.js`, `discordChannels.js`, `webPush.js`, `src/features/islands/ui/remind.js`, `ui/alarm.js`, `core/due.js`, `public/sw.js` | Islands reminders (the bell: timers of every island, messages; `ui/alarm.js` is the card and chime on the open page): the browser works out when what is ready and sends the list, with repeats for what nobody harvested (`/api/islands/remind-save`), Vercel Cron `/api/islands/remind-run` (every 5 minutes, `CRON_SECRET`) sends what is due to browsers (Web Push, `VAPID_PRIVATE_KEY`) and to the player's private channel on our Discord (made by the bot with a one-time code from the site; `/invite`, `/uninvite`, `/close`; pings through the channel's webhook). Price alerts go to a player's own webhook first, else to that channel. `LOBBY` (the channel with the button, hidden; `../tools/discord/channelsetup.mjs open` shows it and the commands to everyone) and `CHANNELS_LIVE` in `api/_lib/discordChannels.js` open it to players, before that only to administrators and `PREMIUM_TESTERS`. Tables in `20261228120000_reminders.sql`; in memory with `npm run dev` (`DEV_CHANNEL=1` plays the Discord part) |
| `api/_lib/guildChannel.js`, `src/features/islands/ui/guildChannel.js` | the private Discord channel of a guild island (`/api/islands/channel*`): the leader makes it with a one-time code, the guild gets in with the channel's own code (both go into the form behind "Enter a guild code" in the `LOBBY`, `useCode()` in `discordChannels.js`), leaders and officers post regears there and renew the code. Who is in it only Discord knows (rights per member); `/uninvite` shuts somebody out for good (a deny, so the code does not work for them). Deleting the guild island deletes the channel first. Tables in `20261229120000_guild_channels.sql` |
| `api/_lib/trophies.js`, `trophiesStore.js`, `src/features/islands/core/trophies.js`, `ui/hall.js`, `ui/who.js`, `engine/hall.js` | Battle trophies of Islands: a player links a character by name (`who.js`: asked once on the first visit, optional; `/api/islands/fighter-find` looks on all three killboards, the player picks the server by guild and fame, the site switches to it). The Windows program can confirm it (`verified_at`: the name matches the code sent from the player's own island, `shortCode()`; no proof against a forged message); a confirmed link takes a character over from an account that did not confirm it, a confirmed one only once its player was away for 14 days (`HELD_MS`; before that by hand: delete the row in `island_fighters`). Its 24 best kills come from Albion's killboard (`/players/<id>/topkills`), asked at most every 10 minutes while the player is here (every minute until it answered once), else once a day by the cron `/api/islands/kills-run`; ranking `kills-top` (public, CDN cached). Tables in `20261228130000_battle_trophies.sql`; in memory with `npm run dev`. The same cron notes everybody's total and place of the day (`note_island_days()`, table `island_days`), every look at the killboard the character's whole kill fame (`island_fame_days`): `20261230120000_islands_history.sql`; without these tables the histories are just empty (`rowsOrNone()`) |
| `../../reader/`, `src/features/islands/core/reader.js`, `ui/live.js`, `ui/stage.js` | Blackmarketreader.com for Windows (once called Island Reader; players only see the new name): a small program (C# 5, `build.ps1` with Windows' own compiler → `public/download/blackmarketreader.exe`; rebuild and commit the exe after a change; `build.ps1 -Test` and `node check.mjs`, then `out\reader-test.exe --shoot <folder>` pictures its window, `--show` runs it without the game) that listens to the game's messages about the player's own island and hands facts to the page over `ws://127.0.0.1:47655` (only our origins, `Pages` in `PageServer.cs`, for now with localhost 5199/5173/4173 for testing: take those out before Islands goes live; the first message is `app` with its `Version` and whether it still has to ask the player, then `ok` or `no`). `ui/live.js` is the guide with the five steps; it also follows the browser's own question (Chrome and Edge ask before a page may reach a program on the PC, permission `loopback-network`, only once the program runs, never on localhost): asked, closed, blocked, with the way out. `ui/demo.js` has the arrow at "Connect game", shown until something real stands on an island. While a demo, somebody else's island or another server is on screen the scan goes on behind it and is written into the plan afterwards (`held()`, `whenFree()` in `ui/live.js`, `kept` in `core/reader.js`). Every program players get: one more in `Version` and `VersionName` (`Program.cs`), commit exe and `version.json` together; a version the page needs: also `OLDEST` in `ui/live.js`. The game repeats messages until they are acknowledged: `Again()` in `Photon.cs` drops the copies, else a late copy of "change zone" looks like leaving. `node check.mjs` plays made-up recordings through the test build; `Notes.cs` writes `last-run.txt` (kinds of messages, never content) to find out why something was not read. What it reads is written down for players in `/legal#reader`: keep that true. `core/reader.js` turns the facts into the plan (`reader.test.ts`). Silver and gold (`money`, program version 4) stay with the character (`S.chars[].money`), shown in the bank only; it counts in the ranking's total, but others never see it by itself, nor do visitors (`publicPlan`). "Start with Albion" (`Autostart.cs`): a scheduled task starts a copy in Program Files with `--quiet`, which listens to nothing until a program named Albion... runs. It updates itself (`Update.cs`) from `/download/version.json`, signed with a key that is in no repo (`BMR_READER_KEY` names its file for `build.ps1`; the user's token folder). It never sends to the game, reads no memory and passes on nothing about other players: keep it so (`build.ps1` looks up every function the finished exe calls and refuses one that could; widen its list only with a reason). After a game update that renumbers the messages it says "Albion was updated": the numbers are at the top of `Island.cs`, current ones in the Statistics Analysis Tool's `EventCodes.cs` / `OperationCodes.cs`, server addresses in `Capture.cs`. `build.ps1 -Test` builds one that plays a recording; recordings hold private data and stay out of the repo. `/api/islands/items` = the game's item numbers |
| `src/shared/data/dataVersion.ts`, `vite.dataVersions.ts` | newer daily prices without a second reload: every daily file has a version (content hash) in the page's HTML (`window.__data`) and in `/data/versions.json`; load one only with `fetchData()` and take `useDataVersion(path)` as a dependency of the effect. A page left open looks at the list when the player comes back (after 5 min) or every 15 min in view and loads only what changed. Asked for with `?v=` a file stays in the browser for a week (`vercel.json`) |
| `api/_lib/dailyFill.js`, `dailyPrices.js` | "Live + daily", the default of every premium tool and of all four free previews: `fillSnapshot()` fills a snapshot's gaps (missing or older than 24 h) with the daily files, and what those do not cover (Black Market, runes, souls, relics) with the 7-day average. One file for browser and functions; a daily price's time ends in .5 (`isDailyAt`), so it stays marked through all the maths. The functions bundle the daily files (`dailyPrices.js`, a new server goes in there); `dailyAt` in the teaser's answer says they were found |
| `src/shared/live/` | live prices in the free tools (premium; crafting, BM crafter, refining, food / potion, and the Blackmarket Flipper: `dashboard/liveDeals.ts`, before tax like its daily deals, 30% and up unless the player types less): Daily / Live / Live + fill from the same snapshot (it also covers the crafting items, materials, artefacts, journals); every merged price keeps its source, marked with `data-src="live"\|"daily"` (dot drawn by CSS) |
| `src/shared/theme/paper.css`, `theme.ts`, `ThemePicker.tsx` | the look of every tool: light, dark or the city colours (`<html data-theme>`, kept in `bmr-theme`, until picked as the system has it; `index.html` sets it before the first paint). **Every colour of a tool is one of the `--t-…` tokens of `paper.css`**, meanings as `oklch(var(--tl) c h)` (writing) or `oklch(var(--tf) c h)` (area): no hex in a tool's CSS. Picked = ink ground, fields = `--t-field`, lists with one thin line, no boxes in boxes, no glow. Islands and the pages around the tools (landing, premium, guides, login, legal, community) have their own look (`hasOwnLook()`, the same list in `index.html`) |
| `src/shared/paper/` | what the tools share: the list beside its details (`side.css`, `.pp`), `CityTabs`, `CityPick` (choose a city), `Horizon` (the cities as a landscape with a number each; City Crafter, Focus Planner), `kit.tsx` (`CutOut`, `crestImage`, `CityMark`). The calculators keep their own layout, only the dress is shared; `src/shared/ui/MoreFilters.tsx` hides the rare settings behind a word |
| `src/shared/theme/cityColors.css`, `useRailCity.ts` | one colour (hue) per city; with the city look the page wears the city a tool has picked (`useRailCity(city)`, sets `data-city` on `<body>`), else the account's crest (`data-faction`). A new tool with a city calls it |
| `src/shared/ui/ToolRail.tsx`, `toolTabs.ts`, `toolIcons.tsx`, `ToolTitle.tsx`, `ToolSearch.tsx` | the side rail with every tool (from 769px; phones: `MobileNavBurger`). `App.tsx` renders it once beside the routes, the page keeps `--rail-w` free. A new tool goes into `TOOL_TABS` (rail and phone menu) and gets an icon in `toolIcons.tsx`. Links away from the dashboard load the page fresh, because `dashboard.css` styles bare class names. Every tool's header (`toolNav.css`, the dashboard and phones included) is title, search, prices' age, region, account: the search is `ToolSearch` on the tool's own list, else `ItemSearch` (opens the Price Checker; not on phones). `toolTabs.ts` and the rail are in the main chunk: import `premium/visible`, not `premium/premium` (brings the sign-in code) |
| `src/shared/ui/InfoTip.tsx` | the small "i" with a short explanation (hover, focus, tap; stays on screen) next to settings and columns that are not obvious, in every tool; the City Crafter / Focus Planner texts are `INFO` in `city-crafter/kit.tsx` |
| `src/shared/premium/`, `src/pages/PremiumPage.tsx` | premium status, account-panel section, `/premium` page (per feature a picture and a clip of the real tool, `public/picture/premium/`, `public/video/premium/`, made by `scripts/e2e/record-premium-demos.mjs`); all hidden until launch (`PREMIUM_OPEN`, preview: `localStorage["bmr-premium-preview"]="1"`). New premium UI goes behind `premiumVisible()`; keep `/premium` out of the sitemap until launch |
| `src/shared/account/accountMail.ts`, `AccountSecurity.tsx`, `src/pages/AccountPage.tsx` | password reset / change and email change: every account panel shows `AccountSecurity`; mail links lead to `/account/password` and `/account/email`; "Forgot password?" on `/login`. Mails go through Supabase's SMTP = Resend (`support@mail.blackmarketreader.com`); the templates are `../../supabase/templates/` (set in Supabase by hand or via the Management API) |
| `scripts/` | data refresh jobs, prerender, health check; `scripts/e2e/` browser checks |
| `public/data/`, `public/results-*.js` | market data: the files in `DATA_FILES` live on the `data` branch (one commit, replaced on every update), not on main, so the repo does not grow. The data jobs save them with `scripts/data-branch.mjs push` (then the Vercel deploy hook), the build (`prebuild`) and every job that reads them run `pull`; never edit by hand |
| `../../supabase/migrations/` | SQL migrations (run by the user) |
| `../../.github/workflows/` | data refresh, Discord changelog, health check |

Crons (`ui/vercel.json`, production only, times in UTC): guild sync + Discord reports (03:30 UTC),
and every scheduled GitHub workflow: `/api/cron/<job>` (`ui/api/cron.js`, list `JOBS`) starts it by
workflow_dispatch on `main`, because GitHub's own schedule runs hours late. The workflows have no
`schedule:` of their own (except `discord-daily.yml`, a guarded fallback); a new scheduled job goes
into `JOBS` and `vercel.json` (`api/_tests/cron.test.js` checks both).
`guild-zvz.yml` (every 30 min): `/api/guild/zvz` posts the ZvZ reports
of Guild Pro (premium), `/api/guild/pro-fights` keeps the fights of guilds Guild Pro players marked
(table `guild_fights`, 95 days, for attendance over 30/90 days), and from 05:00 UTC `/api/guild/sync-retry`
re-runs the daily sync for guilds it missed (the Americas killboard is slow at 03:30 UTC); authorized with `ACTIONS_CRON_SECRET`
(same value in Vercel and GitHub). Guild Pro also marks up to 5 guilds per server; the oldest mark is
the main one (Discord and ZvZ report).
`db-backup.yml` (Sunday 03:00 UTC): encrypted dump of the database as a 90-day artifact (secrets
`SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`; restore steps in the file).
`market-live.yml` (:07 and :37): the live market snapshot, same secret; the volume when the stored
one is older than 6 hours (the ingest answer says its age). From another branch it only prints (no snapshot, no alerts).
The same job then runs `/api/market/alerts-run`: price alerts (premium, `api/_lib/priceAlerts.js`).
**AODP rules** (100 requests/min and 300/5 min per IP, gzip, a 429 ignored = 5-min firewall ban): every data
job asks AODP through `ui/api/_lib/aodpClient.js` (C# sync: `Services/AodpGate.cs`): at most 80/min and
250/5 min, waits until `RateLimit-Reset` after a 429, stops after 3 in a row (the job fails; that
region writes nothing, regions finished before it are saved). A throttled run leaves the GitHub
warning "AODP throttled", shown by the health check
(`AODP_WORKFLOWS` in `scripts/health-check.mjs`: a new AODP workflow goes there). Never call AODP with a
plain `fetch` in a job; the site's own proxy (`api/_lib/aodp.js`) caches and never retries.
**Servers**: `ui/api/_lib/regions.js` is the only list (eu, us, asia: names, AODP and killboard hosts,
daily reset hour; Asia resets at 23:00 UTC). Data jobs run for every region; `offered` decides what
players see (site texts, bot choices). Asia: data since 2026-12-18, offered since its release
(`docs/asia-plan.md`). Asia syncs 13:15 and 18:15 UTC, its Discord daily 23:15 UTC in #🌏-asia-daily.
A new server's files go in `PENDING_FILES` (`scripts/data-branch.mjs`: a missing one is skipped, not an
error) until its first data is on the branch; the list is empty now. Discord ids of a server:
`DISCORD` in `api/discord/interactions.js` (role, daily channel), `CHANNELS.gold` in `scripts/discord-live.mjs`.

## Commands (in `Albion_ProfitChecker/ui`)

- `npm run data:pull`: the daily market data from the `data` branch into `public/` (needed for `npm test` and the tools locally; `npm run dev` fetches it when missing).
- `npm test` (vitest, ~420 tests), `npx tsc --noEmit -p .` (types only), `npm run build`
  (tsc + the flipper's item pictures + vite + prerender of the SEO pages; Vercel runs this, not the tests).
- `npx vite --port 5199 --strictPort`: dev server with the guild API in memory (no database).
- `node scripts/e2e/guild.e2e.mjs` with `E2E_BASE` (default localhost:5199) and the test account
  env vars: every guild tab, guest + signed in, desktop + phone, then the account flows (mark,
  regear tick + marked fight, bank log + split), left as found. `E2E_QUICK=1` for guest/desktop only.
- `graphify query "<question>"` before reading code broadly (see `ui/CLAUDE.md`); the graph updates
  itself after edits (hook).
- `src/features/bm-crafter/hooks/parity.integration.test.ts` checks the daily data (`npm run data:pull`): when it
  fails right after a data refresh it is the market data, not the code.

## Release (only after "auf main releasen")

1. On `dev`: `git fetch && git merge --no-edit origin/main` (main has no bot commits since the data moved to the `data` branch), tests,
   build, push `dev`.
2. `git checkout main && git merge --ff-only dev && git push origin main # user-approved-main`,
   back to `dev`.
3. Wait for the Vercel production deployment (`gh api repos/{owner}/{repo}/deployments?sha=...`),
   then the live check: `E2E_BASE=https://blackmarketreader.com node scripts/e2e/guild.e2e.mjs`.
4. Changelog posts are manual only, never automatic: when the user asks, run the "Discord Changelog"
   workflow with target `tester`, and with target `public` only after the user approved that preview.

## Premium launch (only after the user said "live schalten")

Everything premium is built and hidden; the launch is these switches, in this order:

1. Vercel env (Production) with `../tools/vercel/env.mjs set NAME <file> production`, values from
   the OneDrive folder `Token/Stripe/`: `STRIPE_SECRET_KEY` = `stripe-live-server`,
   `STRIPE_WEBHOOK_SECRET` = `stripe-live-webhook-secret`, `STRIPE_PRICE_ID` = the live price
   (`price_1Ug6L5RqAJOrSmOsFsocg5Rf`), `PREMIUM_LAUNCHED` = `1`. Remove `STRIPE_TEST_MODE` by hand in
   the Vercel dashboard (env.mjs has no delete).
2. Code: `PREMIUM_OPEN = true` in `src/shared/premium/premium.ts` (shows the premium UI, the Premium
   part of `/legal` and points the city crafting guide at the City Crafter); add `/premium`,
   `/city-crafter`, `/focus-planner` to `public/sitemap.xml`.
3. Release (steps above), then a real purchase and a cancel with the test account.
4. The Impressum on `/legal` needs the operator's real name and address before money is taken.

## Conventions

- Line endings: `.gitattributes` stores LF; whatever an editor writes is normalized on commit. A
  hook warns before a commit that rewrites whole files.
- `CHANGELOG.md`: player-friendly bullets under `## Unreleased`, no emoji.
- Material Symbols: only the icons in `icon_names` load (`index.html` and the same URL in
  `bmCrafter.css`, sorted); a new icon goes into both (`src/shared/ui/iconFont.test.ts` checks).
  Images: `public/itemicons` are 168 px, a PNG (the source) and the WebP the pages load (`itemIcon()`), crests 256 px, big screenshots get a `.webp`
  and a `-800.webp` beside the PNG (PNG stays for og:image); `python scripts/webp-icons.py` makes the missing ones; Albion render icons take `?size=` (e.g. 160) when shown small.
- Guild data is private per account for now (shared guild-wide data is a later step).
- Albion's cache in front of the killboard sometimes serves pages that are days old (`Age` header):
  `api/_lib/gameinfo.js` asks such a page once more past it. The Americas host gets a 16 s timeout.
- Albion's killboard (gameinfo API) is unofficial and goes down at times (502, timeouts, a whole
  server for hours): the public guild pages say "Albion's API for <server> is down" and offer the
  other server (`down` in the error answer); it is not our bug.
