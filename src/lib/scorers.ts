import { getGameStats, headshotUrl, type ScoreGame } from "./espn";

const HOUR = 60 * 60 * 1000;

export type MultiTdScorer = {
  athleteId: string;
  name: string;
  team: string;
  headshot: string | null;
  /** Rushing plus receiving touchdowns, as the touchdowns market counts them. */
  touchdowns: number;
  rushTd: number;
  recTd: number;
  game: string;
  live: boolean;
};

/**
 * Everyone with two or more rushing and receiving touchdowns in the week's started games, most
 * first. A finished game's box score is cached for an hour; a live one refreshes with the page.
 * A game whose box score can't be fetched is skipped and named in `problem`.
 */
export async function getMultiTdScorers(games: ScoreGame[]): Promise<{ scorers: MultiTdScorer[]; problem: string | null }> {
  const started = games.filter((g) => g.state !== "pre");
  const failed: string[] = [];
  const perGame = await Promise.all(
    started.map(async (game) => {
      try {
        const stats = await getGameStats(game.id, "nfl", game.state === "post" ? HOUR : undefined);
        return Object.entries(stats.players)
          .map(([athleteId, p]): MultiTdScorer => ({
            athleteId,
            name: p.name,
            team: p.team,
            headshot: headshotUrl(athleteId, "nfl"),
            touchdowns: p.line.rushTd + p.line.recTd,
            rushTd: p.line.rushTd,
            recTd: p.line.recTd,
            game: game.label,
            live: game.state === "in",
          }))
          .filter((p) => p.touchdowns >= 2);
      } catch {
        failed.push(game.label);
        return [];
      }
    }),
  );
  const scorers = perGame.flat().sort((a, b) => b.touchdowns - a.touchdowns || a.name.localeCompare(b.name));
  return { scorers, problem: failed.length ? `Couldn't load the box score for ${failed.join(", ")}.` : null };
}
