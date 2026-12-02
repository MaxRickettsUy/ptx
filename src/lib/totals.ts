import { listGameTotals, saveGameTotals, type GameTotalRow } from "./db";
import { getClosingTotal, type WeekScores } from "./espn";

/**
 * Gives every game in the week its over/under, storing lines as it goes (like the board, this
 * writes on read). Before kickoff the stored line follows the scoreboard's current one; from
 * kickoff on, the closing line is fetched from ESPN's odds feed once and kept for good.
 *
 * Lines are extra: if the database or the odds feed fails, the week comes back with whatever
 * lines the scoreboard had, and `totalsProblem` says why.
 */
export async function withTotals(scores: WeekScores): Promise<WeekScores & { totalsProblem: string | null }> {
  try {
    const stored = await listGameTotals(scores.games.map((g) => g.id));
    const writes: GameTotalRow[] = [];

    const games = await Promise.all(
      scores.games.map(async (game) => {
        const row = stored.get(game.id);
        if (row?.closed) return { ...game, overUnder: row.over_under };

        if (game.state === "pre") {
          if (game.overUnder !== null && game.overUnder !== row?.over_under) {
            writes.push({ event_id: game.id, sport: "nfl", over_under: game.overUnder, provider: null, closed: false });
          }
          return { ...game, overUnder: game.overUnder ?? row?.over_under ?? null };
        }

        // Kicked off with no closing line stored yet: fetch it once.
        const closing = await getClosingTotal(game.id).catch(() => null);
        if (closing) {
          writes.push({ event_id: game.id, sport: "nfl", over_under: closing.overUnder, provider: closing.provider, closed: true });
          return { ...game, overUnder: closing.overUnder };
        }
        return { ...game, overUnder: row?.over_under ?? null };
      }),
    );

    await saveGameTotals(writes);
    return { ...scores, games, totalsProblem: null };
  } catch (error) {
    return { ...scores, totalsProblem: `Over/unders unavailable: ${(error as Error).message}` };
  }
}
