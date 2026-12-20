import { getWeekScores } from "@/lib/espn";
import { distinctScorersByGame, getFirstTdScorers, getPredictions, getTdScorers } from "@/lib/scorers";

/** Secondary endpoint for NFL TD scorers, first-TDs, and player picks so the scoreboard paints immediately. */
export async function GET(request: Request) {
  try {
    const raw = new URL(request.url).searchParams.get("week");
    let week: number | undefined;
    if (raw !== null) {
      const parsed = Number(raw);
      if (!(Number.isInteger(parsed) && parsed >= 1 && parsed <= 22)) {
        return Response.json({ error: `"${raw}" isn't a week number.` }, { status: 400 });
      }
      week = parsed;
    }

    const scores = await getWeekScores(week);
    const [tdScorers, firstTd] = await Promise.all([getTdScorers(scores.games), getFirstTdScorers(scores.games)]);
    const predictions = await getPredictions(scores.games, firstTd).catch(() => []);
    const distinctScorers = distinctScorersByGame(scores.games, tdScorers.scorers);

    return Response.json({
      week: scores.week,
      tdScorers,
      distinctScorers,
      firstTd,
      predictions,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
