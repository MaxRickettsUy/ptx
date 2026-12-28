import { listTargets } from "@/lib/db";
import { getWeekScores } from "@/lib/espn";
import { getObviousScorers } from "@/lib/obvious";
import { distinctScorersByGame, getFirstTdScorers, getPredictions, getTdScorers } from "@/lib/scorers";
import { withTotals } from "@/lib/totals";

/** Secondary endpoint for NFL TD scorers, first-TDs, player picks, and Obvious list so the scoreboard paints immediately. */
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
    const [withLines, tdScorers, firstTd, targets] = await Promise.all([
      withTotals(scores),
      getTdScorers(scores.games),
      getFirstTdScorers(scores.games),
      listTargets("nfl").catch(() => []),
    ]);
    const [predictions, obvious] = await Promise.all([
      getPredictions(scores.games, firstTd).catch(() => []),
      getObviousScorers(withLines.season, withLines.week, withLines.games, tdScorers.scorers).catch(() => null),
    ]);
    const distinctScorers = distinctScorersByGame(scores.games, tdScorers.scorers);

    return Response.json({
      week: scores.week,
      tdScorers,
      distinctScorers,
      firstTd,
      predictions,
      obvious,
      targets,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
