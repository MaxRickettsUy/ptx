-- The team the user drafted in each fantasy league, one row per pick, kept by season so next
-- year's prep can look back at it. Weekly lineups are separate: rosters drift from the draft.

create table public.draft_picks (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  -- The year the season started.
  season integer not null,
  round integer not null check (round >= 1),
  -- The pick within the round, so 2.8 is round 2, pick 8.
  pick integer not null check (pick >= 1),
  -- Null for a team defense.
  athlete_id text,
  player_name text not null,
  team_abbr text not null,
  player_position text not null,
  created_at timestamptz not null default now()
);

create unique index draft_picks_league_season_pick_key on public.draft_picks (league_id, season, round, pick);

alter table public.draft_picks enable row level security;
