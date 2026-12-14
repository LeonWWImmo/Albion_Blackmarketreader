-- Premium free trial (3 days, card needed), api/_lib/billing.js:
-- 1. trial_cards: one free trial per card. Stripe's card fingerprint (the same for the same card on
--    every account, not the card number) of every card that started a trial. A second account with
--    the same card gets no trial: the webhook ends its trial right away (Stripe charges then).
-- 2. subscriptions.trial_reminded_at: when the "your trial ends tomorrow" mail went out, so the
--    hourly job sends it once.
-- Server only, like public.subscriptions' writes.

create table if not exists public.trial_cards (
  fingerprint text primary key,
  user_id uuid not null,
  subscription_id text not null,
  created_at timestamptz not null default now()
);

alter table public.trial_cards enable row level security;
revoke all on public.trial_cards from anon, authenticated;

alter table public.subscriptions add column if not exists trial_reminded_at timestamptz;
