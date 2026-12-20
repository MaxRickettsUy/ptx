import {
  archiveResearchCard,
  listResearchCards,
  saveResearchCard,
  setResearchCardPinned,
  type NewResearchCard,
} from "@/lib/db";
import type { Sport } from "@/lib/stats";

export async function GET(request: Request) {
  try {
    const rawSport = new URL(request.url).searchParams.get("sport");
    const sport: Sport | "all" = rawSport === "nfl" || rawSport === "nba" ? rawSport : "all";
    return Response.json({ cards: await listResearchCards(sport), fetchedAt: new Date().toISOString() });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sport: Sport | "all" = body.sport === "nfl" || body.sport === "nba" ? body.sport : "all";
    if (typeof body.title !== "string" || !body.title.trim() || typeof body.thesis !== "string" || !body.thesis.trim()) {
      return Response.json({ error: "title and thesis are required." }, { status: 400 });
    }
    const input: NewResearchCard = {
      sport,
      title: body.title.trim(),
      thesis: body.thesis.trim(),
      strategy: typeof body.strategy === "string" && body.strategy.trim() ? body.strategy.trim() : null,
      metrics: Array.isArray(body.metrics) ? body.metrics : [],
      columns: Array.isArray(body.columns) ? body.columns : [],
      rows: Array.isArray(body.rows) ? body.rows : [],
      candidates: Array.isArray(body.candidates) ? body.candidates : [],
      sources: Array.isArray(body.sources) ? body.sources : [],
      model: typeof body.model === "string" ? body.model : null,
      pinned: Boolean(body.pinned),
    };
    return Response.json({ card: await saveResearchCard(input) });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    if (typeof body.id !== "string") return Response.json({ error: "id is required." }, { status: 400 });
    if (body.archived === true) {
      await archiveResearchCard(body.id);
      return Response.json({ archived: true });
    }
    if (typeof body.pinned === "boolean") {
      await setResearchCardPinned(body.id, body.pinned);
      return Response.json({ pinned: body.pinned });
    }
    return Response.json({ error: "Nothing to update." }, { status: 400 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return Response.json({ error: "id is required." }, { status: 400 });
    await archiveResearchCard(id);
    return Response.json({ archived: true });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
