-- Who a player is on Discord, for the regears of a guild island: the bot can ping them when their gear lies
-- in the chest, and knows who presses a button in the guild's channel. A player says it once with a code from
-- the site. Server only (service role): RLS on, no policies. Only a new table, safe to run twice.

begin;
set local lock_timeout = '5s';

create table if not exists public.discord_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  discord_id text unique,                             -- null until the code was used
  code text unique,                                   -- works once, until expires_at
  guild_id uuid references public.island_guilds (id) on delete set null, -- the guild whose channel the code opens too
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.discord_links enable row level security;
revoke all on public.discord_links from anon, authenticated;
-- since 2026-10-30 Supabase does not give a new table's rights to the server by itself any more
grant select, insert, update, delete on public.discord_links to service_role;

commit;
notify pgrst, 'reload schema';
