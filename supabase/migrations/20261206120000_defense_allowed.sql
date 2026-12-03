-- What each NFL defense gave up to each offensive position in one game: the opposing QBs', RBs',
-- WRs' and TEs' box-score lines added up. Box scores don't say a player's position, so it comes
-- from the team rosters when src/lib/defense.ts first reads a final game, and is fixed from then on.
-- A game writes all four positions for both defenses, zeros included, so every game counts.

create table public.defense_allowed (
  event_id text not null,
  week integer not null,
  -- The defense's abbreviation, and the offense it faced.
  defense text not null,
  offense text not null,
  position text not null check (position in ('QB', 'RB', 'WR', 'TE')),
  pass_att integer not null default 0,
  pass_cmp integer not null default 0,
  pass_yds integer not null default 0,
  pass_td integer not null default 0,
  ints integer not null default 0,
  rush_att integer not null default 0,
  rush_yds integer not null default 0,
  rush_td integer not null default 0,
  targets integer not null default 0,
  receptions integer not null default 0,
  rec_yds integer not null default 0,
  rec_td integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (event_id, defense, position)
);

alter table public.defense_allowed enable row level security;
