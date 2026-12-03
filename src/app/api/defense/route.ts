import { getDefenseReport } from "@/lib/defense";

// What each defense gives up to each position. The first read of a new final game stores it, so
// this is slow only right after games finish.
export async function GET() {
  try {
    return Response.json({ ...(await getDefenseReport()), fetchedAt: new Date().toISOString() });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
