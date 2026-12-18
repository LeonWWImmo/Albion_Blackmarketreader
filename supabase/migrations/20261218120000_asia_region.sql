-- Asia server (docs/asia-plan.md): the seven tables that store a region also accept 'asia'.
-- Backward compatible: every existing row is 'eu' or 'us', and code that only knows 'eu'/'us'
-- keeps working. Run it before any Asia code (preview or main) writes to these tables.
-- Safe to run twice: each check is dropped if present and added again.


begin;
alter table public.guilds drop constraint if exists guilds_region_check;
alter table public.guilds add constraint guilds_region_check check (region in ('eu', 'us', 'asia'));

alter table public.guild_marks drop constraint if exists guild_marks_region_check;
alter table public.guild_marks add constraint guild_marks_region_check check (region in ('eu', 'us', 'asia'));

alter table public.guild_webhooks drop constraint if exists guild_webhooks_region_check;
alter table public.guild_webhooks add constraint guild_webhooks_region_check check (region in ('eu', 'us', 'asia'));

alter table public.guild_regear_paid drop constraint if exists guild_regear_paid_region_check;
alter table public.guild_regear_paid add constraint guild_regear_paid_region_check check (region in ('eu', 'us', 'asia'));

alter table public.guild_regear_fights drop constraint if exists guild_regear_fights_region_check;
alter table public.guild_regear_fights add constraint guild_regear_fights_region_check check (region in ('eu', 'us', 'asia'));

alter table public.market_live drop constraint if exists market_live_region_check;
alter table public.market_live add constraint market_live_region_check check (region in ('eu', 'us', 'asia'));

alter table public.price_alerts drop constraint if exists price_alerts_region_check;
alter table public.price_alerts add constraint price_alerts_region_check check (region in ('eu', 'us', 'asia'));

commit;
