-- When the sportsbook voided a leg, most often because the player didn't play. A voided leg drops
-- out of its slip's grading, as books do, and a slip whose legs are all voided is a push. The leg's
-- own result is still stored, so restoring it needs no refetch. Null means the leg counts.

alter table public.legs add column voided_at timestamptz;
