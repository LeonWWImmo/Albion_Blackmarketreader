# Server: functions, crons, market data, game servers

Read this before you change `api/`, a job, a workflow or anything that asks AODP or the killboard. The hard rules of `CLAUDE.md` apply here, too. Paths are relative to
`Albion_ProfitChecker/ui/`. Keep this file true when something changes.

| Path | What |
|---|---|
| `api/guild.js` → `api/_lib/guildApi.js` | the guild API, one function, `/api/guild/<action>` |
| `api/_lib/guildStore.js` / `guildMemoryStore.js` | Supabase store / in-memory store (tests, `npm run dev`) |
| `api/billing.js` → `api/_lib/billing.js` | premium via Stripe: `/api/billing/webhook`, `status`, `checkout`, `portal` (env `STRIPE_*`); free trial `TRIAL_DAYS` (3, card needed) for accounts that never had a subscription, one per card (`public.trial_cards`, Stripe card fingerprint; the webhook ends a repeat card's trial, so the live key needs Payment Methods read + Subscriptions write), reminder mail a day before the end by the hourly cron `/api/billing/trial-reminders` (`CRON_SECRET`, `RESEND_API_KEY`, `subscriptions.trial_reminded_at`); every purchase, trial, cancellation and failed payment is posted to the private Discord #💎-premium channel as one embed tile each (`saleEvent`, `saleTile`, through the channel webhook `DISCORD_PREMIUM_WEBHOOK`, production only; the bot may not post embeds; channel made by `tools/discord/premiumchannel.mjs`); live since 2026-12-25 (`PREMIUM_LAUNCHED=1`; without it only `PREMIUM_TESTERS`, user ids, can buy or use it); premium features check `hasPremium()` |
| `src/shared/account/accountMail.ts`, `AccountSecurity.tsx`, `src/pages/AccountPage.tsx` | password reset / change and email change: every account panel shows `AccountSecurity`; mail links lead to `/account/password` and `/account/email`; "Forgot password?" on `/login`. Mails go through Supabase's SMTP = Resend (`support@mail.blackmarketreader.com`); the templates are `../../supabase/templates/` (set in Supabase by hand or via the Management API) |
| `src/shared/region/regionStats.ts` → `api/stats.js` | how many use light / dark / city: rides along once a week on the region count (no request of its own), table `look_weeks` (`20270101120000_look_counts.sql`), shown in the weekly Discord stats report |
| `public/data/`, `public/results-*.js` | market data: the files in `DATA_FILES` live on the `data` branch (one commit, replaced on every update), not on main, so the repo does not grow. The data jobs save them with `scripts/data-branch.mjs push` (then the Vercel deploy hook), the build (`prebuild`) and every job that reads them run `pull`; never edit by hand |

## Crons, AODP, game servers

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
