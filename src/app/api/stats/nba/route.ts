import { listPlayers, listTargets } from "@/lib/db";
import { getNbaAngles, syncNbaGameCache } from "@/lib/nba-angles";
import { getPersonalEdges } from "@/lib/parlay-stats";

async function respond(forceSync = false) {
  try {
    if (forceSync) await syncNbaGameCache({ lookbackDays: 7 });
    const [angles, personalEdges, targets, watch, block] = await Promise.all([
      getNbaAngles(),
      getPersonalEdges("nba").catch(() => ({ players: {}, markets: {} })),
      listTargets("nba").catch(() => []),
      listPlayers("watchlist", "nba").catch(() => []),
      listPlayers("blacklist", "nba").catch(() => []),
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
  return respond(false);
}

export async function POST() {
  return respond(true);
}
