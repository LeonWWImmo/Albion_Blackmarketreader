-- Reminders of the Islands tool, also with the page closed: a player's own private channel on our
-- Discord (made by the bot with a one-time code from the site), the browsers that get a message
-- (Web Push), and when something on their islands is ready. The job /api/islands/remind-run
-- (Vercel Cron, every 5 minutes) sends what is due. Price alerts go to the same channel for players
-- without a webhook of their own; price_alerts and alert_webhooks stay as they are.
-- Server only (service role): RLS on, no policies. Safe to run twice.

begin;
-- the references to auth.users need a short lock on it: rather give up than make sign-ins wait
set local lock_timeout = '5s';

create table if not exists public.player_channels (
  user_id uuid primary key references auth.users (id) on delete cascade, -- one channel per player
  discord_id text not null unique,                    -- the Discord account it belongs to
  channel_id text not null unique,
  webhook_url text not null,                          -- a secret: never goes to the browser
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.channel_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null
);

create table if not exists public.push_devices (
  endpoint text primary key,                          -- the browser's address at its push service
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists push_devices_user on public.push_devices (user_id);

create table if not exists public.island_reminders (
  user_id uuid not null references auth.users (id) on delete cascade,
  region text not null check (region in ('eu', 'us', 'asia')),
  to_discord boolean not null default true,
  due jsonb not null default '[]'::jsonb,             -- [{ at (ms), city, who, what: [names] }], soonest first
  next_at timestamptz,                                -- when the first of them is due, null without one
  made text not null default '',                      -- "<page>:<number>" of the list: a page's older one never replaces its newer one
  updated_at timestamptz not null default now(),
  primary key (user_id, region)
);

create index if not exists island_reminders_next on public.island_reminders (next_at) where next_at is not null;

alter table public.player_channels enable row level security;
alter table public.channel_codes enable row level security;
alter table public.push_devices enable row level security;
alter table public.island_reminders enable row level security;
revoke all on public.player_channels from anon, authenticated;
revoke all on public.channel_codes from anon, authenticated;
revoke all on public.push_devices from anon, authenticated;
revoke all on public.island_reminders from anon, authenticated;

commit;
