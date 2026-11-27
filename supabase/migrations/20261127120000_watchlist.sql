-- Players the user follows for daily parlays, per sport. /parlay starts its research from these.

create table public.watchlist (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('nfl', 'nba')),
  athlete_id text not null,
  player_name text not null,
  -- The team when the player was added; trades can change it, so /parlay checks the roster.
  team_abbr text not null,
  player_position text,
  notes text,
  created_at timestamptz not null default now()
);

create unique index watchlist_sport_athlete_key on public.watchlist (sport, athlete_id);

alter table public.watchlist enable row level security;
