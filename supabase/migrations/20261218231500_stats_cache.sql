-- Cached box-score rows for the Stats page's NFL TD/hot-player angles and NBA matchups,
-- hot players, and double-double / triple-double radar. Final games never change, so each
-- completed game is fetched from ESPN once, stored here, and never refetched.

create table public.nfl_game_facts (
  event_id text primary key,
  week integer not null,
  home_abbr text not null,
  away_abbr text not null,
  first_td_team text,
  first_td_athlete_id text,
  first_td_player_name text,
  first_td_position text,
  created_at timestamptz not null default now()
);

create index nfl_game_facts_week_idx on public.nfl_game_facts (week);

alter table public.nfl_game_facts enable row level security;

create table public.nfl_player_games (
  event_id text not null references public.nfl_game_facts(event_id) on delete cascade,
  week integer not null,
  athlete_id text not null,
  player_name text not null,
  team_abbr text not null,
  opponent_abbr text not null,
  position text not null check (position in ('QB', 'RB', 'WR', 'TE')),
  pass_yds integer not null default 0,
  pass_td integer not null default 0,
  rush_att integer not null default 0,
  rush_yds integer not null default 0,
  rush_td integer not null default 0,
  targets integer not null default 0,
  receptions integer not null default 0,
  rec_yds integer not null default 0,
  rec_td integer not null default 0,
  primary key (event_id, athlete_id)
);

create index nfl_player_games_week_idx on public.nfl_player_games (week);
create index nfl_player_games_position_idx on public.nfl_player_games (position, week);

alter table public.nfl_player_games enable row level security;

create table public.nba_games (
  event_id text primary key,
  -- US Eastern game date (YYYY-MM-DD), matching ESPN's NBA scoreboard slate.
  game_date date not null,
  home_abbr text not null,
  away_abbr text not null,
  home_score integer not null,
  away_score integer not null,
  created_at timestamptz not null default now()
);

create index nba_games_date_idx on public.nba_games (game_date);

alter table public.nba_games enable row level security;

create table public.nba_player_games (
  event_id text not null references public.nba_games(event_id) on delete cascade,
  game_date date not null,
  athlete_id text not null,
  player_name text not null,
  team_abbr text not null,
  opponent_abbr text not null,
  minutes integer not null default 0,
  pts integer not null default 0,
  reb integer not null default 0,
  ast integer not null default 0,
  threes integer not null default 0,
  stl integer not null default 0,
  blk integer not null default 0,
  tov integer not null default 0,
  primary key (event_id, athlete_id)
);

create index nba_player_games_date_idx on public.nba_player_games (game_date);
create index nba_player_games_team_date_idx on public.nba_player_games (team_abbr, game_date);

alter table public.nba_player_games enable row level security;
