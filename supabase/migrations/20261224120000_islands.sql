-- Islands tool (/islands): a signed-in player's plan per server, the ranking by building value, and
-- guild islands with shared chests and regears. Only the server reads and writes these tables
-- (api/islands.js, service role): RLS on and no policies, so the anon and authenticated roles see
-- nothing. Safe to run twice.

begin;

-- One plan per player and server. `data` is json, not jsonb: the browser compares the text, and jsonb
-- would reorder the keys. `value`: silver to build it all, worked out by the server on every save.
create table if not exists public.islands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  region text not null check (region in ('eu', 'us', 'asia')),
  name text not null default '',
  look text not null default 'private' check (look in ('private', 'guild', 'public')),
  value bigint not null default 0,
  data json not null,
  updated_at timestamptz not null default now(),
  unique (user_id, region)
);
create index if not exists islands_ranking on public.islands (region, value desc, id);

-- A guild's shared island. `v` counts up with every save, so two officers never overwrite each other.
create table if not exists public.island_guilds (
  id uuid primary key default gen_random_uuid(),
  region text not null check (region in ('eu', 'us', 'asia')),
  name text not null,
  city text not null,
  code text not null unique,
  data jsonb,
  v integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One guild island per player and server.
create table if not exists public.island_guild_members (
  user_id uuid not null references auth.users (id) on delete cascade,
  region text not null check (region in ('eu', 'us', 'asia')),
  guild_id uuid not null references public.island_guilds (id) on delete cascade,
  name text not null,
  role text not null default 'member' check (role in ('leader', 'officer', 'member')),
  created_at timestamptz not null default now(),
  primary key (user_id, region)
);
create index if not exists island_guild_members_guild on public.island_guild_members (guild_id);

alter table public.islands enable row level security;
alter table public.island_guilds enable row level security;
alter table public.island_guild_members enable row level security;
revoke all on public.islands from anon, authenticated;
revoke all on public.island_guilds from anon, authenticated;
revoke all on public.island_guild_members from anon, authenticated;

commit;
