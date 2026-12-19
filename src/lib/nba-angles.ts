import {
  listNbaGames,
  listNbaPlayerGames,
  listPlayers,
  saveNbaGameCache,
  type NbaGameRow,
  type NbaPlayerGameRow,
} from "./db";
import {
  getAllInjuries,
  getGameStats,
  getScoreboard,
  headshotUrl,
  playerUrl,
  type LeagueInjury,
} from "./espn";

const HOUR = 60 * 60 * 1000;
const WINDOW_DAYS = 35;

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** YYYY-MM-DD in US Eastern time, shifted by `offsetDays` (negative = past). */
export function easternDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 24 * HOUR);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

const doubleDigits = (r: NbaPlayerGameRow) => [r.pts, r.reb, r.ast, r.stl, r.blk].filter((v) => v >= 10).length;

/** Near triple-double: 10+ in two categories and 7+ in a third. */
const isNearTripleDouble = (r: NbaPlayerGameRow) => {
  const sorted = [r.pts, r.reb, r.ast, r.stl, r.blk].sort((a, b) => b - a);
  return sorted[0] >= 10 && sorted[1] >= 10 && sorted[2] >= 7 && sorted[2] < 10;
};

/** Near double-double: 10+ in one category and 8+ in a second. */
const isNearDoubleDouble = (r: NbaPlayerGameRow) => {
  const sorted = [r.pts, r.reb, r.ast, r.stl, r.blk].sort((a, b) => b - a);
  return sorted[0] >= 10 && sorted[1] >= 8 && sorted[1] < 10;
};

export type NbaDdTdCandidate = {
  athleteId: string;
  name: string;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  onWatchlist: boolean;
  onBlacklist: boolean;
  playingTonight: boolean;
  opponent: string | null;
  gameLabel: string | null;
  gameDate: string | null;
  games: number;
  ddCount: number;
  ddRate: number;
  l10DdCount: number;
  l10Games: number;
  ddStreak: number;
  nearDdCount: number;
  tdCount: number;
  tdRate: number;
  l10TdCount: number;
  nearTdCount: number;
  avgPts: number;
  avgReb: number;
  avgAst: number;
  avgMin: number;
  recentLines: string[];
  oppRebRank: number | null;
  oppAstRank: number | null;
  oppPtsRank: number | null;
};

export type NbaHotCategory = "points" | "threes" | "assists" | "rebounds";

export type NbaHotPlayer = {
  athleteId: string;
  name: string;
  team: string;
  headshot: string | null;
  espnUrl: string | null;
  injury: LeagueInjury | null;
  onWatchlist: boolean;
  onBlacklist: boolean;
  playingTonight: boolean;
  opponent: string | null;
  gameLabel: string | null;
  category: NbaHotCategory;
  l5Avg: number;
  windowAvg: number;
  delta: number;
  l5Values: number[];
  streak: string | null;
  oppStatRank: number | null;
};

export type NbaTeamDefenseProfile = {
  team: string;
  games: number;
  ppg: number;
  ptsAllowed: number;
  ptsRank: number;
  threesAllowed: number;
  threesRank: number;
  rebAllowed: number;
  rebRank: number;
  astAllowed: number;
  astRank: number;
  combinedPpg: number;
};

export type NbaTonightMatchup = {
  eventId: string;
  label: string;
  date: string;
  state: "pre" | "in" | "post";
  detail: string;
  away: string;
  home: string;
  projectedTotal: number | null;
  awayDef: NbaTeamDefenseProfile | null;
  homeDef: NbaTeamDefenseProfile | null;
  leaks: string[];
};

export type NbaAnglesReport = {
  slateDate: string;
  gamesCached: number;
  windowDays: number;
  tonightGamesCount: number;
  tripleDoubleRadar: NbaDdTdCandidate[];
  doubleDoubleRadar: NbaDdTdCandidate[];
  hotPlayers: NbaHotPlayer[];
  tonightMatchups: NbaTonightMatchup[];
  defenseProfiles: NbaTeamDefenseProfile[];
  problems: string[];
  fetchedAt: string;
};

