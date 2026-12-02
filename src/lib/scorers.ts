import { listPredictions } from "./db";
import { getFirstTouchdown, getGameStats, headshotUrl, type ScoreGame } from "./espn";
import { isModel, type Model } from "./labels";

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

export type Prediction = {
  id: string;
  athleteId: string;
  name: string;
  team: string;
  headshot: string | null;
  game: string;
  probability: number;
  note: string | null;
  model: Model | null;
  /** Touchdowns so far once the game has started, else null. */
  touchdowns: number | null;
  /** Hit or missed once the game is final; live while it's on; pending before kickoff. */
  status: "pending" | "live" | "hit" | "missed";
};

/**
 * The week's 2+ TD predictions, graded against each game's box score: hit as soon as the player
 * reaches two, missed if the game ends without it. A pick whose box score can't be read stays live.
 */
export async function getTwoPlusTdPredictions(games: ScoreGame[]): Promise<Prediction[]> {
  const byId = new Map(games.map((g) => [g.id, g]));
  const rows = (await listPredictions([...byId.keys()])).filter((row) => row.market === "two_plus_td");
  return Promise.all(
    rows.map(async (row): Promise<Prediction> => {
      const game = byId.get(row.event_id)!;
      let touchdowns: number | null = null;
      if (game.state !== "pre") {
        const stats = await getGameStats(game.id, "nfl", game.state === "post" ? HOUR : undefined).catch(() => null);
        const line = stats?.players[row.athlete_id]?.line;
        touchdowns = stats ? (line ? line.rushTd + line.recTd : 0) : null;
      }
      const status =
        touchdowns !== null && touchdowns >= 2
          ? "hit"
          : game.state === "pre"
            ? "pending"
            : game.state === "post" && touchdowns !== null
              ? "missed"
              : "live";
      return {
        id: row.id,
        athleteId: row.athlete_id,
        name: row.player_name,
        team: row.team_abbr,
        headshot: headshotUrl(row.athlete_id, "nfl"),
        game: game.label,
        probability: row.probability,
        note: row.note,
        model: isModel(row.model) ? row.model : null,
        touchdowns,
        status,
      };
    }),
  );
}

export type FirstTdScorer = {
  athleteId: string | null;
  name: string;
  team: string | null;
  /** How he scored, e.g. "3 Yd Rush" or "9 Yd pass from Bryce Young", without the extra point. */
  how: string;
  quarter: number | null;
  clock: string | null;
};

/**
 * Each started game's first touchdown, by event id: the scorer, or null when there's been no
 * touchdown yet (or none at all, once the game is final). A game whose plays can't be read is left out.
 */
export async function getFirstTdScorers(games: ScoreGame[]): Promise<Record<string, FirstTdScorer | null>> {
  const entries = await Promise.all(
    games
      .filter((g) => g.state !== "pre")
      .map(async (game) => {
        const ttl = game.state === "post" ? HOUR : undefined;
        try {
          const td = await getFirstTouchdown(game.id, ttl);
          if (!td) return [game.id, null] as const;
          // The play text leads with the scorer's name, e.g. "Chuba Hubbard 3 Yd Rush (Ryan Fitzgerald Kick)".
          const text = td.description.replace(/\s*\(.*\)\s*$/, "");
          const stats = td.athleteId ? await getGameStats(game.id, "nfl", ttl).catch(() => null) : null;
          const player = td.athleteId ? stats?.players[td.athleteId] : undefined;
          const name = player?.name ?? /^(.+?)\s+\d+\s+Yd/i.exec(text)?.[1] ?? text;
          const how = text.startsWith(name) ? text.slice(name.length).trim() : "";
          return [game.id, { athleteId: td.athleteId, name, team: player?.team ?? td.team, how, quarter: td.quarter, clock: td.clock }] as const;
        } catch {
          return null;
        }
      }),
  );
  return Object.fromEntries(entries.filter((e) => e !== null));
}
