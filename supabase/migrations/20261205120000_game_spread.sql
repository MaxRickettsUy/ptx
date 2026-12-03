-- Each game's point spread, kept beside its over/under for the same reason: the scoreboard drops it
-- once the game is over. It's the home team's line, negative when the home side is favoured
-- (-2.5 means the home team gives 2.5). With the total it gives each team's implied points.
-- Null for a line stored before this column, until src/lib/totals.ts refetches it.

alter table public.game_totals add column spread numeric;
