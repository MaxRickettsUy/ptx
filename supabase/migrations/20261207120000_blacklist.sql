-- Players the user never wants proposed in a parlay, per sport. The opposite of the watchlist:
-- a player is on one list or the other, never both (adding to one removes from the other).

create table public.blacklist (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('nfl', 'nba')),
  athlete_id text not null,
  player_name text not null,
  -- The team when the player was added.
  team_abbr text not null,
  player_position text,
  -- Why the user avoids them, if they said.
  notes text,
  created_at timestamptz not null default now()
);

create unique index blacklist_sport_athlete_key on public.blacklist (sport, athlete_id);

alter table public.blacklist enable row level security;
