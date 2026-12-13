import { listGameTotals, listTotalPredictions, saveGameTotals, type GameTotalRow, type PickSource } from "./db";
import { getClosingLine, type ScoreGame, type WeekScores } from "./espn";
import type { Direction } from "./grade";
import { isModel, type Model } from "./labels";

/**
 * Gives every game in the week its over/under and spread, storing them as it goes (like the board,
 * this writes on read). Before kickoff the stored lines follow the scoreboard's current ones; from
 * kickoff on, the closing lines are fetched from ESPN's odds feed once and kept for good. A closing
 * line stored before spreads were kept is fetched again for its spread.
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
        if (row?.closed && row.spread !== null) return { ...game, overUnder: row.over_under, spread: row.spread };

        if (game.state === "pre") {
          if (game.overUnder !== null && (game.overUnder !== row?.over_under || game.spread !== row?.spread)) {
            writes.push({ event_id: game.id, sport: "nfl", over_under: game.overUnder, spread: game.spread, provider: null, closed: false });
          }
          return { ...game, overUnder: game.overUnder ?? row?.over_under ?? null, spread: game.spread ?? row?.spread ?? null };
        }

        // Kicked off with no closing line stored yet (or one stored without its spread): fetch it once.
        // The odds feed is cached for an hour, so a game ESPN has no spread for is asked about at most hourly.
        const closing = await getClosingLine(game.id).catch(() => null);
        if (closing) {
          writes.push({
            event_id: game.id,
            sport: "nfl",
            over_under: closing.overUnder,
            spread: closing.spread,
            provider: closing.provider,
            closed: true,
          });
          return { ...game, overUnder: closing.overUnder, spread: closing.spread };
        }
        return { ...game, overUnder: row?.over_under ?? null, spread: row?.spread ?? null };
      }),
    );

    await saveGameTotals(writes);
    return { ...scores, games, totalsProblem: null };
  } catch (error) {
    return { ...scores, totalsProblem: `Over/unders unavailable: ${(error as Error).message}` };
  }
}

export type TotalPick = {
  id: string;
  pick: Direction;
  /** The total the pick was made against, which may not be the closing line on the card. */
  line: number;
  probability: number;
  note: string | null;
  /** The pages the note's evidence came from, shown on the back of the game card. */
  sources: PickSource[];
  model: Model | null;
  /** Pending before kickoff and live until decided. Points only go up, so an over can hit (and an under miss) mid-game. */
  status: "pending" | "live" | "hit" | "missed" | "push";
};

/** Each game's over/under pick, by event id, graded against the score so far. */
export async function getTotalPicks(games: ScoreGame[]): Promise<Record<string, TotalPick>> {
  const byId = new Map(games.map((g) => [g.id, g]));
  const rows = await listTotalPredictions([...byId.keys()]);
  return Object.fromEntries(
    rows.map((row) => {
      const game = byId.get(row.event_id)!;
      let status: TotalPick["status"] = game.state === "pre" ? "pending" : "live";
      if (game.state !== "pre" && game.total > row.line) status = row.pick === "over" ? "hit" : "missed";
      else if (game.state === "post") status = game.total === row.line ? "push" : row.pick === "under" ? "hit" : "missed";
      const model = isModel(row.model) ? row.model : null;
      return [row.event_id, { id: row.id, pick: row.pick, line: row.line, probability: row.probability, note: row.note, sources: row.sources, model, status }];
    }),
  );
}
