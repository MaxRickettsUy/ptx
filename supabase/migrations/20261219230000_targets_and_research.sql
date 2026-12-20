-- Game-day targets pinned mid-week from the UI or MCP, plus structured research cards
-- published by an agent into the Stats Lab tab.

create table public.targets (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('nfl', 'nba')),
  kind text not null check (kind in ('player', 'team', 'game')),
  strategy text,
  athlete_id text,
  player_name text,
  team_abbr text,
  opponent_abbr text,
  event_id text,
  game_label text,
  market text,
  direction text check (direction in ('over', 'under')),
  note text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create index targets_active_idx on public.targets (sport, created_at desc) where archived_at is null;

alter table public.targets enable row level security;

create table public.research_cards (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('nfl', 'nba', 'all')),
  title text not null,
  thesis text not null,
  strategy text,
  metrics jsonb not null default '[]'::jsonb,
  columns jsonb not null default '[]'::jsonb,
  rows jsonb not null default '[]'::jsonb,
  candidates jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  model text,
  pinned boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create index research_cards_active_idx on public.research_cards (pinned desc, created_at desc) where archived_at is null;

alter table public.research_cards enable row level security;
