import { addTarget, archiveTargets, listTargets, type NewTarget, type TargetKind } from "@/lib/db";
import type { Direction } from "@/lib/grade";
import type { Sport } from "@/lib/stats";

const VALID_KINDS = new Set<TargetKind>(["player", "team", "game"]);

export async function GET(request: Request) {
  try {
    const rawSport = new URL(request.url).searchParams.get("sport");
    const sport: Sport | undefined = rawSport === "nfl" || rawSport === "nba" ? rawSport : undefined;
    return Response.json({ targets: await listTargets(sport), fetchedAt: new Date().toISOString() });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sport: Sport | null = body.sport === "nfl" || body.sport === "nba" ? body.sport : null;
    const kind: TargetKind | null = VALID_KINDS.has(body.kind) ? body.kind : null;
    if (!sport || !kind) {
      return Response.json({ error: "sport (nfl|nba) and kind (player|team|game) are required." }, { status: 400 });
    }
    const direction: Direction | null = body.direction === "over" || body.direction === "under" ? body.direction : null;
    const input: NewTarget = {
      sport,
      kind,
      strategy: typeof body.strategy === "string" && body.strategy.trim() ? body.strategy.trim() : null,
      athlete_id: typeof body.athleteId === "string" && body.athleteId.trim() ? body.athleteId.trim() : null,
      player_name: typeof body.playerName === "string" && body.playerName.trim() ? body.playerName.trim() : null,
      team_abbr: typeof body.team === "string" && body.team.trim() ? body.team.trim().toUpperCase() : null,
      opponent_abbr: typeof body.opponent === "string" && body.opponent.trim() ? body.opponent.trim().toUpperCase() : null,
      event_id: typeof body.eventId === "string" && body.eventId.trim() ? body.eventId.trim() : null,
      game_label: typeof body.gameLabel === "string" && body.gameLabel.trim() ? body.gameLabel.trim() : null,
      market: typeof body.market === "string" && body.market.trim() ? body.market.trim() : null,
      direction,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
    };
    const target = await addTarget(input);
    return Response.json({ target });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const idParam = new URL(request.url).searchParams.get("id");
    let ids: string[] = idParam ? [idParam] : [];
    if (ids.length === 0) {
      const body = await request.json().catch(() => null);
      if (Array.isArray(body?.ids)) ids = body.ids.filter((x: unknown): x is string => typeof x === "string");
      else if (typeof body?.id === "string") ids = [body.id];
    }
    if (ids.length === 0) return Response.json({ error: "Target id is required." }, { status: 400 });
    const archived = await archiveTargets(ids);
    return Response.json({ archived });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