/**
 * Fetches any finished NBA games over the last `lookbackDays` that aren't cached yet.
 * Normal page loads pass `lookbackDays: 3` (only checking recent nights); the CLI backfill
 * script passes `lookbackDays: 35` to seed the full window once.
 */
export async function syncNbaGameCache(options: { lookbackDays?: number } = {}): Promise<{
  added: number;
  checkedDays: number;
  problems: string[];
}> {
  const lookbackDays = options.lookbackDays ?? 3;
  const sinceDate = easternDate(-lookbackDays);
  const existing = await listNbaGames(sinceDate);
  const have = new Set(existing.map((g) => g.event_id));
  const problems: string[] = [];

  const dates: string[] = [];
  for (let d = 0; d < lookbackDays; d += 1) dates.push(easternDate(-d));

  const missing: { id: string; gameDate: string; label: string }[] = [];
  for (let i = 0; i < dates.length; i += 6) {
    const boards = await Promise.all(
      dates.slice(i, i + 6).map(async (date) => {
        try {
          const ttl = date === easternDate(0) ? 60 * 1000 : HOUR;
          const sb = await getScoreboard("nba", { date }, ttl);
          return { date, games: sb.games };
        } catch (error) {
          problems.push(`NBA scoreboard unavailable for ${date}: ${(error as Error).message}`);
          return { date, games: [] };
        }
      }),
    );
    for (const { date, games } of boards) {
      for (const g of games) {
        if (g.state === "post" && !have.has(g.id)) {
          have.add(g.id);
          missing.push({ id: g.id, gameDate: date, label: g.label });
        }
      }
    }
  }

  let added = 0;
  for (let i = 0; i < missing.length; i += 8) {
    const batch = await Promise.all(
      missing.slice(i, i + 8).map(async (item) => {
        try {
          const stats = await getGameStats(item.id, "nba", HOUR);
          const { game } = stats;
          const opponent: Record<string, string> = { [game.home.abbr]: game.away.abbr, [game.away.abbr]: game.home.abbr };
          const gameRow: NbaGameRow = {
            event_id: game.id,
            game_date: item.gameDate,
            home_abbr: game.home.abbr,
            away_abbr: game.away.abbr,
            home_score: game.home.score,
            away_score: game.away.score,
          };
          const players: NbaPlayerGameRow[] = [];
          for (const [athleteId, p] of Object.entries(stats.players)) {
            const opp = opponent[p.team];
            if (!opp) continue;
            const { line } = p;
            const mins = p.minutes ?? 0;
            const active = mins > 0 || line.pts + line.reb + line.ast + line.stl + line.blk + line.tov > 0;
            if (!active) continue;
            players.push({
              event_id: game.id,
              game_date: item.gameDate,
              athlete_id: athleteId,
              player_name: p.name,
              team_abbr: p.team,
              opponent_abbr: opp,
              minutes: mins,
              pts: line.pts,
              reb: line.reb,
              ast: line.ast,
              threes: line.threes,
              stl: line.stl,
              blk: line.blk,
              tov: line.tov,
            });
          }
          return { gameRow, players };
        } catch (error) {
          problems.push(`NBA box score unavailable for ${item.label}: ${(error as Error).message}`);
          return null;
        }
      }),
    );

    const games: NbaGameRow[] = [];
    const players: NbaPlayerGameRow[] = [];
    for (const item of batch) {
      if (!item) continue;
      games.push(item.gameRow);
      players.push(...item.players);
    }
    if (games.length > 0) {
      await saveNbaGameCache(games, players);
      added += games.length;
    }
  }

  return { added, checkedDays: lookbackDays, problems };
}

