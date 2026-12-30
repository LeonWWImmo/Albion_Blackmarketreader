-- Islands: the avatar and the ring a linked character wears, as Albion's killboard names them ("AVATAR_WOLF_01").
-- The ranking shows them beside the name. null: not looked for yet, '': the killboard does not say.
-- Adds two empty columns, changes nothing that is there. Safe to run twice.

begin;
-- a short lock on the table: rather give up than make saves wait
set local lock_timeout = '5s';

alter table public.island_fighters add column if not exists avatar text;
alter table public.island_fighters add column if not exists ring text;

commit;
notify pgrst, 'reload schema';
