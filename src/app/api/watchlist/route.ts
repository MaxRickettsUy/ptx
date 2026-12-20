import { addToList, removeFromList, type PlayerList } from "@/lib/db";
import type { Sport } from "@/lib/stats";
import { getWatchlist } from "@/lib/watchlist";

export async function GET() {
  try {
    return Response.json(await getWatchlist());
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const list: PlayerList | null = body.list === "watchlist" || body.list === "blacklist" ? body.list : null;
    const sport: Sport | null = body.sport === "nfl" || body.sport === "nba" ? body.sport : null;
    if (!list || !sport || typeof body.athleteId !== "string" || typeof body.playerName !== "string") {
      return Response.json({ error: "list, sport, athleteId and playerName are required." }, { status: 400 });
    }
    await addToList(list, [
      {
        sport,
        athlete_id: body.athleteId,
        player_name: body.playerName,
        team_abbr: typeof body.team === "string" && body.team.trim() ? body.team.trim().toUpperCase() : "FA",
        player_position: typeof body.position === "string" && body.position.trim() ? body.position.trim() : null,
        notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
      },
    ]);
    return Response.json({ saved: true, list, athleteId: body.athleteId });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => null);
    const rawList = searchParams.get("list") ?? body?.list;
    const rawSport = searchParams.get("sport") ?? body?.sport;
    const athleteId = searchParams.get("athleteId") ?? body?.athleteId;
    const list: PlayerList | null = rawList === "watchlist" || rawList === "blacklist" ? rawList : null;
    const sport: Sport | null = rawSport === "nfl" || rawSport === "nba" ? rawSport : null;
    if (!list || !sport || typeof athleteId !== "string") {
      return Response.json({ error: "list, sport and athleteId are required." }, { status: 400 });
    }
    await removeFromList(list, sport, [athleteId]);
    return Response.json({ removed: true });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
