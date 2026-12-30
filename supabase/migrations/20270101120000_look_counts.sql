-- Which look the players use (light, dark, city): one row per week and look, counted by /api/stats
-- (api/stats.js) with the page load that counts the server region, so it costs no request of its own.
-- A browser says its look once a week. Only counts, nothing about a visitor: no address, no id.
--   people  browsers that used this look that week
--   own     how many of them picked it themselves (the others have it from their system's setting)
-- Only the server writes and reads it (service role): RLS on and no policies. To look at it:
-- Supabase Table Editor -> look_weeks. At most three rows a week. Safe to run twice.

begin;

create table if not exists public.look_weeks (
  week date not null,
  look text not null check (look in ('light', 'dark', 'city')),
  people integer not null default 0,
  own integer not null default 0,
  primary key (week, look)
);

alter table public.look_weeks enable row level security;
revoke all on public.look_weeks from anon, authenticated;

create or replace function public.count_look(p_look text, p_own boolean)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.look_weeks (week, look, people, own)
  values (date_trunc('week', now() at time zone 'utc')::date, p_look, 1, case when p_own then 1 else 0 end)
  on conflict (week, look) do update
    set people = public.look_weeks.people + 1,
        own = public.look_weeks.own + excluded.own;
$$;

revoke execute on function public.count_look(text, boolean) from public, anon, authenticated;
grant execute on function public.count_look(text, boolean) to service_role;

commit;
