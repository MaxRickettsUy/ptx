import type { NflGameFactRow, NflPlayerGameRow } from "./db";

/** How many of a player's previous games this season his workload is averaged over. */
const RECENT_GAMES = 4;

export type BackupPosition = "RB" | "TE";

export type BackupFirstTd = {
  eventId: string;
  week: number;
  athleteId: string;
  name: string;
  position: BackupPosition;
  team: string;
  opponent: string;
  /** Average touches (RB: carries + targets, TE: targets) going into the game, or null with no games yet for this team. */
  usage: number | null;
  /** The busiest teammate at his position who also played. */
  lead: { name: string; usage: number };
  /** Nobody at the position had played for the team yet, so usage is from the game itself. */
  fromThisGame: boolean;
};

export type BackupFirstTdTally = {
  /** First touchdowns scored by anyone at the position. */
  all: number;
  /** Those scored by a backup. */
  backups: number;
  /** Backups' first touchdowns per finished week, or null before a week finishes. */
  perWeek: number | null;
};

export type BackupFirstTdSeason = {
  season: number;
  games: number;
  RB: BackupFirstTdTally;
  TE: BackupFirstTdTally;
};

export type BackupFirstTdReport = {
  /** Newest season first. */
  seasons: BackupFirstTdSeason[];
  /** The season `scorers` covers: the newest with a game stored. */
  season: number | null;
  /** Latest week first. */
  scorers: BackupFirstTd[];
};

const touches = (r: NflPlayerGameRow) => r.targets + (r.position === "RB" ? r.rush_att : 0);

/**
 * The game's first touchdown, if a backup running back or tight end scored it. He's a backup when a
 * teammate at his position who also played had averaged more touches over his own last four games
 * for the team. With the starter out, the next man up is the lead, not a backup.
 */
function backupFirstTd(fact: NflGameFactRow, bySeasonTeam: Map<string, NflPlayerGameRow[]>): BackupFirstTd | null {
  const { first_td_athlete_id: scorerId, first_td_team: team, first_td_position: position } = fact;
  if (!scorerId || !team || (position !== "RB" && position !== "TE")) return null;

  const rows = (bySeasonTeam.get(`${fact.season}:${team}`) ?? []).filter((r) => r.position === position);
  const thisGame = rows.filter((r) => r.event_id === fact.event_id);
  const average = (id: string) => {
    const recent = rows
      .filter((r) => r.athlete_id === id && r.week < fact.week)
      .sort((a, b) => b.week - a.week)
      .slice(0, RECENT_GAMES);
    return recent.length > 0 ? recent.reduce((s, r) => s + touches(r), 0) / recent.length : null;
  };

  const own = thisGame.find((r) => r.athlete_id === scorerId);
  const before = average(scorerId);
  const teammates = thisGame.filter((r) => r.athlete_id !== scorerId);
  const fromThisGame = before === null && teammates.every((r) => average(r.athlete_id) === null);
  const usage = fromThisGame ? (own ? touches(own) : 0) : before;

  let lead: BackupFirstTd["lead"] | null = null;
  for (const r of teammates) {
    const theirs = fromThisGame ? touches(r) : average(r.athlete_id);
    if (theirs !== null && theirs > (lead?.usage ?? usage ?? 0)) lead = { name: r.player_name, usage: theirs };
  }
  if (!lead) return null;

  return {
    eventId: fact.event_id,
    week: fact.week,
    athleteId: scorerId,
    name: fact.first_td_player_name ?? own?.player_name ?? "Unknown",
    position,
    team,
    opponent: team === fact.home_abbr ? fact.away_abbr : fact.home_abbr,
    usage,
    lead,
    fromThisGame,
  };
}

/**
 * How often backup running backs and tight ends score a game's first touchdown, by season.
 * `openWeek` is the week still being played, left out of the weekly averages.
 */
export function getBackupFirstTds(
  facts: NflGameFactRow[],
  playerRows: NflPlayerGameRow[],
  openWeek: { season: number; week: number } | null,
): BackupFirstTdReport {
  const seasonOf = new Map(facts.map((f) => [f.event_id, f.season]));
  const bySeasonTeam = new Map<string, NflPlayerGameRow[]>();
  for (const row of playerRows) {
    const key = `${seasonOf.get(row.event_id)}:${row.team_abbr}`;
    const list = bySeasonTeam.get(key);
    if (list) list.push(row);
    else bySeasonTeam.set(key, [row]);
  }

  const seasons = new Map<number, BackupFirstTdSeason>();
  const scorers = new Map<number, BackupFirstTd[]>();
  const finishedWeeks = new Map<number, Set<number>>();
  const isOpen = (season: number, week: number) => openWeek?.season === season && openWeek.week === week;
  for (const fact of facts) {
    const tally = seasons.get(fact.season) ?? {
      season: fact.season,
      games: 0,
      RB: { all: 0, backups: 0, perWeek: null },
      TE: { all: 0, backups: 0, perWeek: null },
    };
    seasons.set(fact.season, tally);
    tally.games += 1;
    if (!isOpen(fact.season, fact.week)) {
      finishedWeeks.set(fact.season, (finishedWeeks.get(fact.season) ?? new Set()).add(fact.week));
    }
    const position = fact.first_td_position;
    if (position !== "RB" && position !== "TE") continue;
    tally[position].all += 1;
    const backup = backupFirstTd(fact, bySeasonTeam);
    if (!backup) continue;
    tally[position].backups += 1;
    scorers.set(fact.season, [...(scorers.get(fact.season) ?? []), backup]);
  }

  for (const tally of seasons.values()) {
    const weeks = finishedWeeks.get(tally.season)?.size ?? 0;
    if (weeks === 0) continue;
    const counted = (scorers.get(tally.season) ?? []).filter((s) => !isOpen(tally.season, s.week));
    for (const position of ["RB", "TE"] as const) {
      tally[position].perWeek = Math.round((counted.filter((s) => s.position === position).length / weeks) * 10) / 10;
    }
  }

  const newestFirst = [...seasons.values()].sort((a, b) => b.season - a.season);
  const season = newestFirst[0]?.season ?? null;
  return {
    seasons: newestFirst,
    season,
    scorers: (season === null ? [] : (scorers.get(season) ?? [])).sort((a, b) => b.week - a.week || a.name.localeCompare(b.name)),
  };
}
