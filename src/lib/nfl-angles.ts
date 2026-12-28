import {
  listNflGameFacts,
  listNflPlayerGames,
  saveNflGameCache,
  type NflGameFactRow,
  type NflPlayerGameRow,
} from "./db";
import { getBackupFirstTds, type BackupFirstTdReport } from "./backup-first-tds";
import { getDefenseReport } from "./defense";
import type { DefensePosition, DefenseVsPosition } from "./defense-ranks";
import {
  getAllInjuries,
  getAthletePosition,
  getFirstTouchdown,
  getGameStats,
  getNflPositions,
  getWeekScores,
  headshotUrl,
  playerUrl,
  type LeagueInjury,
  type ScoreGame,
} from "./espn";
import { impliedPoints } from "./odds";
import { getSeasonFinals } from "./season";
import { withTotals } from "./totals";

const HOUR = 60 * 60 * 1000;
const BUCKET: Record<string, DefensePosition> = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE" };

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

export type NflTeTarget = {
  athleteId: string;
  name: string;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  games: number;
  tds: number;
  tdGames: number;
  tdRate: number;
  l4Tds: number;
  targetsPerGame: number;
  l4TargetsPerGame: number;
  recYdsPerGame: number;
  opponent: string;
  gameLabel: string;
  gameDate: string;
  impliedPts: number | null;
  oppTeTdPerGame: number | null;
  oppTeTdL4: number | null;
  oppTeTdRank: number | null;
  oppTeYdsRank: number | null;
  score: number;
};

export type SoftTeDefense = {
  defense: string;
  name: string;
  teTdPerGame: number;
  teTdL4: number;
  teRecYdsPerGame: number;
  rank: number;
  thisWeekOpponent: string | null;
  gameLabel: string | null;
  oppTopTes: string[];
};

export type MultiTdHunter = {
  athleteId: string;
  name: string;
  position: DefensePosition;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  games: number;
  totalTds: number;
  rushTd: number;
  recTd: number;
  multiTdGames: number;
  tdGames: number;
  tdRate: number;
  l4Tds: number;
  opponent: string;
  gameLabel: string;
  impliedPts: number | null;
  oppPosTdPerGame: number | null;
  oppPosTdRank: number | null;
};

export type FirstTdTeam = {
  team: string;
  games: number;
  firstTdFor: number;
  firstTdRate: number;
  opponent: string;
  oppGames: number;
  oppFirstTdAllowed: number;
  oppFirstTdAllowedRate: number;
  gameLabel: string;
  impliedPts: number | null;
};

export type FirstTdPlayer = {
  athleteId: string;
  name: string;
  position: DefensePosition;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  firstTds: number;
  totalTds: number;
  games: number;
  opponent: string;
  gameLabel: string;
  impliedPts: number | null;
};

export type NflHotPlayer = {
  athleteId: string;
  name: string;
  position: DefensePosition;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  metric: "TDs" | "Rec yds" | "Rush yds" | "Receptions";
  l4Avg: number;
  seasonAvg: number;
  delta: number;
  l4Values: number[];
  opponent: string;
  oppPosRank: number | null;
  gameLabel: string;
};

export type NflWeekMatchup = {
  eventId: string;
  label: string;
  date: string;
  state: "pre" | "in" | "post";
  detail: string;
  away: string;
  home: string;
  overUnder: number | null;
  spread: number | null;
  awayImplied: number | null;
  homeImplied: number | null;
  angles: string[];
};

export type TdStackCandidate = {
  athleteId: string;
  name: string;
  position: DefensePosition;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  games: number;
  totalTds: number;
  rushTd: number;
  recTd: number;
  tdGames: number;
  tdRate: number;
  l4Tds: number;
  oppPosTdRank: number | null;
};

/** For "same team, 3 anytime TDs": teams & matchups most likely to produce 3+ distinct rush/rec TD scorers. */
export type ThreeScorerTeam = {
  team: string;
  opponent: string;
  eventId: string;
  gameLabel: string;
  gameDate: string;
  impliedPts: number | null;
  overUnder: number | null;
  spread: number | null;
  games: number;
  threePlusGames: number;
  threePlusRate: number;
  l4ThreePlusGames: number;
  avgDistinctScorers: number;
  oppGames: number;
  oppThreePlusAllowed: number;
  oppThreePlusAllowedRate: number;
  oppAvgDistinctAllowed: number;
  candidates: TdStackCandidate[];
  score: number;
};

export type ShootoutSide = {
  abbr: string;
  impliedPts: number | null;
  games: number;
  twoPlusGames: number;
  twoPlusRate: number;
  oppGames: number;
  oppTwoPlusAllowed: number;
  oppTwoPlusAllowedRate: number;
  bothTwoPlusGames: number;
  bothTwoPlusRate: number;
  candidates: TdStackCandidate[];
};

