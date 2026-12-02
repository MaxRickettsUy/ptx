import { forgetScoreboards } from "@/lib/espn";
import { getSeasonWeeks, type SeasonScores } from "@/lib/season";

async function scores() {
  try {
    const weeks = (await getSeasonWeeks()).reverse();
    return Response.json({ weeks, fetchedAt: new Date().toISOString() } satisfies SeasonScores);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

/** Every regular-season week played so far, newest first. Finished weeks are cached for an hour. */
export async function GET() {
  return scores();
}

/** Refetches every week from ESPN instead of serving the cached copies. */
export async function POST() {
  forgetScoreboards();
  return scores();
}
