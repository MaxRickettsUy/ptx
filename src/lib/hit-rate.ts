import { getLoggedGames } from "./espn";
import { gradeLeg, type Direction } from "./grade";
import { STATS, type Sport, type StatKey } from "./stats";

export type HitSplit = {
  label: string;
  games: number;
  hits: number;
  /** Games that landed exactly on a whole-number line. */
  pushes: number;
  /** Hits as a share of games, 0 to 1; null with no games. */
  rate: number | null;
  /** The player's average in the market over these games. */
  average: number | null;
};

export type HitRate = {
  market: string;
  direction: Direction;
  line: number;
  splits: HitSplit[];
  /** The last ten games, most recent first, with what he did and how the leg would have graded. */
  recent: { date: string | null; opponent: string; home: boolean; value: number; result: "hit" | "lost" | "push" }[];
};

/**
 * How often a full-game leg would have hit over one season of a player's games (this season unless
 * `season` is given): the last 5 and 10, the season, home and away, and against `opponent` when
 * given. Only games he played count, since that's all his log holds. First-TD legs aren't covered,
 * as the log doesn't say who scored first.
 */
export async function getHitRate(input: {
  sport: Sport;
  athleteId: string;
  stat: StatKey;
  direction: Direction;
  line: number;
  opponent?: string;
  season?: number;
}): Promise<HitRate> {
  const def = STATS[input.stat];
  if (def.sport !== input.sport) throw new Error(`${def.label} is a ${def.sport.toUpperCase()} market.`);
  if ("firstTouchdown" in def) throw new Error("A player's game log doesn't say who scored first, so first-TD legs have no hit rate.");

  const games = (await getLoggedGames(input.athleteId, input.sport, input.season)).map((game) => {
    const value = def.value(game.line);
    const result = gradeLeg({ direction: input.direction, line: input.line, value, state: "post", monotonic: true }) as HitRate["recent"][number]["result"];
    return { date: game.date, opponent: game.opponent, home: game.home, value, result };
  });

  const split = (label: string, rows: typeof games): HitSplit => {
    const hits = rows.filter((r) => r.result === "hit").length;
    const total = rows.reduce((sum, r) => sum + r.value, 0);
    return {
      label,
      games: rows.length,
      hits,
      pushes: rows.filter((r) => r.result === "push").length,
      rate: rows.length ? Math.round((hits / rows.length) * 100) / 100 : null,
      average: rows.length ? Math.round((total / rows.length) * 10) / 10 : null,
    };
  };

  const opponent = input.opponent?.toUpperCase();
  const splits = [
    split("Last 5", games.slice(0, 5)),
    split("Last 10", games.slice(0, 10)),
    split(input.season ? `${input.season} season` : "Season", games),
    split("Home", games.filter((g) => g.home)),
    split("Away", games.filter((g) => !g.home)),
    ...(opponent ? [split(`vs ${opponent}`, games.filter((g) => g.opponent === opponent))] : []),
  ];

  return { market: def.label, direction: input.direction, line: input.line, splits, recent: games.slice(0, 10) };
}
