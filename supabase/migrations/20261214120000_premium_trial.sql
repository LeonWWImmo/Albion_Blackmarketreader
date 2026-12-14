-- Premium free trial (3 days, card needed), api/_lib/billing.js:
-- 1. trial_cards: one free trial per card. "<type>:<id>": Stripe's fingerprint of a card (the same
--    for the same card on every account, not the card number), for Link / PayPal its email. A second
--    account with the same card gets no trial: the webhook ends its trial at once (Stripe charges).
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
