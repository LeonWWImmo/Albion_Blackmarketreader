-- Battle trophies of the Islands tool: which character a player linked and that character's best kills, read from Albion's killboard. Kept small: one
-- row per character, at most 24 kills each, only what a trophy shows.
-- Server only (service role): RLS on, no policies. Safe to run twice.

begin;
-- the references to auth.users need a short lock on it: rather give up than make sign-ins wait
set local lock_timeout = '5s';

create table if not exists public.island_fighters (
  user_id uuid not null references auth.users (id) on delete cascade,
  region text not null check (region in ('eu', 'us', 'asia')),
  player_id text not null,                            -- Albion's id of the character
  name text not null,
  guild text not null default '',
  linked_at timestamptz not null default now(),
  verified_at timestamptz,                            -- our Windows program saw this character on its island; null: only claimed
  tried_at timestamptz not null,                      -- the killboard was last asked
  checked_at timestamptz,                             -- and last answered
  seen_at timestamptz not null default now(),         -- the player last opened their islands
  primary key (user_id, region),                      -- one character per player and server
  unique (region, player_id)                          -- and one player per character
);

create index if not exists island_fighters_tried on public.island_fighters (tried_at);

create table if not exists public.island_kills (
  region text not null,
  event_id bigint not null,
  player_id text not null,
  at timestamptz not null,
  fame bigint not null,
  worth bigint not null default 0,                    -- silver of what the victim wore
  data jsonb not null,                                -- { killer: {g, ip, w}, victim: {n, g, ip}, gear: [ids], group }
  primary key (region, event_id),
  foreign key (region, player_id) references public.island_fighters (region, player_id) on delete cascade
);

create index if not exists island_kills_player on public.island_kills (region, player_id, fame desc);
create index if not exists island_kills_best on public.island_kills (region, fame desc);

alter table public.island_fighters enable row level security;
alter table public.island_kills enable row level security;
revoke all on public.island_fighters from anon, authenticated;
revoke all on public.island_kills from anon, authenticated;

commit;