function rankMap<T>(items: T[], key: (item: T) => string, score: (item: T) => number): Map<string, number> {
  const sorted = [...items].sort((a, b) => score(b) - score(a));
  return new Map(sorted.map((item, idx) => [key(item), idx + 1]));
}

function trailingStreak(valuesDesc: number[], threshold: number, label: string): string | null {
  let count = 0;
  for (const v of valuesDesc) {
    if (v >= threshold) count += 1;
    else break;
  }
  return count >= 3 ? `${threshold}+ ${label} in ${count} straight` : null;
}

/** Tonight's NBA matchup board, DD/TD radar, and hot players from cached recent box scores. */
export async function getNbaAngles(): Promise<NbaAnglesReport> {
  const sinceDate = easternDate(-WINDOW_DAYS);
  const existingGames = await listNbaGames(sinceDate);
  // If the cache is brand new (< 40 games), catch up 10 days automatically; otherwise check just the last 3 nights.
  const sync = await syncNbaGameCache({ lookbackDays: existingGames.length < 40 ? 10 : 3 });

  const [games, playerRows, todayBoard, injuries, watchlistRows, blacklistRows] = await Promise.all([
    listNbaGames(sinceDate),
    listNbaPlayerGames(sinceDate),
    getScoreboard("nba", {}, 60 * 1000).catch(() => ({ date: easternDate(0), games: [] })),
    getAllInjuries("nba").catch(() => new Map<string, LeagueInjury>()),
    listPlayers("watchlist", "nba").catch(() => []),
    listPlayers("blacklist", "nba").catch(() => []),
  ]);

  const problems = [...sync.problems];
  const watchlistIds = new Set(watchlistRows.map((r) => r.athlete_id));
  const blacklistIds = new Set(blacklistRows.map((r) => r.athlete_id));

  // Map teams playing tonight.
  const tonightByTeam = new Map<string, { opponent: string; gameLabel: string; gameDate: string }>();
  for (const g of todayBoard.games) {
    tonightByTeam.set(g.away.abbr, { opponent: g.home.abbr, gameLabel: g.label, gameDate: g.date });
    tonightByTeam.set(g.home.abbr, { opponent: g.away.abbr, gameLabel: g.label, gameDate: g.date });
  }

  // --- Team Defense Profiles (what each team gives up per game over the window) ---
  const teamTotals = new Map<
    string,
    { games: number; ptsFor: number; ptsAllowed: number; rebAllowed: number; astAllowed: number; threesAllowed: number }
  >();
  for (const g of games) {
    const h = teamTotals.get(g.home_abbr) ?? { games: 0, ptsFor: 0, ptsAllowed: 0, rebAllowed: 0, astAllowed: 0, threesAllowed: 0 };
    h.games += 1;
    h.ptsFor += g.home_score;
    h.ptsAllowed += g.away_score;
    teamTotals.set(g.home_abbr, h);

    const a = teamTotals.get(g.away_abbr) ?? { games: 0, ptsFor: 0, ptsAllowed: 0, rebAllowed: 0, astAllowed: 0, threesAllowed: 0 };
    a.games += 1;
    a.ptsFor += g.away_score;
    a.ptsAllowed += g.home_score;
    teamTotals.set(g.away_abbr, a);
  }
  for (const p of playerRows) {
    const def = teamTotals.get(p.opponent_abbr);
    if (!def) continue;
    def.rebAllowed += p.reb;
    def.astAllowed += p.ast;
    def.threesAllowed += p.threes;
  }

  const rawDefs = [...teamTotals.entries()]
    .filter(([, v]) => v.games > 0)
    .map(([team, v]) => ({
      team,
      games: v.games,
      ppg: round1(v.ptsFor / v.games),
      ptsAllowed: round1(v.ptsAllowed / v.games),
      threesAllowed: round1(v.threesAllowed / v.games),
      rebAllowed: round1(v.rebAllowed / v.games),
      astAllowed: round1(v.astAllowed / v.games),
      combinedPpg: round1((v.ptsFor + v.ptsAllowed) / v.games),
    }));

  const ptsRank = rankMap(rawDefs, (d) => d.team, (d) => d.ptsAllowed);
  const threesRank = rankMap(rawDefs, (d) => d.team, (d) => d.threesAllowed);
  const rebRank = rankMap(rawDefs, (d) => d.team, (d) => d.rebAllowed);
  const astRank = rankMap(rawDefs, (d) => d.team, (d) => d.astAllowed);

  const defenseProfiles: NbaTeamDefenseProfile[] = rawDefs
    .map((d) => ({
      ...d,
      ptsRank: ptsRank.get(d.team) ?? 15,
      threesRank: threesRank.get(d.team) ?? 15,
      rebRank: rebRank.get(d.team) ?? 15,
      astRank: astRank.get(d.team) ?? 15,
    }))
    .sort((a, b) => b.ptsAllowed - a.ptsAllowed);

  const defByTeam = new Map(defenseProfiles.map((d) => [d.team, d]));

  // --- Group Player Logs ---
  type NbaPlayerAgg = { athleteId: string; name: string; team: string; games: NbaPlayerGameRow[] };
  const byPlayer = new Map<string, NbaPlayerAgg>();
  for (const row of playerRows) {
    let agg = byPlayer.get(row.athlete_id);
    if (!agg) {
      agg = { athleteId: row.athlete_id, name: row.player_name, team: row.team_abbr, games: [] };
      byPlayer.set(row.athlete_id, agg);
    }
    agg.games.push(row);
    agg.team = row.team_abbr;
    agg.name = row.player_name;
  }

  const injuryFor = (team: string, name: string): LeagueInjury | null =>
    injuries.get(`${team}:${name.toLowerCase()}`) ?? injuries.get(name.toLowerCase()) ?? null;

  // --- 1 & 2. Double-Double & Triple-Double Radar ---
  const ddTdAll: NbaDdTdCandidate[] = [];
  for (const agg of byPlayer.values()) {
    const sortedDesc = [...agg.games].sort((a, b) => b.game_date.localeCompare(a.game_date) || b.event_id.localeCompare(a.event_id));
    if (sortedDesc.length < 4) continue;

    const gamesCount = sortedDesc.length;
    const ddCount = sortedDesc.filter((r) => doubleDigits(r) >= 2).length;
    const tdCount = sortedDesc.filter((r) => doubleDigits(r) >= 3).length;
    const nearTdCount = sortedDesc.filter(isNearTripleDouble).length;
    const nearDdCount = sortedDesc.filter(isNearDoubleDouble).length;

    if (ddCount === 0 && tdCount === 0 && nearTdCount === 0) continue;

    const l10 = sortedDesc.slice(0, 10);
    const l10DdCount = l10.filter((r) => doubleDigits(r) >= 2).length;
    const l10TdCount = l10.filter((r) => doubleDigits(r) >= 3).length;

    let ddStreak = 0;
    for (const r of sortedDesc) {
      if (doubleDigits(r) >= 2) ddStreak += 1;
      else break;
    }

    const avg = (rows: NbaPlayerGameRow[], pick: (r: NbaPlayerGameRow) => number) =>
      round1(rows.reduce((s, r) => s + pick(r), 0) / Math.max(1, rows.length));

    const match = tonightByTeam.get(agg.team) ?? null;
    const oppDef = match ? defByTeam.get(match.opponent) : null;

    ddTdAll.push({
      athleteId: agg.athleteId,
      name: agg.name,
      team: agg.team,
      headshot: headshotUrl(agg.athleteId, "nba"),
      espnUrl: playerUrl(agg.athleteId, "nba"),
      injury: injuryFor(agg.team, agg.name),
      onWatchlist: watchlistIds.has(agg.athleteId),
      onBlacklist: blacklistIds.has(agg.athleteId),
      playingTonight: match !== null,
      opponent: match?.opponent ?? null,
      gameLabel: match?.gameLabel ?? null,
      gameDate: match?.gameDate ?? null,
      games: gamesCount,
      ddCount,
      ddRate: round2(ddCount / gamesCount),
      l10DdCount,
      l10Games: l10.length,
      ddStreak,
      nearDdCount,
      tdCount,
      tdRate: round2(tdCount / gamesCount),
      l10TdCount,
      nearTdCount,
      avgPts: avg(l10, (r) => r.pts),
      avgReb: avg(l10, (r) => r.reb),
      avgAst: avg(l10, (r) => r.ast),
      avgMin: avg(l10, (r) => r.minutes),
      recentLines: sortedDesc.slice(0, 5).map((r) => `${r.pts}p/${r.reb}r/${r.ast}a`),
      oppRebRank: oppDef?.rebRank ?? null,
      oppAstRank: oppDef?.astRank ?? null,
      oppPtsRank: oppDef?.ptsRank ?? null,
    });
  }

  const tripleDoubleRadar = ddTdAll
    .filter((p) => p.tdCount >= 1 || p.nearTdCount >= 1 || (p.avgReb >= 6.5 && p.avgAst >= 6.5))
    .sort((a, b) => {
      const score = (p: NbaDdTdCandidate) =>
        p.tdCount * 8 + p.l10TdCount * 5 + p.nearTdCount * 3.5 + Math.min(p.avgReb, p.avgAst) * 0.9 + p.ddRate * 2;
      return score(b) - score(a);
    })
    .slice(0, 30);

  const doubleDoubleRadar = ddTdAll
    .filter((p) => p.ddCount >= 2)
    .sort((a, b) => {
      const score = (p: NbaDdTdCandidate) => p.ddRate * 12 + p.l10DdCount * 0.9 + p.ddStreak * 0.8 + p.nearDdCount * 0.3;
      return score(b) - score(a);
    })
    .slice(0, 40);

  // --- 3. Hot NBA Players (L5 surge or active streak across PTS / 3PM / AST / REB) ---
  const hotCandidates: (NbaHotPlayer & { strength: number })[] = [];
  for (const agg of byPlayer.values()) {
    const sortedDesc = [...agg.games].sort((a, b) => b.game_date.localeCompare(a.game_date) || b.event_id.localeCompare(a.event_id));
    if (sortedDesc.length < 6) continue;
    const l5 = sortedDesc.slice(0, 5);
    const match = tonightByTeam.get(agg.team) ?? null;
    const oppDef = match ? defByTeam.get(match.opponent) : null;

    const checks: {
      category: NbaHotCategory;
      pick: (r: NbaPlayerGameRow) => number;
      minL5: number;
      minDelta: number;
      streakFloor: number;
      streakLabel: string;
      weight: number;
      oppRank: number | null;
    }[] = [
      { category: "points", pick: (r) => r.pts, minL5: 18, minDelta: 3.5, streakFloor: 25, streakLabel: "PTS", weight: 0.45, oppRank: oppDef?.ptsRank ?? null },
      { category: "threes", pick: (r) => r.threes, minL5: 2.6, minDelta: 0.7, streakFloor: 3, streakLabel: "3PM", weight: 2.4, oppRank: oppDef?.threesRank ?? null },
      { category: "assists", pick: (r) => r.ast, minL5: 5.5, minDelta: 1.3, streakFloor: 8, streakLabel: "AST", weight: 1.3, oppRank: oppDef?.astRank ?? null },
      { category: "rebounds", pick: (r) => r.reb, minL5: 7.5, minDelta: 1.6, streakFloor: 10, streakLabel: "REB", weight: 1.1, oppRank: oppDef?.rebRank ?? null },
    ];

    let best: (NbaHotPlayer & { strength: number }) | null = null;
    for (const c of checks) {
      const windowAvg = round1(sortedDesc.reduce((s, r) => s + c.pick(r), 0) / sortedDesc.length);
      const l5Vals = l5.map(c.pick);
      const l5Avg = round1(l5Vals.reduce((s, v) => s + v, 0) / l5.length);
      const delta = round1(l5Avg - windowAvg);
      const streak = trailingStreak(sortedDesc.map(c.pick), c.streakFloor, c.streakLabel);

      if ((l5Avg < c.minL5 || delta < c.minDelta) && !streak) continue;
      const strength = Math.max(0, delta) * c.weight + (streak ? 2.2 : 0) + (c.oppRank && c.oppRank <= 8 ? 0.8 : 0);
      if (!best || strength > best.strength) {
        best = {
          athleteId: agg.athleteId,
          name: agg.name,
          team: agg.team,
          headshot: headshotUrl(agg.athleteId, "nba"),
          espnUrl: playerUrl(agg.athleteId, "nba"),
          injury: injuryFor(agg.team, agg.name),
          onWatchlist: watchlistIds.has(agg.athleteId),
          onBlacklist: blacklistIds.has(agg.athleteId),
          playingTonight: match !== null,
          opponent: match?.opponent ?? null,
          gameLabel: match?.gameLabel ?? null,
          category: c.category,
          l5Avg,
          windowAvg,
          delta,
          l5Values: l5Vals,
          streak,
          oppStatRank: c.oppRank,
          strength,
        };
      }
    }
    if (best) hotCandidates.push(best);
  }

  const hotPlayers: NbaHotPlayer[] = hotCandidates
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 40)
    .map((item) => {
      const rest: Partial<typeof item> = { ...item };
      delete rest.strength;
      return rest as NbaHotPlayer;
    });

  // --- 4. Tonight's Matchup & Defense Leak Board ---
  const tonightMatchups: NbaTonightMatchup[] = todayBoard.games
    .map((g) => {
      const awayDef = defByTeam.get(g.away.abbr) ?? null;
      const homeDef = defByTeam.get(g.home.abbr) ?? null;
      const projectedTotal = awayDef && homeDef ? round1((awayDef.combinedPpg + homeDef.combinedPpg) / 2) : null;
      const leaks: string[] = [];

      const checkLeaks = (offense: string, def: NbaTeamDefenseProfile | null) => {
        if (!def) return;
        if (def.threesRank <= 7) leaks.push(`${offense} 3s vs ${def.team} (#${def.threesRank} softest · ${def.threesAllowed} 3PM/g)`);
        if (def.rebRank <= 7) leaks.push(`${offense} REB vs ${def.team} (#${def.rebRank} softest · ${def.rebAllowed}/g)`);
        if (def.astRank <= 7) leaks.push(`${offense} AST vs ${def.team} (#${def.astRank} softest · ${def.astAllowed}/g)`);
        if (def.ptsRank <= 7) leaks.push(`${offense} PTS vs ${def.team} (#${def.ptsRank} softest · ${def.ptsAllowed}/g)`);
      };
      checkLeaks(g.away.abbr, homeDef);
      checkLeaks(g.home.abbr, awayDef);

      return {
        eventId: g.id,
        label: g.label,
        date: g.date,
        state: g.state,
        detail: g.detail,
        away: g.away.abbr,
        home: g.home.abbr,
        projectedTotal,
        awayDef,
        homeDef,
        leaks: leaks.slice(0, 4),
      };
    })
    .sort((a, b) => (b.projectedTotal ?? 0) - (a.projectedTotal ?? 0) || a.date.localeCompare(b.date));

  return {
    slateDate: todayBoard.date ?? easternDate(0),
    gamesCached: games.length,
    windowDays: WINDOW_DAYS,
    tonightGamesCount: todayBoard.games.length,
    tripleDoubleRadar,
    doubleDoubleRadar,
    hotPlayers,
    tonightMatchups,
    defenseProfiles,
    problems,
    fetchedAt: new Date().toISOString(),
  };
}
