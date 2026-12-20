import "server-only";

import { listPlayers, listTargets, type TargetRow } from "./db";
import { getGameStats, getInjuries, getNbaRecentGames, getScoreboard, headshotUrl, playerUrl, type Game, type RecentGame } from "./espn";
import type { GameState } from "./grade";
import type { PlayerLine, Sport } from "./stats";

const RECENT_GAMES = 5;

export type WatchLine = Pick<PlayerLine, "pts" | "reb" | "ast" | "threes" | "stl" | "blk" | "tov">;

export type WatchGame = {
  id: string;
  /** e.g. "vs DEN" or "@ LAL", from the player's side. */
  matchup: string;
  date: string;
  state: GameState;
  detail: string;
  /** "ATL 98 · DEN 102" once the game has started. */
  score: string | null;
};

export type WatchPlayer = {
  athleteId: string;
  name: string;
  position: string | null;
  team: string;
  teamLogo: string;
  headshot: string | null;
  /** The player's ESPN page; null when there's no ESPN player to link to. */
  espnUrl: string | null;
  notes: string | null;
  /** Today's game, or null when the team has none. */
  game: WatchGame | null;
  /** The player's line in today's game once it has started; null if they haven't appeared. */
  line: WatchLine | null;
  injury: { status: string; detail: string | null } | null;
  recent: { date: string | null; opponent: string; result: string | null; minutes: number; line: WatchLine }[];
  averages: (WatchLine & { minutes: number; games: number }) | null;
};

/** A player on the blacklist or NFL watchlist. */
export type ListedPlayer = Pick<WatchPlayer, "athleteId" | "name" | "position" | "team" | "teamLogo" | "headshot" | "espnUrl" | "notes"> & {
  sport: Sport;
};

export type BlacklistedPlayer = ListedPlayer;

export type Watchlist = {
  /** The NBA day shown, YYYY-MM-DD. */
  date: string | null;
  targets: TargetRow[];
  players: WatchPlayer[];
  nflPlayers: ListedPlayer[];
  blacklist: BlacklistedPlayer[];
  anyLive: boolean;
  problems: string[];
  fetchedAt: string;
};

const pick = (line: PlayerLine): WatchLine => ({
  pts: line.pts,
  reb: line.reb,
  ast: line.ast,
  threes: line.threes,
  stl: line.stl,
  blk: line.blk,
  tov: line.tov,
});

function average(games: RecentGame[]): Watchlist["players"][number]["averages"] {
  if (games.length === 0) return null;
  const mean = (get: (g: RecentGame) => number) => Math.round((games.reduce((sum, g) => sum + get(g), 0) / games.length) * 10) / 10;
  return {
    pts: mean((g) => g.line.pts),
    reb: mean((g) => g.line.reb),
    ast: mean((g) => g.line.ast),
    threes: mean((g) => g.line.threes),
    stl: mean((g) => g.line.stl),
    blk: mean((g) => g.line.blk),
    tov: mean((g) => g.line.tov),
    minutes: mean((g) => g.minutes),
    games: games.length,
  };
}

function toWatchGame(game: Game, team: string): WatchGame {
  const home = game.home.abbr === team;
  return {
    id: game.id,
    matchup: home ? `vs ${game.away.abbr}` : `@ ${game.home.abbr}`,
    date: game.date,
    state: game.state,
    detail: game.detail,
    score: game.state === "pre" ? null : `${game.away.abbr} ${game.away.score} · ${game.home.abbr} ${game.home.score}`,
  };
}

// The order games are worth looking at: live, then still to tip off, then finished, then no game.
const STATE_RANK: Record<GameState, number> = { in: 0, pre: 1, post: 2 };

/** The watchlist, game-day targets, and blacklist joined with today's NBA games, injuries and recent form. */
export async function getWatchlist(): Promise<Watchlist> {
  const problems: string[] = [];
  const [rows, nflRows, blocked, targets, slate] = await Promise.all([
    listPlayers("watchlist", "nba"),
    listPlayers("watchlist", "nfl"),
    listPlayers("blacklist"),
    listTargets().catch((error: Error) => {
      problems.push(`Targets unavailable: ${error.message}`);
      return [] as TargetRow[];
    }),
    getScoreboard("nba").catch((error: Error) => {
      problems.push(`Today's NBA scoreboard unavailable: ${error.message}`);
      return { date: null, games: [] as Game[] };
    }),
  ]);

  const players = await Promise.all(
    rows.map(async (row): Promise<WatchPlayer> => {
      const game = slate.games.find((g) => g.home.abbr === row.team_abbr || g.away.abbr === row.team_abbr) ?? null;
      const [stats, injuries, recent] = await Promise.all([
        game && game.state !== "pre"
          ? getGameStats(game.id, "nba").catch((error: Error) => {
              problems.push(`${game.label} box score unavailable: ${error.message}`);
              return null;
            })
          : null,
        getInjuries(row.team_abbr, "nba").catch(() => null),
        getNbaRecentGames(row.athlete_id, RECENT_GAMES).catch((error: Error) => {
          problems.push(`${row.player_name}'s game log unavailable: ${error.message}`);
          return [] as RecentGame[];
        }),
      ]);
      // ESPN's injury report has no athlete ids, so it is matched by name.
      const injury = injuries?.injuries.find((i: { name: string }) => i.name === row.player_name);
      const line = stats?.players[row.athlete_id]?.line;
      return {
        athleteId: row.athlete_id,
        name: row.player_name,
        position: row.player_position,
        team: row.team_abbr,
        teamLogo: `/team-logos/nba/${row.team_abbr.toLowerCase()}.png`,
        headshot: headshotUrl(row.athlete_id, "nba"),
        espnUrl: playerUrl(row.athlete_id, "nba"),
        notes: row.notes,
        game: game && toWatchGame(game, row.team_abbr),
        line: line ? pick(line) : null,
        injury: injury ? { status: injury.status, detail: injury.injury } : null,
        // A game finished today shows above, so it isn't repeated in the recent games.
        recent: recent.filter((g) => !game || g.date !== game.date).map((g) => ({ ...g, line: pick(g.line) })),
        averages: average(recent),
      };
    }),
  );

  players.sort((a, b) => {
    const rank = (p: WatchPlayer) => (p.game ? STATE_RANK[p.game.state] : 3);
    return rank(a) - rank(b) || (a.game && b.game ? Date.parse(a.game.date) - Date.parse(b.game.date) : 0) || a.name.localeCompare(b.name);
  });

  const toListed = (row: (typeof blocked)[number]): ListedPlayer => ({
    sport: row.sport,
    athleteId: row.athlete_id,
    name: row.player_name,
    position: row.player_position,
    team: row.team_abbr,
    teamLogo: `/team-logos/${row.sport}/${row.team_abbr.toLowerCase()}.png`,
    headshot: headshotUrl(row.athlete_id, row.sport),
    espnUrl: playerUrl(row.athlete_id, row.sport),
    notes: row.notes,
  });

  return {
    date: slate.date,
    targets,
    players,
    nflPlayers: nflRows.map(toListed),
    blacklist: blocked.map(toListed),
    anyLive: players.some((p) => p.game?.state === "in"),
    problems,
    fetchedAt: new Date().toISOString(),
  };
}
