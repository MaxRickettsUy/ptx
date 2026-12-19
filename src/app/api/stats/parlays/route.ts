import { getMyParlaysReport, type SportFilter } from "@/lib/parlay-stats";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawSport = searchParams.get("sport");
    const sport: SportFilter = rawSport === "nfl" || rawSport === "nba" ? rawSport : "all";
    const includeMocks = searchParams.get("mocks") === "1";
    return Response.json(await getMyParlaysReport({ sport, includeMocks }));
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
