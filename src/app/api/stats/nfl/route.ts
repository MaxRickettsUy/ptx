import { forgetScoreboards } from "@/lib/espn";
import { getNflAngles } from "@/lib/nfl-angles";

async function respond() {
  try {
    return Response.json(await getNflAngles());
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function GET() {
  return respond();
}

export async function POST() {
  forgetScoreboards();
  return respond();
}
