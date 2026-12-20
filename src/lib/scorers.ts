import { listPredictions, type PickSource } from "./db";
import { getAthletePosition, getFirstTouchdown, getGameStats, getNflPositions, headshotUrl, playerUrl, type ScoreGame } from "./espn";
import { isModel, type Model } from "./labels";

const HOUR = 60 * 60 * 1000;
const FULLBACKS = new Set(["FB", "HB"]);

export type TdScorer = {
  athleteId: string;
  name: string;
  team: string;
  /** Roster position, with fullbacks counted as RB; null when ESPN doesn't say. */
  position: string | null;
  headshot: string | null;
  /** The player's ESPN page; null when there's no ESPN player to link to. */
  espnUrl: string | null;
  /** Rushing plus receiving touchdowns, as the touchdowns market counts them. */
  touchdowns: number;
  rushTd: number;
  recTd: number;
  game: string;
  live: boolean;
};

/**
 * Everyone with a rushing or receiving touchdown in the week's started games, as the anytime
 * touchdown market counts them (so no passing, return or defensive scores), most first. A finished game's box score is cached for an hour; a live one refreshes with the page.
 * A game whose box score can't be fetched is skipped and named in `problem`.
 */
export async function getTdScorers(games: ScoreGame[]): Promise<{ scorers: TdScorer[]; problem: string | null }> {
  const started = games.filter((g) => g.state !== "pre");
  const failed: string[] = [];
  const perGame = await Promise.all(
    started.map(async (game) => {
      try {
        const stats = await getGameStats(game.id, "nfl", game.state === "post" ? HOUR : undefined);
        return Object.entries(stats.players)
          .map(([athleteId, p]): TdScorer => ({
            athleteId,
            name: p.name,
            team: p.team,
            position: null,
            headshot: headshotUrl(athleteId, "nfl"),
            espnUrl: playerUrl(athleteId, "nfl"),
            touchdowns: p.line.rushTd + p.line.recTd,
            rushTd: p.line.rushTd,
            recTd: p.line.recTd,
            game: game.label,
            live: game.state === "in",
          }))
          .filter((p) => p.touchdowns >= 1);
      } catch {
        failed.push(game.label);
        return [];
      }
    }),
  );
  // Box scores carry no positions, so they come from the league's rosters (cached for hours), and
  // from the player's own page for anyone no longer on one.
  const positions = await getNflPositions().catch(() => new Map<string, string>());
  const found = await Promise.all(
    perGame.flat().map(async (p) => {
      const position = positions.get(p.athleteId) ?? (await getAthletePosition(p.athleteId).catch(() => null));
      return { ...p, position: position && (FULLBACKS.has(position) ? "RB" : position) };
    }),
  );
  const scorers = found.sort((a, b) => b.touchdowns - a.touchdowns || a.game.localeCompare(b.game) || a.name.localeCompare(b.name));
  return { scorers, problem: failed.length ? `Couldn't load the box score for ${failed.join(", ")}.` : null };
}

/** What a prediction can be about: 2+ rushing and receiving TDs, or the game's first TD of any kind. */
export const PREDICTION_MARKETS = ["two_plus_td", "first_td"] as const;
export type PredictionMarket = (typeof PREDICTION_MARKETS)[number];

export type Prediction = {
  id: string;
  market: PredictionMarket;
  athleteId: string;
  name: string;
  team: string;
  headshot: string | null;
  /** The player's ESPN page; null when there's no ESPN player to link to. */
  espnUrl: string | null;
  game: string;
  /** The game's kickoff, an ISO timestamp. */
  kickoff: string;
  probability: number;
  note: string | null;
  /** The pages the note's evidence came from, shown on the back of the card. */
  sources: PickSource[];
  model: Model | null;
  /** What happened so far, once the game has started: "1 TD" for a 2+ pick, the first scorer's name for a first-TD pick. */
  result: string | null;
  /** Pending before kickoff, live until decided, then hit or missed. */
  status: "pending" | "live" | "hit" | "missed";
};

/**
 * The week's predictions, graded as their games go. A 2+ TD pick hits as soon as the player reaches
 * two and misses if his game ends short. A first-TD pick is decided by the game's first touchdown
 * (from `firstTd`, getFirstTdScorers' result), and misses if the game ends without one. A pick
 * whose game data can't be read stays live.
 */
export async function getPredictions(
  games: ScoreGame[],
  firstTd: Record<string, FirstTdScorer | null>,
): Promise<Prediction[]> {
  const byId = new Map(games.map((g) => [g.id, g]));
  const rows = (await listPredictions([...byId.keys()])).filter((row) =>
    (PREDICTION_MARKETS as readonly string[]).includes(row.market),
  );
  return Promise.all(
    rows.map(async (row): Promise<Prediction> => {
      const game = byId.get(row.event_id)!;
      const market = row.market as PredictionMarket;
      let result: string | null = null;
      let status: Prediction["status"] = game.state === "pre" ? "pending" : "live";

      if (game.state !== "pre" && market === "two_plus_td") {
        const stats = await getGameStats(game.id, "nfl", game.state === "post" ? HOUR : undefined).catch(() => null);
        if (stats) {
          const line = stats.players[row.athlete_id]?.line;
          const touchdowns = line ? line.rushTd + line.recTd : 0;
          result = `${touchdowns} TD`;
          if (touchdowns >= 2) status = "hit";
          else if (game.state === "post") status = "missed";
        }
      }

      if (game.state !== "pre" && market === "first_td" && row.event_id in firstTd) {
        const scorer = firstTd[row.event_id];
        if (scorer) {
          result = scorer.name;
          status = scorer.athleteId === row.athlete_id ? "hit" : "missed";
        } else if (game.state === "post") {
          result = "No touchdowns";
          status = "missed";
        }
      }

      return {
        id: row.id,
        market,
        athleteId: row.athlete_id,
        name: row.player_name,
        team: row.team_abbr,
        headshot: headshotUrl(row.athlete_id, "nfl"),
        espnUrl: playerUrl(row.athlete_id, "nfl"),
        game: game.label,
        kickoff: game.date,
        probability: row.probability,
        note: row.note,
        sources: row.sources,
        model: isModel(row.model) ? row.model : null,
        result,
        status,
      };
    }),
  );
}

export type FirstTdScorer = {
  athleteId: string | null;
  name: string;
  /** The scorer's ESPN page; null when the play didn't name an athlete id. */
  espnUrl: string | null;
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
          return [game.id, { athleteId: td.athleteId, name, espnUrl: td.athleteId ? playerUrl(td.athleteId, "nfl") : null, team: player?.team ?? td.team, how, quarter: td.quarter, clock: td.clock }] as const;
        } catch {
          return null;
        }
      }),
  );
  return Object.fromEntries(entries.filter((e) => e !== null));
}

/** Distinct rushing/receiving TD scorer count per (eventId -> teamAbbr -> count). */
export function distinctScorersByGame(
  games: { id: string; label: string; away: { abbr: string }; home: { abbr: string } }[],
  scorers: TdScorer[],
): Record<string, Record<string, number>> {
  const byLabel = new Map(games.map((g) => [g.label, g]));
  const out: Record<string, Record<string, number>> = {};
  for (const s of scorers) {
    const g = byLabel.get(s.game);
    if (!g) continue;
    out[g.id] ??= { [g.away.abbr]: 0, [g.home.abbr]: 0 };
    out[g.id][s.team] = (out[g.id][s.team] ?? 0) + 1;
  }
  return out;
}
