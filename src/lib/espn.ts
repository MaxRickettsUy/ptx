// ESPN's public JSON endpoints are undocumented and can change without notice.
// Everything that touches their response shapes lives in this file so a different
// stats provider can replace it without touching the rest of the app.

import type { GameState } from "./grade";
import { EMPTY_LINE, type DefenseLine, type PlayerLine, type Sport } from "./stats";

// ESPN files each league under its sport: football/nfl, basketball/nba.
const LEAGUES: Record<Sport, { sport: string; league: string }> = {
  nfl: { sport: "football", league: "nfl" },
  nba: { sport: "basketball", league: "nba" },
};

const site = (sport: Sport) => `https://site.api.espn.com/apis/site/v2/sports/${LEAGUES[sport].sport}/${LEAGUES[sport].league}`;
const WEB = "https://site.web.api.espn.com/apis/common/v3";
const CORE = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export type TeamSide = { id: string; abbr: string; score: number };

export type Game = {
  id: string;
  label: string;
  date: string;
  week: number | null;
  state: GameState;
  detail: string;
  /** The period being played (or last played): 1 to 4, then 5 and up for overtime. Null before kickoff. */
  period: number | null;
  home: TeamSide;
  away: TeamSide;
};

export type PlayerSummary = {
  athleteId: string;
  name: string;
  position: string | null;
  team: string | null;
  jersey: string | null;
};

export type GameStats = {
  game: Game;
  players: Record<string, { name: string; team: string; line: PlayerLine; minutes?: number }>;
  /** Each NFL team's defense and special teams, by abbreviation. Empty for the NBA. */
  defenses: Record<string, DefenseLine>;
};

export type QuarterStats = {
  /** How many of the four quarters have finished. */
  quartersDone: number;
  /** One stat line per period for each player: index 0 is the first quarter, and overtime follows the fourth. */
  players: Record<string, PlayerLine[]>;
};

/* eslint-disable @typescript-eslint/no-explicit-any */

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { expires: Date.now() + ttl, value });
  value.catch(() => cache.delete(key));
  return value;
}

/** Drops cached responses whose key starts with `prefix`, so the next read goes back to ESPN. */
function forget(prefix: string) {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key);
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15 * SECOND) });
  if (!res.ok) throw new Error(`ESPN responded ${res.status} for ${url}`);
  return res.json();
}

function num(value: unknown): number {
  const n = Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : 0;
}

function toGame(competition: any, week: number | null): Game {
  const side = (homeAway: "home" | "away"): TeamSide => {
    const c = competition.competitors.find((x: any) => x.homeAway === homeAway);
    return { id: String(c.team.id), abbr: c.team.abbreviation, score: num(c.score) };
  };
  const home = side("home");
  const away = side("away");
  const type = competition.status?.type ?? {};
  return {
    id: String(competition.id),
    label: `${away.abbr} @ ${home.abbr}`,
    date: competition.date,
    week,
    state: (type.state as GameState) ?? "pre",
    detail: type.shortDetail ?? type.description ?? "",
    period: type.state === "pre" ? null : num(competition.status?.period) || null,
    home,
    away,
  };
}

/**
 * A team's logo on ESPN's image CDN, in the version drawn for dark backgrounds. The app serves
 * copies from public/team-logos instead; `pnpm logos` downloads them from here.
 */
export function espnTeamLogoUrl(abbr: string, sport: Sport, size = 128): string {
  const team = encodeURIComponent(abbr.toLowerCase());
  return `https://a.espncdn.com/combiner/i?img=/i/teamlogos/${sport}/500-dark/${team}.png&w=${size}&h=${size}`;
}

/** Square headshot from ESPN's image CDN, or null for ids that aren't real ESPN athletes. */
/** The player's page on espn.com, or null for an id that isn't ESPN's (the simulated game's players). */
export function playerUrl(athleteId: string, sport: Sport): string | null {
  if (!/^\d+$/.test(athleteId)) return null;
  return `https://www.espn.com/${sport}/player/_/id/${athleteId}`;
}

// Pages on espn.com behind the API data the research tools return, for citing a pick's sources.

/** The player's game log page, or null for an id that isn't ESPN's. */
export function gameLogUrl(athleteId: string, sport: Sport): string | null {
  if (!/^\d+$/.test(athleteId)) return null;
  return `https://www.espn.com/${sport}/player/gamelog/_/id/${athleteId}`;
}

/** The game's page, which carries its odds before kickoff and its box score after. */
export function gameUrl(eventId: string, sport: Sport): string {
  return `https://www.espn.com/${sport}/game/_/gameId/${encodeURIComponent(eventId)}`;
}

