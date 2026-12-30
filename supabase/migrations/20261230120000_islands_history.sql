-- History of the Islands tool: everybody's total and place in the ranking per day, and the kill fame of
-- linked characters per day. Written by the job /api/islands/kills-run (every 6 hours, the last run of a
-- day counts), kept for 400 days. Small: one short row per player and day.
-- Server only (service role): RLS on, no policies. Adds only new tables and one function, changes nothing
-- that is there. Safe to run twice.

begin;
-- the references need a short lock on the tables they point to: rather give up than make saves wait
set local lock_timeout = '5s';

create table if not exists public.island_days (
  island_id uuid not null references public.islands (id) on delete cascade,
  day date not null,                                  -- UTC
  value bigint not null,                              -- the total of the ranking
  place integer not null,                             -- and the place on this server
  primary key (island_id, day)
);
create index if not exists island_days_day on public.island_days (day);

create table if not exists public.island_fame_days (
  region text not null,
  player_id text not null,
  day date not null,                                  -- UTC
  fame bigint not null,                               -- all kill fame of the character, as the killboard says
  primary key (region, player_id, day),
  foreign key (region, player_id) references public.island_fighters (region, player_id) on delete cascade
);

alter table public.island_days enable row level security;
alter table public.island_fame_days enable row level security;
revoke all on public.island_days from anon, authenticated;
revoke all on public.island_fame_days from anon, authenticated;
-- since 2026-10-30 Supabase does not give a new table's rights to the server by itself any more
grant select, insert, update, delete on public.island_days, public.island_fame_days to service_role;

-- Notes today's total and place of everybody in the ranking, and lets go of what is older than 400 days.
create or replace function public.note_island_days() returns void
language sql
set search_path = ''
as $$
  insert into public.island_days (island_id, day, value, place)
  select id, (now() at time zone 'utc')::date, value, rank() over (partition by region order by value desc)
  from public.islands
  where value > 0
  on conflict (island_id, day) do update set value = excluded.value, place = excluded.place;
  delete from public.island_days where day < (now() at time zone 'utc')::date - 400;
  delete from public.island_fame_days where day < (now() at time zone 'utc')::date - 400;
$$;
revoke execute on function public.note_island_days() from public, anon, authenticated;
grant execute on function public.note_island_days() to service_role;

commit;
notify pgrst, 'reload schema';
