-- Who the user wants to draft again, and who to avoid, in fantasy: one verdict per player per
-- season. Separate from the blacklist, which is about parlays: a player avoided here can still be
-- proposed for a prop.

create table public.draft_verdicts (
  id uuid primary key default gen_random_uuid(),
  -- The season being drafted for, by the year it starts.
  season integer not null,
  verdict text not null check (verdict in ('redraft', 'avoid')),
  -- ESPN's id, or dst-<team> for a team defense, e.g. dst-KC.
  athlete_id text not null,
  player_name text not null,
  -- The team when the player was added.
  team_abbr text not null,
  player_position text,
  -- The user isn't sure yet.
  maybe boolean not null default false,
  -- Why, if they said.
  notes text,
  created_at timestamptz not null default now()
);

create unique index draft_verdicts_season_athlete_key on public.draft_verdicts (season, athlete_id);

alter table public.draft_verdicts enable row level security;