/** A team's injury report page. */
export function teamInjuriesUrl(abbr: string, sport: Sport): string {
  return `https://www.espn.com/${sport}/team/injuries/_/name/${encodeURIComponent(abbr.toLowerCase())}`;
}

/** A team's schedule page, with every result this season. */
export function teamScheduleUrl(abbr: string, sport: Sport): string {
  return `https://www.espn.com/${sport}/team/schedule/_/name/${encodeURIComponent(abbr.toLowerCase())}`;
}

export function headshotUrl(athleteId: string, sport: Sport, size = 96): string | null {
  if (!/^\d+$/.test(athleteId)) return null;
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/${sport}/players/full/${athleteId}.png&w=${size}&h=${size}&scale=crop`;
}

// NFL postseason rounds mapped to UI week numbers 19–22 (ESPN skips week 4 for Pro Bowl).
export const NFL_POSTSEASON_ROUNDS = [
  { week: 19, espnWeek: 1, label: "Wild Card" },
  { week: 20, espnWeek: 2, label: "Divisional" },
  { week: 21, espnWeek: 3, label: "Conference" },
  { week: 22, espnWeek: 5, label: "Super Bowl" },
] as const;

export function nflWeekLabel(week: number): string {
  const post = NFL_POSTSEASON_ROUNDS.find((r) => r.week === week);
  return post ? post.label : `Week ${week}`;
}

function nflWeekQuery(week?: number): string {
  if (!week) return "";
  const post = NFL_POSTSEASON_ROUNDS.find((r) => r.week === week);
  if (post) return `?seasontype=3&week=${post.espnWeek}`;
  return `?seasontype=2&week=${week}`;
}

function nflUiWeekFromData(data: any, requested?: number): number {
  if (requested) return requested;
  const espnWeek = data.week?.number ?? 0;
  if (data.season?.type === 3) {
    const found = NFL_POSTSEASON_ROUNDS.find((r) => r.espnWeek === espnWeek);
    return found ? found.week : 19;
  }
  return espnWeek;
}

// The NFL slate is a week (regular season 1–18, postseason 19–22); the NBA's is one day, as YYYYMMDD.
function scoreboardData(sport: Sport, when: { week?: number; date?: string } = {}, ttl = 15 * SECOND): Promise<any> {
  const query = sport === "nfl" && when.week ? nflWeekQuery(when.week) : when.date ? `?dates=${when.date}` : "";
  const key = `scoreboard:${sport}:${when.week ?? when.date ?? "current"}:${ttl}`;
  return cached(key, ttl, () => getJson(`${site(sport)}/scoreboard${query}`));
}

/** Forgets cached scoreboards: one NFL week (and current), all NFL weeks, or NBA scoreboards. */
export function forgetScoreboards(week?: number, sport: Sport = "nfl") {
  if (sport === "nba") return forget("scoreboard:nba:");
  if (week === undefined) return forget("scoreboard:nfl:");
  forget(`scoreboard:nfl:${week}:`);
  forget("scoreboard:nfl:current:");
}

/**
 * One slate of games: an NFL week (defaulting to the current one), or an NBA day as YYYY-MM-DD
 * (defaulting to ESPN's today). `week` is null for the NBA.
 */
export async function getScoreboard(
  sport: Sport,
  when: { week?: number; date?: string } = {},
  ttl?: number,
): Promise<{ season: number | null; week: number | null; date: string | null; games: Game[] }> {
  const date = when.date?.replaceAll("-", "");
  const data = await scoreboardData(sport, { week: when.week, date }, ttl);
  const weekNumber: number | null = sport === "nfl" ? (data.week?.number ?? when.week ?? 0) : null;
  const games: Game[] = (data.events ?? []).map((event: any) => toGame(event.competitions[0], weekNumber));
  return { season: data.season?.year ?? null, week: weekNumber, date: data.day?.date ?? when.date ?? null, games };
}

export type ScoreTeam = TeamSide & { name: string; record: string | null; quarters: number[] };

export type ScoreGame = Omit<Game, "home" | "away"> & {
  home: ScoreTeam;
  away: ScoreTeam;
  total: number;
  /** The book's projected combined points. The scoreboard only carries it before kickoff; src/lib/totals.ts fills it in after. */
  overUnder: number | null;
  /** The home team's point spread, negative when the home side is favoured; carried like overUnder. */
  spread: number | null;
  /** True when the game is played in an indoor/dome venue per ESPN. */
  indoor?: boolean;
};

export type WeekScores = {
  /** The year the season started. */
  season: number;
  week: number;
  weekLabel: string;
  /** The regular-season or postseason week being played now, or null in offseason. */
  currentWeek: number | null;
  /** How many weeks the regular season has (18). Postseason rounds live in postseasonWeeks. */
  weeks: number;
  postseasonWeeks: { week: number; label: string }[];
  games: ScoreGame[];
  /** Abbreviations of the teams with no game this week. */
  byes: string[];
};

export type DayScores = {
  /** YYYY-MM-DD in US Eastern time. */
  date: string;
  games: ScoreGame[];
};

function parseScoreGames(events: any[], weekNumber: number | null): ScoreGame[] {
  return (events ?? []).map((event: any): ScoreGame => {
    const competition = event.competitions[0];
    const game = toGame(competition, weekNumber);
    const side = (base: TeamSide): ScoreTeam => {
      const c = competition.competitors.find((x: any) => String(x.team.id) === base.id);
      return {
        ...base,
        name: c.team.shortDisplayName ?? c.team.displayName ?? base.abbr,
        record: c.records?.[0]?.summary ?? null,
        quarters: (c.linescores ?? []).map((l: any) => num(l.value)),
      };
    };
    const odds = competition.odds?.[0];
    return {
      ...game,
      home: side(game.home),
      away: side(game.away),
      total: game.home.score + game.away.score,
      overUnder: typeof odds?.overUnder === "number" ? odds.overUnder : null,
      spread: typeof odds?.spread === "number" ? odds.spread : null,
      indoor: Boolean(competition.venue?.indoor),
    };
  });
}

/**
 * Every game in an NFL week (1–18 regular season, 19–22 playoffs), with each side's points by quarter.
 * Defaults to the current week.
 */
export async function getWeekScores(week?: number, ttl?: number): Promise<WeekScores> {
  const [data, current] = await Promise.all([scoreboardData("nfl", { week }, ttl), week ? scoreboardData("nfl") : null]);
  const now = current ?? data;
  const weekNumber = nflUiWeekFromData(data, week);
  const regular = (data.leagues?.[0]?.calendar ?? []).find((c: any) => String(c.value) === "2");
  const games = parseScoreGames(data.events ?? [], weekNumber);
  const currentWeek =
    now.season?.type === 2
      ? (now.week?.number ?? null)
      : now.season?.type === 3
        ? nflUiWeekFromData(now)
        : null;

  return {
    season: data.season?.year ?? now.season?.year,
    week: weekNumber,
    weekLabel: nflWeekLabel(weekNumber),
    currentWeek,
    weeks: regular?.entries?.length || 18,
    postseasonWeeks: NFL_POSTSEASON_ROUNDS.map(({ week: w, label }) => ({ week: w, label })),
    games,
    byes: (data.week?.teamsOnBye ?? []).map((t: any) => t.abbreviation),
  };
}

/** Every NBA game on a given YYYY-MM-DD (US Eastern) day, defaulting to ESPN's today. */
export async function getNbaDayScores(date?: string, ttl?: number): Promise<DayScores> {
  const compact = date?.replaceAll("-", "");
  const data = await scoreboardData("nba", { date: compact }, ttl);
  const resolvedDate: string = data.day?.date ?? date ?? new Date().toISOString().slice(0, 10);
  return {
    date: resolvedDate,
    games: parseScoreGames(data.events ?? [], null),
  };
}

/**
 * An NFL game's closing over/under and spread (the lines at kickoff), from ESPN's odds feed, which
 * keeps them after the game unlike the scoreboard. The spread is the home team's, as on the
 * scoreboard, and null when the feed has none. Null when ESPN has no total for the game.
 */
export async function getClosingLine(
  eventId: string,
): Promise<{ overUnder: number; spread: number | null; provider: string | null } | null> {
  const data = await cached(`odds:nfl:${eventId}`, 60 * 60 * SECOND, () =>
    getJson(`${CORE}/events/${encodeURIComponent(eventId)}/competitions/${encodeURIComponent(eventId)}/odds`),
  );
  for (const item of data.items ?? []) {
    const value = Number(item.close?.total?.american ?? item.overUnder);
    if (!(Number.isFinite(value) && value > 0)) continue;
    // A pick'em comes through as text, not a number; fall back to the item's own spread then.
    const spreads = [item.homeTeamOdds?.close?.pointSpread?.american, item.spread].map(Number).filter(Number.isFinite);
    return { overUnder: value, spread: spreads[0] ?? null, provider: item.provider?.name ?? null };
  }
  return null;
}

type BoxFields = Record<string, (line: PlayerLine, raw: string) => void>;

// Maps the NFL boxscore's per-category `keys` onto our flat stat line.
const NFL_BOX_FIELDS: Record<string, BoxFields> = {
  passing: {
    "completions/passingAttempts": (line, raw) => {
      const [cmp, att] = raw.split("/");
      line.passCmp = num(cmp);
      line.passAtt = num(att);
    },
    passingYards: (line, raw) => void (line.passYds = num(raw)),
    passingTouchdowns: (line, raw) => void (line.passTd = num(raw)),
    interceptions: (line, raw) => void (line.passInt = num(raw)),
  },
  rushing: {
    rushingAttempts: (line, raw) => void (line.rushAtt = num(raw)),
    rushingYards: (line, raw) => void (line.rushYds = num(raw)),
    rushingTouchdowns: (line, raw) => void (line.rushTd = num(raw)),
  },
  receiving: {
    receptions: (line, raw) => void (line.rec = num(raw)),
    receivingYards: (line, raw) => void (line.recYds = num(raw)),
    receivingTouchdowns: (line, raw) => void (line.recTd = num(raw)),
    longReception: (line, raw) => void (line.recLong = num(raw)),
    receivingTargets: (line, raw) => void (line.targets = num(raw)),
  },
  fumbles: {
    fumblesLost: (line, raw) => void (line.fumLost = num(raw)),
  },
  kicking: {
    "fieldGoalsMade/fieldGoalAttempts": (line, raw) => void (line.fgMade = num(raw.split("/")[0])),
    totalKickingPoints: (line, raw) => void (line.kickPts = num(raw)),
  },
};

// The NBA boxscore has a single, unnamed category holding every column.
const NBA_BOX_FIELDS: BoxFields = {
  points: (line, raw) => void (line.pts = num(raw)),
  rebounds: (line, raw) => void (line.reb = num(raw)),
  assists: (line, raw) => void (line.ast = num(raw)),
  steals: (line, raw) => void (line.stl = num(raw)),
  blocks: (line, raw) => void (line.blk = num(raw)),
  turnovers: (line, raw) => void (line.tov = num(raw)),
  "threePointFieldGoalsMade-threePointFieldGoalsAttempted": (line, raw) => void (line.threes = num(raw.split("-")[0])),
};

const boxFields = (sport: Sport, category: string | null): BoxFields | undefined =>
  sport === "nba" ? NBA_BOX_FIELDS : NFL_BOX_FIELDS[category ?? ""];

function summaryData(eventId: string, sport: Sport, ttl = 15 * SECOND): Promise<any> {
  return cached(`summary:${sport}:${eventId}`, ttl, () => getJson(`${site(sport)}/summary?event=${encodeURIComponent(eventId)}`));
}

/** A game's box score. A finished game can pass a longer `ttl`, since its stats won't change. */
export async function getGameStats(eventId: string, sport: Sport, ttl = 15 * SECOND): Promise<GameStats> {
  return cached(`stats:${sport}:${eventId}`, ttl, async () => {
    const data = await summaryData(eventId, sport, ttl);
    const game = toGame(data.header.competitions[0], data.header.week ?? null);
    const players: GameStats["players"] = {};

    for (const team of data.boxscore?.players ?? []) {
      for (const category of team.statistics ?? []) {
        const fields = boxFields(sport, category.name);
        if (!fields) continue;
        const keys: string[] = category.keys ?? [];
        for (const row of category.athletes ?? []) {
          const id = String(row.athlete.id);
          players[id] ??= {
            name: row.athlete.displayName,
            team: team.team.abbreviation,
            line: { ...EMPTY_LINE },
          };
          keys.forEach((key, i) => {
            const raw = String(row.stats[i] ?? "");
            if (sport === "nba" && key === "minutes" && !row.didNotPlay) {
              players[id].minutes = Math.round(num(raw));
            }
            fields[key]?.(players[id].line, raw);
          });
        }
      }
    }
    return { game, players, defenses: sport === "nfl" ? defenseLines(data, game) : {} };
  });
}

// A team's D/ST line comes from its box-score category totals. defensiveTouchdowns already counts
// interception and fumble returns, so only the kick and punt return scores are added to it.
// Fumble recoveries are the opponent's fumbles lost: the team's own fumblesRecovered also counts
// the offense falling on its own fumbles.
function defenseLines(data: any, game: Game): Record<string, DefenseLine> {
  const teamStat = (abbr: string, name: string) =>
    num((data.boxscore?.teams ?? []).find((t: any) => t.team.abbreviation === abbr)?.statistics?.find((s: any) => s.name === name)?.displayValue);
  const lines: Record<string, DefenseLine> = {};

  for (const team of [game.home, game.away]) {
    const opponent = team === game.home ? game.away : game.home;
    const box = (data.boxscore?.players ?? []).find((t: any) => t.team.abbreviation === team.abbr);
    const total = (category: string, key: string) => {
      const c = (box?.statistics ?? []).find((x: any) => x.name === category);
      return num(c?.totals?.[(c.keys ?? []).indexOf(key)]);
    };
    lines[team.abbr] = {
      pointsAllowed: opponent.score,
      sacks: total("defensive", "sacks"),
      interceptions: total("interceptions", "interceptions"),
      fumblesRecovered: teamStat(opponent.abbr, "fumblesLost"),
      touchdowns:
        total("defensive", "defensiveTouchdowns") +
        total("kickReturns", "kickReturnTouchdowns") +
        total("puntReturns", "puntReturnTouchdowns"),
    };
  }
  return lines;
}

// Yards between two spots as the play-by-play writes them: "BLT 41", or a bare "50" at midfield.
function yardsBetween(a: string, b: string): number {
  const [sideA, atA] = a.includes(" ") ? a.split(" ") : [null, a];
  const [sideB, atB] = b.includes(" ") ? b.split(" ") : [null, b];
  const acrossMidfield = sideA !== null && sideB !== null && sideA !== sideB;
  return acrossMidfield ? 100 - num(atA) - num(atB) : Math.abs(num(atA) - num(atB));
}

const SPOT = String.raw`((?:[A-Z]+ )?\d+)`;

function creditedYards(play: any, full: string, text: string): number {
  // On a fumbled snap the yardage that counts is the pass that followed it.
  const described = text.slice(Math.max(0, text.search(/\bpass\b/i)));
  const gain = /for (-?\d+) yards?/i.exec(described);
  const yards = gain ? num(gain[1]) : /for no gain/i.test(described) ? 0 : num(play.statYardage);

  // A foul by the offense during the play is marked off from where it happened, and the
  // ball carrier is only credited up to that spot.
  const foulAt = new RegExp(`penalty on .*?enforced at ${SPOT}`, "i").exec(full)?.[1];
  if (!foulAt) return yards;
  const endedAt = new RegExp(`(?:to|at) ${SPOT} for`).exec(described)?.[1];
  if (endedAt) return yards - yardsBetween(endedAt, foulAt);

  // A touchdown run that was called back names no end spot, but it ended on the goal line.
  // The foul was either N yards out or 100 - N; only count it when one of those fits the run.
  const out = num(foulAt.split(" ").at(-1));
  const fits = [out, 100 - out].filter((n) => n <= yards);
  return /touchdown/i.test(text) && fits.length === 1 ? yards - fits[0] : yards;
}

// The box score only carries game totals, so quarter-by-quarter lines are rebuilt from the
// play-by-play. That can drift from the official totals on odd plays (laterals, fumbles, stat
// corrections), so callers should check the quarters still add up to the box score.
export function quarterStatsFromPlays(plays: any[], finished: boolean): QuarterStats {
  const players: QuarterStats["players"] = {};
  const ended = new Set<number>();
  let latest = 0;

  for (const play of plays) {
    const period = num(play.period?.number);
    if (period < 1) continue;
    latest = Math.max(latest, period);
    if (/^End (Period|of Half|of Game)/i.test(play.type?.text ?? "")) ended.add(period);

    // After a replay reversal the corrected ruling follows the original one.
    const full: string = (play.text ?? "").split(/reversed\./i).at(-1);
    if (/no play/i.test(full)) continue;

    const lineFor = (athleteId: string): PlayerLine => {
      const periods = (players[athleteId] ??= []);
      while (periods.length < period) periods.push({ ...EMPTY_LINE });
      return periods[period - 1];
    };
    const who = (type: string): string[] =>
      (play.participants ?? [])
        .filter((p: any) => p.type === type)
        .map((p: any) => /athletes\/(\d+)/.exec(p.athlete?.$ref ?? "")?.[1])
        .filter(Boolean);

    if (/field goal is good/i.test(full)) {
      for (const id of who("kicker").slice(0, 1)) {
        lineFor(id).fgMade += 1;
        lineFor(id).kickPts += 3;
      }
    }
    if (/extra point is good/i.test(full)) {
      for (const id of who("kicker").slice(0, 1)) lineFor(id).kickPts += 1;
    }

    // A conversion try or a penalty tacked on the end describes something other than the play being counted.
    const text = full.split(/two-point conversion|penalty on/i)[0];
    const yards = creditedYards(play, full, text);
    const touchdown = play.scoringPlay === true && /touchdown/i.test(text);
    const scorers = touchdown ? who("scorer") : [];

    const [passer] = who("passer");
    const [rusher] = who("rusher");
    if (passer) {
      if (/sacked/i.test(text)) continue;
      const line = lineFor(passer);
      line.passAtt += 1;
      if (/intercepted/i.test(text)) {
        line.passInt += 1;
      } else if (!/incomplete|spiked/i.test(text)) {
        const [receiver] = who("receiver");
        line.passCmp += 1;
        // The passer gets the whole play when the catch is lateralled on; the receiver only his part.
        line.passYds += /lateral/i.test(text) ? num(play.statYardage) : yards;
        if (receiver) {
          lineFor(receiver).rec += 1;
          lineFor(receiver).recYds += yards;
          lineFor(receiver).recLong = Math.max(lineFor(receiver).recLong, yards);
          if (scorers.includes(receiver)) {
            lineFor(receiver).recTd += 1;
            line.passTd += 1;
          }
        }
      }
    } else if (rusher) {
      lineFor(rusher).rushAtt += 1;
      lineFor(rusher).rushYds += yards;
      if (scorers.includes(rusher)) lineFor(rusher).rushTd += 1;
    }
  }

  const quartersDone = finished ? 4 : Math.min(4, ended.has(latest) ? latest : latest - 1);
  return { quartersDone: Math.max(0, quartersDone), players };
}

export type FirstTouchdown = {
  /** Null when ESPN names no scorer on the play. */
  athleteId: string | null;
  description: string;
  /** The scoring team's abbreviation. */
  team: string | null;
  quarter: number | null;
  /** Time left in the quarter when it was scored, e.g. "12:35". */
  clock: string | null;
};

/**
 * An NFL game's first touchdown of any kind, offense, defense or return, or null when none has
 * been scored yet. On a touchdown pass the scorer is the receiver. The summary's scoring plays
 * don't name athletes, so the scorer comes from that one play in the play-by-play.
 */
export async function getFirstTouchdown(eventId: string, ttl?: number): Promise<FirstTouchdown | null> {
  const data = await summaryData(eventId, "nfl", ttl);
  const play = (data.scoringPlays ?? []).find(
    (p: any) => p.scoringType?.name === "touchdown" || p.scoringType?.abbreviation === "TD",
  );
  if (!play) return null;
  // A play never changes its scorer, and a reversed touchdown drops out of the scoring plays.
  return cached(`scorer:${eventId}:${play.id}`, 60 * MINUTE, async () => {
    const id = encodeURIComponent(eventId);
    const detail = await getJson(`${CORE}/events/${id}/competitions/${id}/plays/${encodeURIComponent(play.id)}`);
    const scorer = (detail.participants ?? []).find((p: any) => p.type === "scorer");
    return {
      athleteId: /athletes\/(\d+)/.exec(scorer?.athlete?.$ref ?? "")?.[1] ?? null,
      description: String(play.text ?? ""),
      team: play.team?.abbreviation ?? null,
      quarter: typeof play.period?.number === "number" ? play.period.number : null,
      clock: play.clock?.displayValue ?? null,
    };
  });
}

export async function getQuarterStats(eventId: string, finished: boolean): Promise<QuarterStats> {
  return cached(`plays:${eventId}:${finished}`, 15 * SECOND, async () => {
    const base = `${CORE}/events/${encodeURIComponent(eventId)}/competitions/${encodeURIComponent(eventId)}/plays?limit=400`;
    const first = await getJson(base);
    const plays: any[] = first.items ?? [];
    for (let page = 2; page <= num(first.pageCount); page++) {
      plays.push(...((await getJson(`${base}&page=${page}`)).items ?? []));
    }
    return quarterStatsFromPlays(plays, finished);
  });
}

export async function getTeams(sport: Sport): Promise<{ id: string; abbr: string; name: string }[]> {
  return cached(`teams:${sport}`, 24 * 60 * MINUTE, async () => {
    const data = await getJson(`${site(sport)}/teams`);
    return data.sports[0].leagues[0].teams.map((t: any) => ({
      id: String(t.team.id),
      abbr: t.team.abbreviation,
      name: t.team.displayName,
    }));
  });
}

async function resolveTeam(team: string, sport: Sport) {
  const teams = await getTeams(sport);
  const needle = team.trim().toLowerCase();
  const found =
    teams.find((t) => t.abbr.toLowerCase() === needle) ??
    teams.find((t) => t.name.toLowerCase().includes(needle));
  if (!found) {
    throw new Error(`Unknown team "${team}". Use an abbreviation such as ${teams.slice(0, 4).map((t) => t.abbr).join(", ")}.`);
  }
  return found;
}

export async function searchPlayers(query: string, sport: Sport): Promise<PlayerSummary[]> {
  const { sport: espnSport, league } = LEAGUES[sport];
  const url = `${WEB}/search?query=${encodeURIComponent(query)}&type=player&sport=${espnSport}&league=${league}&limit=8`;
  const data = await cached(`search:${sport}:${query.toLowerCase()}`, 10 * MINUTE, () => getJson(url));
  return (data.items ?? [])
    .filter((item: any) => item.isActive !== false)
    .map((item: any) => ({
      athleteId: String(item.id),
      name: item.displayName,
      position: item.position?.abbreviation ?? null,
      team: item.teamRelationships?.[0]?.core?.abbreviation ?? null,
      jersey: item.jersey ?? null,
    }));
}

// NFL props only cover skill positions and kickers; every NBA player can carry one.
const NFL_PROP_POSITIONS = new Set(["QB", "RB", "FB", "WR", "TE", "PK", "K"]);
const hasProps = (sport: Sport, position: string | undefined) => sport === "nba" || NFL_PROP_POSITIONS.has(position ?? "");

export async function getRoster(team: string, sport: Sport) {
  const resolved = await resolveTeam(team, sport);
  const data = await cached(`roster:${sport}:${resolved.id}`, 10 * MINUTE, () =>
    getJson(`${site(sport)}/teams/${resolved.id}/roster`),
  );
  // NFL rosters come grouped by unit (offense, injured reserve, practice squad); NBA rosters are one flat list.
  const groups: any[] = sport === "nfl" ? (data.athletes ?? []) : [{ position: "active", items: data.athletes ?? [] }];
  const players = groups
    .filter((group: any) => group.position !== "practiceSquad")
    .flatMap((group: any) =>
      (group.items ?? [])
        .filter((p: any) => hasProps(sport, p.position?.abbreviation))
        .map((p: any) => ({
          athleteId: String(p.id),
          name: p.displayName,
          position: p.position?.abbreviation ?? null,
          jersey: p.jersey ?? null,
          rosterStatus: group.position === "injuredReserveOrOut" ? "IR / out" : "active",
          injury: p.injuries?.[0]?.status ?? null,
        })),
    );
  return { team: resolved.abbr, players };
}

/**
 * Every NFL player on a roster (practice squads and injured reserve included) mapped to his position
 * abbreviation, e.g. "WR". Box scores don't carry positions, so this is how a stat line gets one.
 * Rosters are refetched every six hours.
 */
export async function getNflPositions(): Promise<Map<string, string>> {
  return cached("positions:nfl", 6 * 60 * MINUTE, async () => {
    const teams = await getTeams("nfl");
    const rosters = await Promise.all(
      teams.map((t) => cached(`roster:nfl:${t.id}`, 10 * MINUTE, () => getJson(`${site("nfl")}/teams/${t.id}/roster`))),
    );
    const positions = new Map<string, string>();
    for (const roster of rosters) {
      for (const group of roster.athletes ?? []) {
        for (const p of group.items ?? []) if (p.position?.abbreviation) positions.set(String(p.id), p.position.abbreviation);
      }
    }
    return positions;
  });
}

/** One NFL player's position, for someone no longer on any roster. Null when ESPN doesn't say. */
export async function getAthletePosition(athleteId: string): Promise<string | null> {
  if (!/^\d+$/.test(athleteId)) return null;
  const data = await cached(`athlete:nfl:${athleteId}`, 24 * 60 * MINUTE, () => getJson(`${CORE}/athletes/${athleteId}`));
  return data.position?.abbreviation ?? null;
}

export type LeagueInjury = { status: string; injury: string | null };

/**
 * Every tracked player currently on a league's injury report, keyed by `TEAM:lowercase name`
 * (and also by `lowercase name` for quick lookup). Reuses the same cached league injury payload.
 */
export async function getAllInjuries(sport: Sport): Promise<Map<string, LeagueInjury>> {
  const [data, teams] = await Promise.all([
    cached(`injuries:${sport}`, 10 * MINUTE, () => getJson(`${site(sport)}/injuries`)),
    getTeams(sport),
  ]);
  const abbrById = new Map(teams.map((t) => [t.id, t.abbr]));
  const map = new Map<string, LeagueInjury>();
  for (const entry of data.injuries ?? []) {
    const abbr = abbrById.get(String(entry.id));
    for (const item of entry.injuries ?? []) {
      const name = String(item.athlete?.displayName ?? "").toLowerCase();
      if (!name) continue;
      const info: LeagueInjury = { status: String(item.status ?? ""), injury: item.details?.type ?? null };
      if (abbr) map.set(`${abbr}:${name}`, info);
      map.set(name, info);
    }
  }
  return map;
}

export async function getInjuries(team: string, sport: Sport) {
  const resolved = await resolveTeam(team, sport);
  // One ~9MB payload covers the whole league, so keep it around for a while.
  const data = await cached(`injuries:${sport}`, 10 * MINUTE, () => getJson(`${site(sport)}/injuries`));
  const entry = (data.injuries ?? []).find((t: any) => String(t.id) === resolved.id);
  const injuries = (entry?.injuries ?? [])
    .filter((i: any) => hasProps(sport, i.athlete?.position?.abbreviation))
    .map((i: any) => ({
      name: i.athlete.displayName,
      position: i.athlete.position.abbreviation,
      status: i.status,
      injury: i.details?.type ?? null,
      updated: i.date,
      note: i.shortComment ?? null,
    }));
  return { team: resolved.abbr, injuries };
}

export async function getGameLog(athleteId: string, sport: Sport, options: { lastN?: number; season?: number } = {}) {
  const { lastN = 6, season } = options;
  const query = season ? `?season=${season}` : "";
  const { sport: espnSport, league } = LEAGUES[sport];
  const url = `${WEB}/sports/${espnSport}/${league}/athletes/${encodeURIComponent(athleteId)}/gamelog${query}`;
  const data = await cached(`gamelog:${sport}:${athleteId}:${season ?? "current"}`, 5 * MINUTE, () => getJson(url));
  const names: string[] = data.names ?? [];

  const games = (data.seasonTypes ?? [])
    .filter((s: any) => /regular|post/i.test(s.displayName ?? ""))
    .flatMap((s: any) => (s.categories ?? []).flatMap((c: any) => c.events ?? []))
    .map((row: any) => {
      const meta = data.events?.[row.eventId] ?? {};
      return {
        week: meta.week ?? null,
        date: meta.gameDate ?? null,
        opponent: `${meta.atVs ?? ""} ${meta.opponent?.abbreviation ?? "?"}`.trim(),
        result: meta.gameResult ? `${meta.gameResult} ${meta.score ?? ""}`.trim() : null,
        stats: Object.fromEntries(names.map((name, i) => [name, row.stats?.[i] ?? null])),
      };
    })
    .sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)))
    .slice(0, lastN);

  return { athleteId, season: season ?? "current", games };
}

// A player's game log names some NFL columns differently from the box score: passing comes as
// separate completions and attempts, and kicking as "made-attempts".
const NFL_GAMELOG_FIELDS: BoxFields = {
  ...NFL_BOX_FIELDS.rushing,
  ...NFL_BOX_FIELDS.receiving,
  completions: (line, raw) => void (line.passCmp = num(raw)),
  passingAttempts: (line, raw) => void (line.passAtt = num(raw)),
  passingYards: NFL_BOX_FIELDS.passing.passingYards,
  passingTouchdowns: NFL_BOX_FIELDS.passing.passingTouchdowns,
  interceptions: NFL_BOX_FIELDS.passing.interceptions,
  "fieldGoalsMade-fieldGoalAttempts": (line, raw) => void (line.fgMade = num(raw.split("-")[0])),
  totalKickingPoints: NFL_BOX_FIELDS.kicking.totalKickingPoints,
};

// The NBA game log calls rebounds "totalRebounds".
const NBA_GAMELOG_FIELDS: BoxFields = { ...NBA_BOX_FIELDS, totalRebounds: NBA_BOX_FIELDS.rebounds };

export type LoggedGame = {
  date: string | null;
  /** The opponent's abbreviation. */
  opponent: string;
  home: boolean;
  result: string | null;
  line: PlayerLine;
};

/**
 * Every game in a player's log for one season (this one unless `season` is given) as stat lines,
 * most recent first. Games he didn't play in aren't in the log.
 */
export async function getLoggedGames(athleteId: string, sport: Sport, season?: number): Promise<LoggedGame[]> {
  const { games } = await getGameLog(athleteId, sport, { lastN: 200, season });
  const fields = sport === "nba" ? NBA_GAMELOG_FIELDS : NFL_GAMELOG_FIELDS;
  return games.map((g: any) => {
    const line = { ...EMPTY_LINE };
    for (const [name, raw] of Object.entries(g.stats as Record<string, string | null>)) fields[name]?.(line, String(raw ?? ""));
    // The log's opponent reads "vs GB" at home and "@ ARI" away.
    const opponent = String(g.opponent);
    return { date: g.date, opponent: opponent.split(" ").at(-1) ?? opponent, home: opponent.startsWith("vs"), result: g.result, line };
  });
}

export type RecentGame = { date: string | null; opponent: string; result: string | null; minutes: number; line: PlayerLine };

/** An NBA player's last games as stat lines, most recent first. The game log names rebounds "totalRebounds". */
export async function getNbaRecentGames(athleteId: string, lastN = 5): Promise<RecentGame[]> {
  const { games } = await getGameLog(athleteId, "nba", { lastN });
  return games.map((g: any) => {
    const line = { ...EMPTY_LINE };
    for (const [name, raw] of Object.entries(g.stats as Record<string, string | null>)) {
      NBA_BOX_FIELDS[name === "totalRebounds" ? "rebounds" : name]?.(line, String(raw ?? ""));
    }
    return { date: g.date, opponent: g.opponent, result: g.result, minutes: num(g.stats.minutes), line };
  });
}
