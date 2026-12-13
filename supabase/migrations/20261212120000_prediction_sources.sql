-- Where a pick's evidence came from, shown on the back of its card on the Scores page: an array of
-- {"title": "...", "url": "https://..."}, most often the ESPN pages the research tools read
-- (game logs, injury reports, the game's odds). Picks saved before this have none.

alter table public.predictions add column sources jsonb not null default '[]'::jsonb;
alter table public.total_predictions add column sources jsonb not null default '[]'::jsonb;
