import { getNbaAngles, syncNbaGameCache } from "@/lib/nba-angles";

async function respond(forceSync = false) {
  try {
    if (forceSync) await syncNbaGameCache({ lookbackDays: 7 });
    return Response.json(await getNbaAngles());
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