/** For "same game, 2 TDs each team": matchups most likely to see 2+ distinct rush/rec TD scorers on BOTH sides. */
export type TwoByTwoShootout = {
  eventId: string;
  label: string;
  date: string;
  state: "pre" | "in" | "post";
  detail: string;
  overUnder: number | null;
  spread: number | null;
  away: ShootoutSide;
  home: ShootoutSide;
  score: number;
};

export type NflAnglesReport = {
  week: number;
  throughWeek: number;
  gamesCached: number;
  teTdBoard: {
    targets: NflTeTarget[];
    softestDefenses: SoftTeDefense[];
  };
  multiTdHunters: MultiTdHunter[];
  firstTdRadar: {
    teams: FirstTdTeam[];
    players: FirstTdPlayer[];
    backups: BackupFirstTdReport;
  };
  threeScorerTeams: ThreeScorerTeam[];
  twoByTwoShootouts: TwoByTwoShootout[];
  hotPlayers: NflHotPlayer[];
  weekMatchups: NflWeekMatchup[];
  problems: string[];
  fetchedAt: string;
};

async function buildGameCache(
  game: ScoreGame,
  season: number,
  positions: Map<string, string>,
  problems: string[],
): Promise<{ fact: NflGameFactRow; players: NflPlayerGameRow[] } | null> {
  try {
    const [stats, firstTd] = await Promise.all([
      getGameStats(game.id, "nfl", HOUR),
      getFirstTouchdown(game.id, HOUR).catch(() => null),
    ]);
    const opponent: Record<string, string> = { [game.home.abbr]: game.away.abbr, [game.away.abbr]: game.home.abbr };
    const players: NflPlayerGameRow[] = [];

    for (const [athleteId, player] of Object.entries(stats.players)) {
      const opp = opponent[player.team];
      const { line } = player;
      const touched = line.passAtt + line.rushAtt + line.targets + line.rec > 0;
      if (!opp || !touched) continue;
      const rawPos = positions.get(athleteId) ?? (await getAthletePosition(athleteId).catch(() => null));
      const pos = rawPos ? BUCKET[rawPos] : undefined;
      if (!pos) continue;
      players.push({
        event_id: game.id,
        week: game.week ?? 0,
        athlete_id: athleteId,
        player_name: player.name,
        team_abbr: player.team,
        opponent_abbr: opp,
        position: pos,
        pass_yds: line.passYds,
        pass_td: line.passTd,
        rush_att: line.rushAtt,
        rush_yds: line.rushYds,
        rush_td: line.rushTd,
        targets: line.targets,
        receptions: line.rec,
        rec_yds: line.recYds,
        rec_td: line.recTd,
      });
    }

    const firstId = firstTd?.athleteId ?? null;
    const firstPlayer = firstId ? stats.players[firstId] : null;
    const firstRawPos = firstId ? (positions.get(firstId) ?? (await getAthletePosition(firstId).catch(() => null))) : null;

    const fact: NflGameFactRow = {
      event_id: game.id,
      season,
      week: game.week ?? 0,
      home_abbr: game.home.abbr,
      away_abbr: game.away.abbr,
      first_td_team: firstTd?.team ?? null,
      first_td_athlete_id: firstId,
      first_td_player_name: firstPlayer?.name ?? null,
      first_td_position: firstRawPos ? (BUCKET[firstRawPos] ?? firstRawPos) : null,
    };
    return { fact, players };
  } catch (error) {
    problems.push(`NFL box score unavailable for ${game.label}: ${(error as Error).message}`);
    return null;
  }
}

/**
 * Ensures finished NFL games for this season are cached in `nfl_game_facts` / `nfl_player_games`.
 * Each final game is fetched once and never refetched.
 */
export async function syncNflGameCache(options: { maxFetch?: number } = {}): Promise<{
  season: number;
  throughWeek: number;
  added: number;
  total: number;
  problems: string[];
}> {
  const { season, through, finals } = await getSeasonFinals();
  const existing = (await listNflGameFacts()).filter((f) => f.season === season);
  const have = new Set(existing.map((f) => f.event_id));
  const missing = finals.filter((g) => !have.has(g.id));
  const toFetch = options.maxFetch ? missing.slice(-options.maxFetch) : missing;
  const problems: string[] = [];
  let added = 0;

  if (toFetch.length > 0) {
    const positions = await getNflPositions();
    for (let i = 0; i < toFetch.length; i += 8) {
      const batch = await Promise.all(toFetch.slice(i, i + 8).map((g) => buildGameCache(g, season, positions, problems)));
      const facts: NflGameFactRow[] = [];
      const players: NflPlayerGameRow[] = [];
      for (const item of batch) {
        if (!item) continue;
        facts.push(item.fact);
        players.push(...item.players);
      }
      if (facts.length > 0) {
        await saveNflGameCache(facts, players);
        added += facts.length;
      }
    }
  }

  return { season, throughWeek: through, added, total: existing.length + added, problems };
}

