-- Which season each cached NFL game belongs to, so next season's weeks don't mix with this one's.
-- Every game stored so far is from 2026. The default only fills those rows in: new rows must say.
alter table public.nfl_game_facts add column season integer not null default 2026;
alter table public.nfl_game_facts alter column season drop default;

drop index public.nfl_game_facts_week_idx;
create index nfl_game_facts_season_week_idx on public.nfl_game_facts (season, week);
