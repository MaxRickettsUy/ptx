-- Player predictions a model made for upcoming games, shown on the Scores page with the model's
-- logo and graded against the box score once each game is final. market says what was predicted;
-- so far only 'two_plus_td' (2+ rushing and receiving touchdowns).

create table public.predictions (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('nfl', 'nba')),
  market text not null,
  event_id text not null,
  athlete_id text not null,
  player_name text not null,
  team_abbr text not null,
  -- The model's chance, 0 to 1.
  probability numeric not null check (probability >= 0 and probability <= 1),
  -- The one-line reasoning behind the pick.
  note text,
  model text not null,
  created_at timestamptz not null default now()
);

create unique index predictions_market_event_athlete_key on public.predictions (market, event_id, athlete_id);

alter table public.predictions enable row level security;
