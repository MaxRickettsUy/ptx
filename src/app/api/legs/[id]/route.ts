import { setLegVoided } from "@/lib/db";

// Accepts { voided }: true voids the leg, as the book does when a player doesn't play; false
// restores it. Its slip is graded again on the board's next read.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof body.voided !== "boolean") return Response.json({ error: "Expected { voided: true | false }." }, { status: 400 });

  try {
    const found = await setLegVoided(id, body.voided);
    return found ? new Response(null, { status: 204 }) : Response.json({ error: "No such leg." }, { status: 404 });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
