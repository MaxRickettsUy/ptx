import { addTarget, archiveMatchingTargets, archiveTargets, listTargets, type NewTarget, type TargetKind } from "@/lib/db";
import type { Direction } from "@/lib/grade";
import type { Sport } from "@/lib/stats";

const VALID_KINDS = new Set<TargetKind>(["player", "team", "game"]);

const clean = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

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
      strategy: clean(body.strategy),
      athlete_id: clean(body.athleteId),
      player_name: clean(body.playerName),
      team_abbr: clean(body.team)?.toUpperCase() ?? null,
      opponent_abbr: clean(body.opponent)?.toUpperCase() ?? null,
      event_id: clean(body.eventId),
      game_label: clean(body.gameLabel),
      market: clean(body.market),
      direction,
      note: clean(body.note),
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
    const body = ids.length === 0 ? await request.json().catch(() => null) : null;
    if (ids.length === 0 && body) {
      if (Array.isArray(body.ids)) ids = body.ids.filter((x: unknown): x is string => typeof x === "string");
      else if (typeof body.id === "string") ids = [body.id];
    }
    if (ids.length > 0) {
      const archived = await archiveTargets(ids);
      return Response.json({ archived });
    }
    const sport: Sport | null = body?.sport === "nfl" || body?.sport === "nba" ? body.sport : null;
    const kind: TargetKind | null = VALID_KINDS.has(body?.kind) ? body.kind : null;
    if (sport && kind) {
      const archived = await archiveMatchingTargets({
        sport,
        kind,
        strategy: clean(body.strategy),
        athlete_id: clean(body.athleteId),
        team_abbr: clean(body.team)?.toUpperCase() ?? null,
        event_id: clean(body.eventId),
        market: clean(body.market),
      });
      return Response.json({ archived });
    }
    return Response.json({ error: "Target id or matching target payload is required." }, { status: 400 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
