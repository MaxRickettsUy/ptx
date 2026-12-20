import { listPlayers, listTargets } from "@/lib/db";
import { forgetScoreboards } from "@/lib/espn";
import { getNflAngles } from "@/lib/nfl-angles";
import { getPersonalEdges } from "@/lib/parlay-stats";

async function respond() {
  try {
    const [angles, personalEdges, targets, watch, block] = await Promise.all([
      getNflAngles(),
      getPersonalEdges("nfl").catch(() => ({ players: {}, markets: {} })),
      listTargets("nfl").catch(() => []),
      listPlayers("watchlist", "nfl").catch(() => []),
      listPlayers("blacklist", "nfl").catch(() => []),
    ]);
    return Response.json({
      ...angles,
      personalEdges,
      targets,
      watchlistIds: watch.map((p) => p.athlete_id),
      blacklistIds: block.map((p) => p.athlete_id),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function GET() {
  return respond();
}

export async function POST() {
  forgetScoreboards();
  return respond();
}
