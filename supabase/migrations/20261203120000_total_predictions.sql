-- A model's over/under pick for a game's combined points, shown on that game's card on the Scores
-- page and graded against the final score. line is the total the pick was made against, which
-- can differ from the closing line in game_totals if the book moved it afterwards.

create table public.total_predictions (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('nfl', 'nba')),
  event_id text not null,
  pick text not null check (pick in ('over', 'under')),
  line numeric not null,
  -- The model's chance the pick is right, 0 to 1.
  probability numeric not null check (probability >= 0 and probability <= 1),
  -- The one-line reasoning behind the pick.
  note text,
  model text not null,
  created_at timestamptz not null default now()
);

create unique index total_predictions_event_model_key on public.total_predictions (event_id, model);

alter table public.total_predictions enable row level security;
