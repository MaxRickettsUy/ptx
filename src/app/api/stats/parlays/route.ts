import { listPlayers } from "@/lib/db";
import { getMyParlaysReport, type SportFilter } from "@/lib/parlay-stats";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawSport = searchParams.get("sport");
    const sport: SportFilter = rawSport === "nfl" || rawSport === "nba" ? rawSport : "all";
    const includeMocks = searchParams.get("mocks") === "1";
    const listSport = sport === "all" ? undefined : sport;
    const [report, watch, block] = await Promise.all([
      getMyParlaysReport({ sport, includeMocks }),
      listPlayers("watchlist", listSport).catch(() => []),
      listPlayers("blacklist", listSport).catch(() => []),
    ]);
    return Response.json({
      ...report,
      watchlistKeys: watch.map((p) => `${p.sport}:${p.athlete_id}`),
      blacklistKeys: block.map((p) => `${p.sport}:${p.athlete_id}`),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
