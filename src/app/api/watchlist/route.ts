import { getWatchlist } from "@/lib/watchlist";

export async function GET() {
  try {
    return Response.json(await getWatchlist());
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
