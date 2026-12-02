-- Each game's over/under: the sportsbook's projected combined points. ESPN's scoreboard drops the
-- line once a game is over, so it's kept here. src/lib/totals.ts follows an upcoming game's line
-- until kickoff, then stores the closing line and stops.

create table public.game_totals (
  event_id text primary key,
  sport text not null check (sport in ('nfl', 'nba')),
  over_under numeric not null,
  -- The book ESPN quoted the line from, e.g. DraftKings.
  provider text,
  -- True once the line is the closing one (the game has kicked off), so it's never refetched.
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.game_totals enable row level security;
