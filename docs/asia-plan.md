# Asia server: plan and checklist

Work branch: `asia` (from dev). Nothing here goes to main without the owner's OK. Test runs from
this branch read and write the `data-test` branch only (scripts/data-branch.mjs `targetBranch`).

## Facts measured on 2026-12-16

- AODP host `east.albion-online-data.com`, killboard `gameinfo-sgp.albiononline.com`.
- **Daily reset on Asia is 23:00 UTC** (festivities `ExpiresAt` 23:00, event start 11 h before
  Europe's). Europe and America: 10:00 UTC. Everything with a "game day" needs a per-region reset.
- Gold on Asia: ~15,100 silver (EU ~10,100, US ~9,900).
- Price coverage, 270 Black Market craft items, prices younger than 48 h:

  | Server | Black Market | Lymhurst | Martlock | Caerleon | Bridgewatch | Fort Sterling | Thetford |
  |---|---|---|---|---|---|---|---|
  | Europe | 97% | 28% | 24% | 56% | 39% | 26% | 21% |
  | America | 89% | 27% | 11% | 45% | 16% | 29% | 21% |
  | Asia | 66% | 40% | 30% | 33% | 3% | 1% | 9% |

  Asia is usable (BM, Lymhurst, Martlock, Caerleon), but thinner. Bridgewatch, Fort Sterling and
  Thetford barely have data.

## AODP rules (europe.albion-online-data.com/api-docs, read 2026-12-16)

- 100 requests per minute and 300 per 5 minutes, **per IP**.
- Without `Accept-Encoding` gzip/deflate/br/zstd: 1 request per 5 minutes.
- Throttled: HTTP 429 with `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (epoch s).
- Ignoring 429s: 5-minute firewall ban, again for each repeat.
- Combine items and locations in one request; keep the URL under 4096 characters.

### Callers today

| Caller | gzip | User-Agent | Pace | On 429 | Verdict |
|---|---|---|---|---|---|
| api/_lib/aodp.js (site proxy) | yes | yes | CDN + memory cache, shared calls | – | fine |
| api/_lib/marketLive.js (every 30 min) | yes | yes | 100 ids/request, 150 ms gap: ~88 requests in ~35 s per region (~150/min) | waits 30 s × attempt | **over 100/min** |
| refresh-crafting / food-potion / journal | yes | no | 40 ids/request, 250 ms gap; crafting ~350 requests in ~5 min | Retry-After or 1–8 s | **crafting over 300/5 min**; retries too fast |
| materials-prices-by-city.yml (inline) | yes (Node default) | no | 1400 ms | none, writes zeros | slow enough; no 429 handling |
| C# sync (AlbionApiService.cs) | yes | no | ~30–40/min | flat 800 ms, silent | pace ok; **retry ignores RateLimit-Reset** |

Waste: the C# sync asks the Black Market history of each item once per city (history call inside
the city loop in Program.cs), so most history calls are repeats.

### Fix before Asia adds load (own release, on dev, then main)

1. One shared Node AODP client (`scripts/aodp-client.mjs`, used by the scripts, the inline
   workflow code and marketLive.js):
   - limiter per host: at most 80 per minute and 250 per 5 minutes (20% under the limits);
   - always gzip and our User-Agent;
   - on 429: wait until `RateLimit-Reset` (+ a few seconds), never earlier; after 3 429s in a row
     stop the job with an error, keep the old data (no zeros), so we never get banned;
   - pack as many ids per request as fit under ~3,800 characters (fewer requests);
   - count 429s and print them; the health check shows them.
2. C# sync: same rules (honour `RateLimit-Reset`, User-Agent, log 429s), and fetch each item's
   Black Market history once per job instead of once per city.
3. Tests for the limiter (a fake clock) and for the 429 path.
4. Expected times after the fix: market-live ~70 s per region (3 regions ~4 min of the 15 min
   timeout), crafting-results ~7–8 min for EU+US, ~11 min with Asia.
5. Asia uses its own host (`east`) and its own runners; every GitHub runner has its own IP, the
   limiter keeps each job under the limit even if hosts shared one counter.

## Everything that changes for Asia

Full scan: 2026-12-16 (dev e0e19e59). Difficulty: T list/label, L logic, J data job, M migration,
X outside resource.

### Traps

- US is often the `else` branch: `DashboardPage.tsx:199`, `CraftingCalculatorPage.tsx:375`,
  `merge-results-eu.yml:91-97`, `daily-avg-history.yml:29-32`. `results-1.js`/`results-2.js` are US
  only because they have no suffix; `daily-data-sync-1/-2.yml` have no `--api-host` (C# default
  west).
- Asia silently becomes EU: `regionService.ts:33,59,69,78`, `bm-crafter/data/paths.ts:15`,
  `bm-crafter/data/normalizers.ts:19`.
- Server lists that switch Asia on by themselves: `gameinfo.js:5`, `marketLive.js:21-22`
  (LIVE_REGIONS: market-live, ingest, alerts), `aodp.js:16`. Shipping them before the migration
  makes every Asia write fail.
- Data branch chicken-and-egg: once main's `DATA_FILES` lists Asia files, `pull` (prebuild,
  discord-daily) fails until they are on `data`. Put them on `data` first.
- `workflow_dispatch` needs the workflow file on the default branch (main): new Asia workflows
  can only be test-run from `asia` after a stub with the same file name is on main.
- Seven tests use `"asia"` as the invalid region: aodp.test.js:77, discord-interactions.test.js:106,
  guild-api.test.js:14, guild-top.test.js:27, market-live.test.js:188, price-alerts.test.js:22,
  guestMode.test.ts:51.
- `localeCompare` sorts asia before eu: guildApi.js:999, health-check.mjs:545,623,733.
- Premium tools type the region as `string` (city-crafter, city-flipper, enchant-flipper,
  focus-planner, liveData.ts): no compile errors, test by hand.
- gameinfo.js:72 gives only the US killboard 16 s; Singapore is likely slow too.

### UI shared (T/L)
types.ts:1 · regionService.ts · useRegion.ts · RegionPicker.tsx + regionPicker.css:61 (2 columns) ·
RegionSwitch.tsx + regionSwitch.css (2-position thumb) · authService.ts:71,80,105 · guestMode.ts:37 ·
useToolAccount.tsx:25,40,107,235,278,307 (eu↔us flip) · PriceCoverage.tsx:9,31 · coverageData.ts ·
useFestivities.ts · useJournals.ts · LoginPage.tsx:116.

### UI tools (L)
Dashboard (:20,76,199,522,722 avg-history[asia],743,830,867,923,974) · BM Crafter (types, paths,
normalizers, page :88,241,416,452,549,937) · Crafting Calculator (:58,234,375,446 share link
`region=`,755,1436,1602,1650,2186) · Refining (types, page :269,951,1045,1070,1235) · Food/Potion
(types, page :286,310,572,620,1060) · Gold Tracker (two-region compare, "other region" :112,
labels, SEO text, GoldPanels RegionCompare: needs a design for three) · Loot Split :463 · Price
Checker :146 + alerts · City Crafter / Flippers / Focus Planner (test only) · Guild (GuildPage,
BattlePage, GuildStartPage "other server" logic, api.ts:174, ErrorNote, GuildHeader) · Community,
Landing, Legal pages · toolContent.json guides · BanditPing (only if Asia there too).

### API (T/L)
aodp.js HOSTS + error texts · gameinfo.js hosts + timeouts · guildApi.js SERVER maps, killboardDown
flip, getStatus (probes eu/us), mine sort, sync-retry window · marketLive.js HOSTS + texts ·
priceAlerts.js labels · guildDiscord.js labels · discordData.js (name, flag 🌏, colour) ·
discordCommands.js choices + fallback (re-register) · discord/interactions.js roles, channels,
regex · cron.js discord-daily region + new jobs (+ vercel.json crons, cron.test.js).

### Scripts (T)
data-branch.mjs DATA_FILES (+2 results, +10 json) and .gitignore · refresh-crafting-data.mjs ·
refresh-food-potion-data.mjs REGIONS **and the hard-coded line 270** · refresh-journal-prices.mjs ·
package.json scripts · discord-daily.mjs REGIONS, --region, **reset per region (23:00 for Asia)** ·
discord-live.mjs gold channel · health-check.mjs :222,281,291,429,617 + sorting ·
build-craft-bonus-data.mjs · find-off-market-items.mjs · prerender-seo.mjs:139,144.

### C# (J)
Asia sync jobs pass `--api-host https://east.albion-online-data.com/api/v2/stats`.

### Workflows (J/T)
New: data-sync-asia-1, data-sync-asia-2 (~2 h each). Change: daily-avg-history, merge-results-eu
(builds bm-crafter for all regions), crafting-results-prices, materials-prices-by-city,
journal-prices, food-potion-prices, discord-daily (options, env, secrets), discord-live (channel),
health-check (script). Automatic: market-live (+50% time), guild-zvz.

Timing (decided 2026-12-18; the owner left it to Claude): Asia sync 1 at 13:15 UTC, Asia sync 2 at
18:15 UTC. Asia's evening is ~10:00–16:00 UTC; both finish before Asia's day ends at 23:00. They
use their own runners and the east host, so they do not compete with the EU/US syncs. The 08:30
daily-avg-history and the 09:00 merge-results-eu also build the Asia files from the day before,
like EU. The Asia daily post goes out at 23:15 UTC with its own game-day check (reset 23:00).

Gold Tracker (owner, 2026-12-18): Asia is a normal third region. Switching the account/region to
Asia shows Asia data; no special three-region compare design.

### Database (M, owner runs it)
One backward-compatible migration: the 7 checks `region in ('eu','us')` become
`('eu','us','asia')`: guilds, guild_marks, guild_webhooks, guild_regear_paid, guild_regear_fights,
market_live, price_alerts. Previews use the production database: run it before any preview test.

### Discord (X)
Asia role · Asia daily channel + webhook (secret DISCORD_WEBHOOK_ASIA) · var DISCORD_ROLE_ASIA ·
"💰 Gold ASIA" channel · third button on #get-your-role + banner · tools/discord: lib.mjs ROLES,
getyourrole-post.mjs, livesetup.mjs, commands.mjs (re-register).

### Text, SEO, docs
llms.txt:23 · prerender-seo.mjs · Gold Tracker meta · toolContent.json · CLAUDE.md · README ·
CHANGELOG (Unreleased).

## Order

1. AODP safety (shared client, C# fixes, tests) on dev → release to main. Watch one full day.
   DONE 2026-12-17/18 (8c39f00a): every job ran with 0 throttles.
2. Migration (owner) — harmless for EU/US: `supabase/migrations/20261218120000_asia_region.sql`.
3. On `asia`: central region list — DONE: `ui/api/_lib/regions.js` (+ `regions.d.ts` for src/;
   id, name, short, flag, colour, AODP host, killboard host, reset hour). Then every spot above;
   tests; data jobs run from `asia` into `data-test`.
4. Stubs of the new workflow files on main (dispatch only, no schedule) so `asia` can test them.
5. Preview check of every tool on Asia, EU and US unchanged (browser script, row counts).
6. Discord resources (owner + me), tester preview of the Asia daily.
7. Release: copy the Asia files from `data-test` to `data`, then main; watch the first Asia day.

## Launch day (branch `asia`, ready since 2026-12-19)

Done before: UI on `asia` (`ae58dfe0` offers Asia), all 12 Asia files on `data`, Discord role ASIA,
hidden #🌏-asia-daily (webhook secret + role variable set, posts since 2026-12-18) and hidden
"💰 Gold ASIA" (`tools/discord/asiasetup.mjs`, ids in `asia-ids.json`), #get-your-role preview with
the Asia button in #moderator-only.

1. Owner's OK. Merge `asia` into `dev`, `npm test`, `npm run build`, push dev; check the dev preview.
2. Release dev to main (/bmr-release), wait for the production deploy.
3. Live check: picker shows three servers, every tool on Asia/EU/US (rows, no errors), Gold Tracker
   three servers, guild on Asia, `/api/guild/status`, llms.txt and /gold-tracker mention Asia.
4. Discord, in this order, from `tools/discord`: `node asialaunch.mjs go` (opens the two channels),
   `node getyourrole-post.mjs live` (Asia button), `node commands.mjs live` (Asia in /bonus).
   Click the Asia button once with the owner's account to see the role work.
5. Changelog: tester preview, public after the owner's OK (/bmr-discord).
6. Watch: 23:15 UTC Asia daily (public now), next discord-live run renames "💰 Gold ASIA",
   14:00 health check (coverage post with Asia, a missing Asia file now fails).
Open: Asia AODP prices are thin and come and go; pick better sync times after a few days of counts.
