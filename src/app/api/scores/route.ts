import { listTargets } from "@/lib/db";
import { forgetScoreboards, getNbaDayScores, getWeekScores } from "@/lib/espn";
import { getGameExposure } from "@/lib/exposure";
import { getObviousScorers } from "@/lib/obvious";
import { distinctScorersByGame, getFirstTdScorers, getPredictions, getTdScorers } from "@/lib/scorers";
import { getTotalPicks, withTotals } from "@/lib/totals";

function parseWeek(url: URL): { week?: number; error?: Response } {
  const raw = url.searchParams.get("week");
  if (raw === null) return {};
  const week = Number(raw);
  if (!(Number.isInteger(week) && week >= 1 && week <= 22)) {
    return { error: Response.json({ error: `"${raw}" isn't a week number.` }, { status: 400 }) };
  }
  return { week };
}

function parseDate(url: URL): { date?: string; error?: Response } {
  const raw = url.searchParams.get("date");
  if (raw === null) return {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { error: Response.json({ error: `"${raw}" isn't a YYYY-MM-DD date.` }, { status: 400 }) };
  }
  return { date: raw };
}

async function nflScores(week: number | undefined, fast: boolean) {
  try {
    const scores = await getWeekScores(week);
    const eventIds = scores.games.map((g) => g.id);

    if (fast) {
      const [withLines, totalPicks, exposure] = await Promise.all([
        withTotals(scores),
        getTotalPicks(scores.games).catch(() => ({})),
        getGameExposure(eventIds, "nfl").catch(() => ({})),
      ]);
      return Response.json({
        sport: "nfl",
        ...withLines,
        totalPicks,
        exposure,
        fetchedAt: new Date().toISOString(),
      });
    }

    const [withLines, tdScorers, firstTd, exposure] = await Promise.all([
      withTotals(scores),
      getTdScorers(scores.games),
      getFirstTdScorers(scores.games),
      getGameExposure(eventIds, "nfl").catch(() => ({})),
    ]);
    const [predictions, totalPicks, obvious, targets] = await Promise.all([
      getPredictions(scores.games, firstTd).catch(() => []),
      getTotalPicks(scores.games).catch(() => ({})),
      getObviousScorers(withLines.season, withLines.week, withLines.games, tdScorers.scorers).catch(() => null),
      listTargets("nfl").catch(() => []),
    ]);
    const distinctScorers = distinctScorersByGame(scores.games, tdScorers.scorers);
    return Response.json({
      sport: "nfl",
      ...withLines,
      tdScorers,
      distinctScorers,
      predictions,
      totalPicks,
      firstTd,
      exposure,
      obvious,
      targets,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

async function nbaScores(date: string | undefined) {
  try {
    const scores = await getNbaDayScores(date);
    const exposure = await getGameExposure(
      scores.games.map((g) => g.id),
      "nba",
    ).catch(() => ({}));
    return Response.json({
      sport: "nba",
      ...scores,
      exposure,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sport = url.searchParams.get("sport") === "nba" ? "nba" : "nfl";
  if (sport === "nba") {
    const { date, error } = parseDate(url);
    return error ?? nbaScores(date);
  }
  const { week, error } = parseWeek(url);
  const fast = url.searchParams.get("fast") === "1";
  return error ?? nflScores(week, fast);
}

/** Refetches the week or day from ESPN instead of serving the cached copy. */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const sport = url.searchParams.get("sport") === "nba" ? "nba" : "nfl";
  if (sport === "nba") {
    const { date, error } = parseDate(url);
    if (error) return error;
    forgetScoreboards(undefined, "nba");
    return nbaScores(date);
  }
  const { week, error } = parseWeek(url);
  if (error) return error;
  forgetScoreboards(week, "nfl");
  const fast = url.searchParams.get("fast") === "1";
  return nflScores(week, fast);
}
