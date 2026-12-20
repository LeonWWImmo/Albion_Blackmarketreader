-- Which server region the visitors play on: one row per day and region, counted by /api/stats
-- (api/stats.js). Only counts, nothing about a visitor: no address, no id, no browser.
--   visits  page loads of the live site, counted with the region stored in that browser
--   picks   first-visit region choices: new players per region
-- Only the server writes and reads it (service role): RLS on and no policies, so the anon and
-- authenticated roles see nothing. To look at it: Supabase Table Editor -> region_visits, or the
-- view region_stats_weekly (one row per week and region with its share of the visits).
-- Safe to run twice.

begin;

create table if not exists public.region_visits (
  day date not null,
  region text not null check (region in ('eu', 'us', 'asia')),
  visits integer not null default 0,
  picks integer not null default 0,
  primary key (day, region)
);

alter table public.region_visits enable row level security;
revoke all on public.region_visits from anon, authenticated;

-- one count in one statement, so two visits at the same moment never overwrite each other
create or replace function public.count_region_visit(p_region text, p_pick boolean)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.region_visits (day, region, visits, picks)
  values ((now() at time zone 'utc')::date, p_region, 1, case when p_pick then 1 else 0 end)
  on conflict (day, region) do update
    set visits = public.region_visits.visits + 1,
        picks = public.region_visits.picks + excluded.picks;
$$;

revoke execute on function public.count_region_visit(text, boolean) from public, anon, authenticated;
grant execute on function public.count_region_visit(text, boolean) to service_role;

create or replace view public.region_stats_weekly
with (security_invoker = true)
as
select
  date_trunc('week', day::timestamp)::date as week,
  region,
  sum(visits)::integer as visits,
  sum(picks)::integer as new_players,
  round(100.0 * sum(visits) / nullif(sum(sum(visits)) over (partition by date_trunc('week', day::timestamp)), 0), 1) as share_pct
from public.region_visits
group by date_trunc('week', day::timestamp), region
order by week desc, visits desc;

revoke all on public.region_stats_weekly from anon, authenticated;

commit;