function posTdAllowed(d: DefenseVsPosition, pos: DefensePosition, split: "season" | "last4"): number {
  const a = d.positions[pos][split].perGame;
  if (pos === "RB") return round2(a.rushTd + a.recTd);
  if (pos === "QB") return round2(a.passTd + a.rushTd);
  return round2(a.recTd);
}

/** Builds this week's NFL TD angles, hot players, and matchup board from cached finals + current lines. */
export async function getNflAngles(): Promise<NflAnglesReport> {
  const sync = await syncNflGameCache();
  const [allFacts, allPlayerRows, defenseReport, rawWeek, injuries] = await Promise.all([
    listNflGameFacts(),
    listNflPlayerGames(),
    getDefenseReport(),
    getWeekScores(),
    getAllInjuries("nfl").catch(() => new Map<string, LeagueInjury>()),
  ]);
  const facts = allFacts.filter((f) => f.season === sync.season);
  const openWeek = rawWeek.games.some((g) => g.state !== "post") ? { season: rawWeek.season, week: rawWeek.week } : null;
  const seasonEvents = new Set(facts.map((f) => f.event_id));
  const playerRows = allPlayerRows.filter((r) => seasonEvents.has(r.event_id));
  const weekScores = await withTotals(rawWeek);
  const problems = [...sync.problems, ...defenseReport.problems, ...(weekScores.totalsProblem ? [weekScores.totalsProblem] : [])];

  // Map every team playing this week to its matchup & implied team total.
  const teamMatchup = new Map<
    string,
    {
      eventId: string;
      opponent: string;
      gameLabel: string;
      gameDate: string;
      impliedPts: number | null;
      overUnder: number | null;
      spread: number | null;
      state: "pre" | "in" | "post";
    }
  >();
  for (const g of weekScores.games) {
    const imp = g.overUnder !== null && g.spread !== null ? impliedPoints(g.overUnder, g.spread) : null;
    teamMatchup.set(g.away.abbr, {
      eventId: g.id,
      opponent: g.home.abbr,
      gameLabel: g.label,
      gameDate: g.date,
      impliedPts: imp ? round1(imp.away) : null,
      overUnder: g.overUnder,
      spread: g.spread !== null ? -g.spread : null,
      state: g.state,
    });
    teamMatchup.set(g.home.abbr, {
      eventId: g.id,
      opponent: g.away.abbr,
      gameLabel: g.label,
      gameDate: g.date,
      impliedPts: imp ? round1(imp.home) : null,
      overUnder: g.overUnder,
      spread: g.spread,
      state: g.state,
    });
  }

  // Defense lookup + TD-allowed ranks per position (1 = allows the most TDs).
  const defenseByAbbr = new Map(defenseReport.defenses.map((d) => [d.abbr, d]));
  const posTdRank = new Map<string, number>();
  for (const pos of ["QB", "RB", "WR", "TE"] as DefensePosition[]) {
    const sorted = [...defenseReport.defenses].sort(
      (a, b) => posTdAllowed(b, pos, "season") - posTdAllowed(a, pos, "season") || b.positions[pos].season.perGame.recYds - a.positions[pos].season.perGame.recYds,
    );
    sorted.forEach((d, idx) => posTdRank.set(`${d.abbr}:${pos}`, idx + 1));
  }

  // Group player game logs by athlete.
  type PlayerAgg = {
    athleteId: string;
    name: string;
    position: DefensePosition;
    team: string;
    games: NflPlayerGameRow[];
  };
  const byAthlete = new Map<string, PlayerAgg>();
  for (const row of playerRows) {
    let agg = byAthlete.get(row.athlete_id);
    if (!agg) {
      agg = { athleteId: row.athlete_id, name: row.player_name, position: row.position, team: row.team_abbr, games: [] };
      byAthlete.set(row.athlete_id, agg);
    }
    agg.games.push(row);
    // Keep latest team in case of mid-season trade.
    agg.team = row.team_abbr;
    agg.name = row.player_name;
  }

  const injuryFor = (team: string, name: string): LeagueInjury | null =>
    injuries.get(`${team}:${name.toLowerCase()}`) ?? injuries.get(name.toLowerCase()) ?? null;

  // --- 1. All-TE TD Board ---
  const teTargets: NflTeTarget[] = [];
  const tesByTeam = new Map<string, { name: string; tds: number; targets: number }[]>();

  for (const agg of byAthlete.values()) {
    if (agg.position !== "TE") continue;
    const m = teamMatchup.get(agg.team);
    if (!m) continue;
    const sorted = [...agg.games].sort((a, b) => a.week - b.week);
    const games = sorted.length;
    const tds = sorted.reduce((s, r) => s + r.rec_td + r.rush_td, 0);
    const targets = sorted.reduce((s, r) => s + r.targets, 0);
    if (games < 4 || (tds < 2 && targets < 20)) continue;

    const list = tesByTeam.get(agg.team) ?? [];
    list.push({ name: agg.name, tds, targets });
    tesByTeam.set(agg.team, list);

    const tdGames = sorted.filter((r) => r.rec_td + r.rush_td > 0).length;
    const l4 = sorted.slice(-4);
    const l4Tds = l4.reduce((s, r) => s + r.rec_td + r.rush_td, 0);
    const l4TargetsPerGame = round1(l4.reduce((s, r) => s + r.targets, 0) / Math.max(1, l4.length));
    const targetsPerGame = round1(targets / Math.max(1, games));
    const recYdsPerGame = round1(sorted.reduce((s, r) => s + r.rec_yds, 0) / Math.max(1, games));
    const tdRate = round2(tdGames / Math.max(1, games));

    const oppDef = defenseByAbbr.get(m.opponent);
    const oppTeTdPerGame = oppDef ? round2(oppDef.positions.TE.season.perGame.recTd) : null;
    const oppTeTdL4 = oppDef ? round2(oppDef.positions.TE.last4.perGame.recTd) : null;
    const oppTeTdRank = posTdRank.get(`${m.opponent}:TE`) ?? null;
    const oppTeYdsRank = oppDef?.positions.TE.season.rank ?? null;

    // Composite score favoring soft TE TD defense (season & L4) + TE's own scoring/volume + implied points.
    const defBonus = oppTeTdRank ? (33 - oppTeTdRank) * 0.4 : 0;
    const l4DefBonus = (oppTeTdL4 ?? 0) * 5;
    const smoothedTdRate = tdGames / (games + 3);
    const playerBonus = smoothedTdRate * 20 + tds * 1.1 + l4Tds * 2.5 + targetsPerGame * 0.9;
    const envBonus = m.impliedPts ? Math.max(0, m.impliedPts - 18) * 0.5 : 0;

    teTargets.push({
      athleteId: agg.athleteId,
      name: agg.name,
      team: agg.team,
      headshot: headshotUrl(agg.athleteId, "nfl"),
      espnUrl: playerUrl(agg.athleteId, "nfl"),
      injury: injuryFor(agg.team, agg.name),
      games,
      tds,
      tdGames,
      tdRate,
      l4Tds,
      targetsPerGame,
      l4TargetsPerGame,
      recYdsPerGame,
      opponent: m.opponent,
      gameLabel: m.gameLabel,
      gameDate: m.gameDate,
      impliedPts: m.impliedPts,
      oppTeTdPerGame,
      oppTeTdL4,
      oppTeTdRank,
      oppTeYdsRank,
      score: round1(defBonus + l4DefBonus + playerBonus + envBonus),
    });
  }
  teTargets.sort((a, b) => b.score - a.score || b.tds - a.tds);

  const softestDefenses: SoftTeDefense[] = [...defenseReport.defenses]
    .sort((a, b) => b.positions.TE.season.perGame.recTd - a.positions.TE.season.perGame.recTd || b.positions.TE.last4.perGame.recTd - a.positions.TE.last4.perGame.recTd)
    .slice(0, 10)
    .map((d, idx) => {
      const m = teamMatchup.get(d.abbr);
      const oppTes = m
        ? (tesByTeam.get(m.opponent) ?? [])
            .sort((a, b) => b.tds - a.tds || b.targets - a.targets)
            .slice(0, 2)
            .map((t) => t.name)
        : [];
      return {
        defense: d.abbr,
        name: d.name,
        teTdPerGame: round2(d.positions.TE.season.perGame.recTd),
        teTdL4: round2(d.positions.TE.last4.perGame.recTd),
        teRecYdsPerGame: round1(d.positions.TE.season.perGame.recYds),
        rank: idx + 1,
        thisWeekOpponent: m?.opponent ?? null,
        gameLabel: m?.gameLabel ?? null,
        oppTopTes: oppTes,
      };
    });

  // --- 2. Multi-TD / 2+ TD Hunters ---
  const multiTdHunters: MultiTdHunter[] = [];
  for (const agg of byAthlete.values()) {
    if (agg.position === "QB") continue;
    const m = teamMatchup.get(agg.team);
    if (!m) continue;
    const sorted = [...agg.games].sort((a, b) => a.week - b.week);
    const games = sorted.length;
    const rushTd = sorted.reduce((s, r) => s + r.rush_td, 0);
    const recTd = sorted.reduce((s, r) => s + r.rec_td, 0);
    const totalTds = rushTd + recTd;
    const multiTdGames = sorted.filter((r) => r.rush_td + r.rec_td >= 2).length;
    const tdGames = sorted.filter((r) => r.rush_td + r.rec_td >= 1).length;
    const l4Tds = sorted.slice(-4).reduce((s, r) => s + r.rush_td + r.rec_td, 0);

    if (multiTdGames === 0 && l4Tds < 3 && totalTds < 6) continue;

    const oppDef = defenseByAbbr.get(m.opponent);
    const oppPosTdPerGame = oppDef ? posTdAllowed(oppDef, agg.position, "season") : null;
    const oppPosTdRank = posTdRank.get(`${m.opponent}:${agg.position}`) ?? null;

    multiTdHunters.push({
      athleteId: agg.athleteId,
      name: agg.name,
      position: agg.position,
      team: agg.team,
      headshot: headshotUrl(agg.athleteId, "nfl"),
      espnUrl: playerUrl(agg.athleteId, "nfl"),
      injury: injuryFor(agg.team, agg.name),
      games,
      totalTds,
      rushTd,
      recTd,
      multiTdGames,
      tdGames,
      tdRate: round2(tdGames / Math.max(1, games)),
      l4Tds,
      opponent: m.opponent,
      gameLabel: m.gameLabel,
      impliedPts: m.impliedPts,
      oppPosTdPerGame,
      oppPosTdRank,
    });
  }
  multiTdHunters.sort(
    (a, b) =>
      b.multiTdGames * 4 +
      b.l4Tds * 1.5 +
      b.totalTds * 0.6 +
      (b.impliedPts ?? 20) * 0.25 -
      (a.multiTdGames * 4 + a.l4Tds * 1.5 + a.totalTds * 0.6 + (a.impliedPts ?? 20) * 0.25),
  );

  // --- 3. First-TD Radar ---
  const teamFirstStats = new Map<string, { games: number; firstFor: number; firstAgainst: number }>();
  const playerFirstCounts = new Map<string, number>();

  for (const f of facts) {
    for (const abbr of [f.home_abbr, f.away_abbr]) {
      const entry = teamFirstStats.get(abbr) ?? { games: 0, firstFor: 0, firstAgainst: 0 };
      entry.games += 1;
      if (f.first_td_team === abbr) entry.firstFor += 1;
      else if (f.first_td_team) entry.firstAgainst += 1;
      teamFirstStats.set(abbr, entry);
    }
    if (f.first_td_athlete_id) {
      playerFirstCounts.set(f.first_td_athlete_id, (playerFirstCounts.get(f.first_td_athlete_id) ?? 0) + 1);
    }
  }

  const firstTdTeams: FirstTdTeam[] = [...teamFirstStats.entries()]
    .filter(([abbr]) => teamMatchup.has(abbr))
    .map(([team, s]) => {
      const m = teamMatchup.get(team)!;
      const opp = teamFirstStats.get(m.opponent) ?? { games: 0, firstFor: 0, firstAgainst: 0 };
      return {
        team,
        games: s.games,
        firstTdFor: s.firstFor,
        firstTdRate: round2(s.firstFor / Math.max(1, s.games)),
        opponent: m.opponent,
        oppGames: opp.games,
        oppFirstTdAllowed: opp.firstAgainst,
        oppFirstTdAllowedRate: round2(opp.firstAgainst / Math.max(1, opp.games)),
        gameLabel: m.gameLabel,
        impliedPts: m.impliedPts,
      };
    })
    .sort((a, b) => b.firstTdRate + b.oppFirstTdAllowedRate * 0.7 - (a.firstTdRate + a.oppFirstTdAllowedRate * 0.7) || b.firstTdFor - a.firstTdFor)
    .slice(0, 12);

  const firstTdPlayers: FirstTdPlayer[] = [...playerFirstCounts.entries()]
    .map(([athleteId, firstTds]): FirstTdPlayer | null => {
      const agg = byAthlete.get(athleteId);
      if (!agg) return null;
      const m = teamMatchup.get(agg.team);
      if (!m) return null;
      const totalTds = agg.games.reduce((s, r) => s + r.rush_td + r.rec_td, 0);
      return {
        athleteId,
        name: agg.name,
        position: agg.position,
        team: agg.team,
        headshot: headshotUrl(athleteId, "nfl"),
        espnUrl: playerUrl(athleteId, "nfl"),
        injury: injuryFor(agg.team, agg.name),
        firstTds,
        totalTds,
        games: agg.games.length,
        opponent: m.opponent,
        gameLabel: m.gameLabel,
        impliedPts: m.impliedPts,
      };
    })
    .filter((p): p is FirstTdPlayer => p !== null)
    .sort((a, b) => b.firstTds - a.firstTds || b.totalTds - a.totalTds || (b.impliedPts ?? 0) - (a.impliedPts ?? 0))
    .slice(0, 16);

  // --- 3b. Same-Team 3-Anytime-TD & Same-Game 2+2 Shootouts ---
  // Count distinct rush/rec TD scorers per (event, team) across all cached final games.
  const scorersByEventTeam = new Map<string, Set<string>>();
  for (const row of playerRows) {
    if (row.rush_td + row.rec_td >= 1) {
      const key = `${row.event_id}:${row.team_abbr}`;
      let set = scorersByEventTeam.get(key);
      if (!set) {
        set = new Set();
        scorersByEventTeam.set(key, set);
      }
      set.add(row.athlete_id);
    }
  }

  type TeamDistinctHistory = {
    games: { week: number; scored: number; allowed: number; bothTwoPlus: boolean }[];
  };
  const teamDistinct = new Map<string, TeamDistinctHistory>();
  const recordDistinct = (team: string, week: number, scored: number, allowed: number) => {
    let h = teamDistinct.get(team);
    if (!h) {
      h = { games: [] };
      teamDistinct.set(team, h);
    }
    h.games.push({ week, scored, allowed, bothTwoPlus: scored >= 2 && allowed >= 2 });
  };
  for (const f of facts) {
    const homeCount = scorersByEventTeam.get(`${f.event_id}:${f.home_abbr}`)?.size ?? 0;
    const awayCount = scorersByEventTeam.get(`${f.event_id}:${f.away_abbr}`)?.size ?? 0;
    recordDistinct(f.home_abbr, f.week, homeCount, awayCount);
    recordDistinct(f.away_abbr, f.week, awayCount, homeCount);
  }
  for (const h of teamDistinct.values()) h.games.sort((a, b) => a.week - b.week);

  const candidatesForTeam = (team: string, opponent: string, limit: number): TdStackCandidate[] => {
    const list: TdStackCandidate[] = [];
    for (const agg of byAthlete.values()) {
      if (agg.team !== team) continue;
      const sorted = [...agg.games].sort((a, b) => a.week - b.week);
      const rushTd = sorted.reduce((s, r) => s + r.rush_td, 0);
      const recTd = sorted.reduce((s, r) => s + r.rec_td, 0);
      const totalTds = rushTd + recTd;
      // Include QBs only if they actually rush for touchdowns.
      if (agg.position === "QB" && rushTd < 2) continue;
      const targets = sorted.reduce((s, r) => s + r.targets, 0);
      const rushes = sorted.reduce((s, r) => s + r.rush_att, 0);
      if (totalTds === 0 && targets < 25 && rushes < 40) continue;
      const tdGames = sorted.filter((r) => r.rush_td + r.rec_td >= 1).length;
      const l4Tds = sorted.slice(-4).reduce((s, r) => s + r.rush_td + r.rec_td, 0);
      const games = sorted.length;
      list.push({
        athleteId: agg.athleteId,
        name: agg.name,
        position: agg.position,
        team: agg.team,
        headshot: headshotUrl(agg.athleteId, "nfl"),
        espnUrl: playerUrl(agg.athleteId, "nfl"),
        injury: injuryFor(agg.team, agg.name),
        games,
        totalTds,
        rushTd,
        recTd,
        tdGames,
        tdRate: round2(tdGames / Math.max(1, games)),
        l4Tds,
        oppPosTdRank: posTdRank.get(`${opponent}:${agg.position}`) ?? null,
      });
    }
    return list
      .sort(
        (a, b) =>
          b.tdRate * 10 +
          b.totalTds * 0.9 +
          b.l4Tds * 1.4 -
          (a.tdRate * 10 + a.totalTds * 0.9 + a.l4Tds * 1.4),
      )
      .slice(0, limit);
  };

  const threeScorerTeams: ThreeScorerTeam[] = [...teamMatchup.entries()]
    .map(([team, m]) => {
      const h = teamDistinct.get(team)?.games ?? [];
      const oppH = teamDistinct.get(m.opponent)?.games ?? [];
      const games = h.length;
      const threePlusGames = h.filter((g) => g.scored >= 3).length;
      const threePlusRate = round2(threePlusGames / Math.max(1, games));
      const l4ThreePlusGames = h.slice(-4).filter((g) => g.scored >= 3).length;
      const avgDistinctScorers = round2(h.reduce((s, g) => s + g.scored, 0) / Math.max(1, games));
      const oppGames = oppH.length;
      const oppThreePlusAllowed = oppH.filter((g) => g.allowed >= 3).length;
      const oppThreePlusAllowedRate = round2(oppThreePlusAllowed / Math.max(1, oppGames));
      const oppAvgDistinctAllowed = round2(oppH.reduce((s, g) => s + g.allowed, 0) / Math.max(1, oppGames));
      const candidates = candidatesForTeam(team, m.opponent, 5);
      const viableDepth = candidates.filter((c) => c.tdGames >= 2 && !(c.injury?.status.toLowerCase().includes("out"))).length;
      const score = round1(
        (m.impliedPts ?? 21) * 0.9 +
          threePlusRate * 18 +
          oppThreePlusAllowedRate * 14 +
          avgDistinctScorers * 3.5 +
          oppAvgDistinctAllowed * 2.5 +
          l4ThreePlusGames * 1.5 +
          Math.min(4, viableDepth) * 1.2,
      );
      return {
        team,
        opponent: m.opponent,
        eventId: m.eventId,
        gameLabel: m.gameLabel,
        gameDate: m.gameDate,
        impliedPts: m.impliedPts,
        overUnder: m.overUnder,
        spread: m.spread,
        games,
        threePlusGames,
        threePlusRate,
        l4ThreePlusGames,
        avgDistinctScorers,
        oppGames,
        oppThreePlusAllowed,
        oppThreePlusAllowedRate,
        oppAvgDistinctAllowed,
        candidates,
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);

  const buildShootoutSide = (abbr: string, opp: string, impliedPts: number | null): ShootoutSide => {
    const h = teamDistinct.get(abbr)?.games ?? [];
    const oppH = teamDistinct.get(opp)?.games ?? [];
    const games = h.length;
    const twoPlusGames = h.filter((g) => g.scored >= 2).length;
    const oppGames = oppH.length;
    const oppTwoPlusAllowed = oppH.filter((g) => g.allowed >= 2).length;
    const bothTwoPlusGames = h.filter((g) => g.bothTwoPlus).length;
    return {
      abbr,
      impliedPts,
      games,
      twoPlusGames,
      twoPlusRate: round2(twoPlusGames / Math.max(1, games)),
      oppGames,
      oppTwoPlusAllowed,
      oppTwoPlusAllowedRate: round2(oppTwoPlusAllowed / Math.max(1, oppGames)),
      bothTwoPlusGames,
      bothTwoPlusRate: round2(bothTwoPlusGames / Math.max(1, games)),
      candidates: candidatesForTeam(abbr, opp, 4),
    };
  };

  const twoByTwoShootouts: TwoByTwoShootout[] = weekScores.games
    .map((g) => {
      const imp = g.overUnder !== null && g.spread !== null ? impliedPoints(g.overUnder, g.spread) : null;
      const away = buildShootoutSide(g.away.abbr, g.home.abbr, imp ? round1(imp.away) : null);
      const home = buildShootoutSide(g.home.abbr, g.away.abbr, imp ? round1(imp.home) : null);
      const absSpread = g.spread !== null ? Math.abs(g.spread) : 5;
      const tightnessBonus = Math.max(0, 8 - absSpread) * 0.9;
      const minImplied = Math.min(away.impliedPts ?? 20, home.impliedPts ?? 20);
      const score = round1(
        (g.overUnder ?? 44) * 0.65 +
          minImplied * 0.6 +
          tightnessBonus +
          (away.twoPlusRate + home.twoPlusRate) * 10 +
          (away.oppTwoPlusAllowedRate + home.oppTwoPlusAllowedRate) * 8 +
          (away.bothTwoPlusRate + home.bothTwoPlusRate) * 6,
      );
      return {
        eventId: g.id,
        label: g.label,
        date: g.date,
        state: g.state,
        detail: g.detail,
        overUnder: g.overUnder,
        spread: g.spread,
        away,
        home,
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  // --- 4. Hot NFL Players (Playing This Week) ---
  const hotCandidates: (NflHotPlayer & { strength: number })[] = [];
  for (const agg of byAthlete.values()) {
    if (agg.position === "QB") continue;
    const m = teamMatchup.get(agg.team);
    if (!m) continue;
    const sorted = [...agg.games].sort((a, b) => a.week - b.week);
    if (sorted.length < 4) continue;
    const l4 = sorted.slice(-4);
    const oppDef = defenseByAbbr.get(m.opponent);
    const oppPosRank = oppDef?.positions[agg.position].season.rank ?? null;

    const checks: { metric: NflHotPlayer["metric"]; pick: (r: NflPlayerGameRow) => number; minL4: number; minDelta: number; weight: number }[] = [
      { metric: "TDs", pick: (r) => r.rush_td + r.rec_td, minL4: 0.75, minDelta: 0.25, weight: 8 },
      ...(agg.position === "RB"
        ? [{ metric: "Rush yds" as const, pick: (r: NflPlayerGameRow) => r.rush_yds, minL4: 65, minDelta: 12, weight: 0.14 }]
        : [{ metric: "Rec yds" as const, pick: (r: NflPlayerGameRow) => r.rec_yds, minL4: 65, minDelta: 12, weight: 0.14 }]),
      { metric: "Receptions", pick: (r) => r.receptions, minL4: 5.5, minDelta: 1.2, weight: 1.5 },
    ];

    let best: (NflHotPlayer & { strength: number }) | null = null;
    for (const c of checks) {
      const seasonAvg = sorted.reduce((s, r) => s + c.pick(r), 0) / sorted.length;
      const l4Vals = l4.map(c.pick);
      const l4Avg = l4Vals.reduce((s, v) => s + v, 0) / l4.length;
      const delta = l4Avg - seasonAvg;
      if (l4Avg < c.minL4 || delta < c.minDelta) continue;
      const strength = delta * c.weight + (oppPosRank && oppPosRank <= 10 ? 1.5 : 0);
      if (!best || strength > best.strength) {
        best = {
          athleteId: agg.athleteId,
          name: agg.name,
          position: agg.position,
          team: agg.team,
          headshot: headshotUrl(agg.athleteId, "nfl"),
          espnUrl: playerUrl(agg.athleteId, "nfl"),
          injury: injuryFor(agg.team, agg.name),
          metric: c.metric,
          l4Avg: c.metric === "TDs" ? round2(l4Avg) : round1(l4Avg),
          seasonAvg: c.metric === "TDs" ? round2(seasonAvg) : round1(seasonAvg),
          delta: c.metric === "TDs" ? round2(delta) : round1(delta),
          l4Values: l4Vals,
          opponent: m.opponent,
          oppPosRank,
          gameLabel: m.gameLabel,
          strength,
        };
      }
    }
    if (best) hotCandidates.push(best);
  }
  const hotPlayers: NflHotPlayer[] = hotCandidates
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 16)
    .map((item) => {
      const rest: Partial<typeof item> = { ...item };
      delete rest.strength;
      return rest as NflHotPlayer;
    });

  // --- 5. This Week's Game Environments ---
  const weekMatchups: NflWeekMatchup[] = weekScores.games
    .map((g) => {
      const imp = g.overUnder !== null && g.spread !== null ? impliedPoints(g.overUnder, g.spread) : null;
      const angles: string[] = [];
      const checkSide = (offense: string, defense: string) => {
        const def = defenseByAbbr.get(defense);
        if (!def) return;
        for (const pos of ["WR", "RB", "TE", "QB"] as DefensePosition[]) {
          const rank = def.positions[pos].season.rank;
          const l4Rank = def.positions[pos].last4.rank;
          const teTdRank = pos === "TE" ? posTdRank.get(`${defense}:TE`) : null;
          if (teTdRank && teTdRank <= 6) {
            angles.push(`${offense} TEs vs ${defense} (#${teTdRank} softest TE TDs)`);
          } else if (rank <= 6 || l4Rank <= 4) {
            const label = rank <= 6 ? `#${rank} softest vs ${pos}` : `#${l4Rank} L4 vs ${pos}`;
            angles.push(`${offense} ${pos}s vs ${defense} (${label})`);
          }
        }
      };
      checkSide(g.away.abbr, g.home.abbr);
      checkSide(g.home.abbr, g.away.abbr);

      return {
        eventId: g.id,
        label: g.label,
        date: g.date,
        state: g.state,
        detail: g.detail,
        away: g.away.abbr,
        home: g.home.abbr,
        overUnder: g.overUnder,
        spread: g.spread,
        awayImplied: imp ? round1(imp.away) : null,
        homeImplied: imp ? round1(imp.home) : null,
        angles: angles.slice(0, 4),
      };
    })
    .sort((a, b) => (b.overUnder ?? 0) - (a.overUnder ?? 0) || a.date.localeCompare(b.date));

  return {
    week: weekScores.week,
    throughWeek: sync.throughWeek,
    gamesCached: facts.length,
    teTdBoard: {
      targets: teTargets.slice(0, 18),
      softestDefenses,
    },
    multiTdHunters: multiTdHunters.slice(0, 18),
    firstTdRadar: {
      teams: firstTdTeams,
      players: firstTdPlayers,
      backups: getBackupFirstTds(allFacts, allPlayerRows, openWeek),
    },
    threeScorerTeams,
    twoByTwoShootouts,
    hotPlayers,
    weekMatchups,
    problems,
    fetchedAt: new Date().toISOString(),
  };
}
