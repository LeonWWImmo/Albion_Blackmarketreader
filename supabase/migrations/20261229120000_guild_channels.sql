-- A guild island's private channel on our Discord: its leader makes it with a one-time code from the
-- site, everybody else comes in with the channel's own code. Who is in it is kept by Discord alone.
-- Server only (service role): RLS on, no policies. Only new tables, safe to run twice.

begin;
set local lock_timeout = '5s';

create table if not exists public.guild_channels (
  guild_id uuid primary key references public.island_guilds (id) on delete cascade, -- one channel per guild island
  owner_discord text not null,                        -- the Discord account that made it: /invite, /uninvite, /close
  channel_id text not null unique,
  webhook_url text not null,                          -- a secret: never goes to the browser
  name text not null,
  code text not null unique,                          -- lets people in until a new one is made
  created_at timestamptz not null default now()
);

create table if not exists public.guild_channel_codes (
  guild_id uuid primary key references public.island_guilds (id) on delete cascade,
  name text not null,                                 -- the guild's name, for the channel
  code text not null unique,                          -- makes the channel, once
  expires_at timestamptz not null
);

alter table public.guild_channels enable row level security;
alter table public.guild_channel_codes enable row level security;
revoke all on public.guild_channels from anon, authenticated;
revoke all on public.guild_channel_codes from anon, authenticated;

commit;
