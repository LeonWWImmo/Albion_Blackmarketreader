# Premium launch: done on 2026-12-25

For looking up only, nothing here is to be run again. Before the launch everything stood ready and hidden.

## Premium launch (only after the user said "live schalten")

Everything premium is built and hidden; the launch is these switches, in this order:

1. Vercel env (Production) with `../tools/vercel/env.mjs set NAME <file> production`, values from
   the OneDrive folder `Token/Stripe/`: `STRIPE_SECRET_KEY` = `stripe-live-server`,
   `STRIPE_WEBHOOK_SECRET` = `stripe-live-webhook-secret`, `STRIPE_PRICE_ID` = the live price
   (`price_1Ug6L5RqAJOrSmOsFsocg5Rf`), `PREMIUM_LAUNCHED` = `1`. Remove `STRIPE_TEST_MODE` by hand in
   the Vercel dashboard (env.mjs has no delete).
2. Code: `PREMIUM_OPEN = true` in `src/shared/premium/visible.ts` (the prerender reads it there, too) (shows the premium UI, the Premium
   part of `/legal` and points the city crafting guide at the City Crafter); add `/premium`,
   `/city-crafter`, `/focus-planner` to `public/sitemap.xml`.
3. Release (steps above), then a real purchase and a cancel with the test account.
4. The Impressum on `/legal` needs the operator's real name and address before money is taken.
