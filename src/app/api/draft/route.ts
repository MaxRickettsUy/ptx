import { removeDraftVerdicts, saveDraftVerdicts, type DraftVerdict } from "@/lib/db";
import { getDraftPrep } from "@/lib/draft";

const ATHLETE_ID = /^(\d+|dst-[A-Z]{2,3})$/;

export async function GET() {
  try {
    return Response.json(await getDraftPrep());
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

/** Marks a player to redraft or avoid in a season's draft, replacing any earlier verdict on him. */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const verdict: DraftVerdict | null = body?.verdict === "redraft" || body?.verdict === "avoid" ? body.verdict : null;
    if (
      !verdict ||
      !Number.isInteger(body.season) ||
      !ATHLETE_ID.test(String(body.athleteId)) ||
      typeof body.playerName !== "string" ||
      typeof body.team !== "string"
    ) {
      return Response.json({ error: "season, verdict, athleteId, playerName and team are required." }, { status: 400 });
    }
    await saveDraftVerdicts([
      {
        season: body.season,
        verdict,
        athlete_id: String(body.athleteId),
        player_name: body.playerName,
        team_abbr: body.team,
        player_position: typeof body.position === "string" ? body.position : null,
        maybe: false,
        notes: null,
      },
    ]);
    return Response.json({ saved: true, verdict, athleteId: body.athleteId });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

/** Clears the verdict on a player for a season's draft. */
export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!Number.isInteger(body?.season) || typeof body?.athleteId !== "string") {
      return Response.json({ error: "season and athleteId are required." }, { status: 400 });
    }
    await removeDraftVerdicts(body.season, [body.athleteId]);
    return Response.json({ removed: true, athleteId: body.athleteId });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
