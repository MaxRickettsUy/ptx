import { listNflGameFacts, listNflPlayerGames, type NflPlayerGameRow } from "./db";
import { getAllInjuries, headshotUrl, playerUrl, type LeagueInjury, type ScoreGame } from "./espn";
import { impliedPoints } from "./odds";
import type { TdScorer } from "./scorers";

export type ObviousWindow = "sun1" | "sun4" | "other";
export type ObviousTier = "green" | "trap";
export type ObviousStatus = "pending" | "live" | "hit" | "missed";

export type ObviousSignal = {
  text: string;
  tone: "good" | "bad" | "neutral";
};

export type ObviousScorer = {
  rank: number;
  athleteId: string;
  name: string;
  position: "RB" | "WR" | "TE";
  team: string;
  opponent: string;
  eventId: string;
  gameLabel: string;
  kickoff: string;
  gameState: "pre" | "in" | "post";
  gameDetail: string;
  window: ObviousWindow;
  indoor: boolean;
  headshot: string | null;
  espnUrl: string | null;
  injuryStatus: string | null;
  /** Stats strictly from weeks prior to the viewed week (no hindsight). */
  priorGames: number;
  priorTdGames: number;
  priorTds: number;
  priorTdRate: number;
  l5Games: number;
  l5TdGames: number;
  l5Tds: number;
  l5RushAttPerGame: number;
  l5TargetsPerGame: number;
  tdStreak: number;
  /** True if the player scored a rush/rec TD in their team's most recent prior game. */
  scoredLastWeek: boolean;
  /** True if the player missed their team's most recent prior game. */
  missedLastWeek: boolean;
  impliedPts: number | null;
  overUnder: number | null;
  teamSpread: number | null;
  oppL5TdPerGame: number | null;
  oppL5PosTdPerGame: number | null;
  tier: ObviousTier;
  matchupScore: number;
  signals: ObviousSignal[];
  /** Live / final result in this week's game. */
  touchdowns: number;
  status: ObviousStatus;
};

export type ObviousScorersReport = {
  week: number;
  throughPriorWeek: number;
  players: ObviousScorer[];
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function kickoffWindow(isoDate: string): ObviousWindow {
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return "other";
  const day = dt.toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" });
  if (day !== "Sun") return "other";
  const hr = Number(dt.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit" }));
  if (hr < 15) return "sun1";
  if (hr < 19) return "sun4";
  return "other";
}

function cleanInjuryStatus(injury: LeagueInjury | null): string | null {
  if (!injury?.status) return null;
  const s = injury.status.trim();
  const lower = s.toLowerCase();
  if (!s || lower === "active" || lower === "healthy") return null;
  return s;
}

/**
 * Builds the point-in-time "Obvious" anytime TD scorer list for `week` using ONLY games from
 * earlier weeks (`row.week < week`), then grades each player live against `liveScorers`.
 * Splits players into "green" (favorable matchup/environment) vs. "trap" (tough defense/script).
 */
export async function getObviousScorers(
  season: number,
  week: number,
  games: ScoreGame[],
  liveScorers: TdScorer[],
): Promise<ObviousScorersReport> {
  if (week < 4 || games.length === 0) {
    return { week, throughPriorWeek: Math.max(0, week - 1), players: [] };
  }

  const anyNotFinal = games.some((g) => g.state !== "post");
  const [allFacts, playerRows, injuries] = await Promise.all([
    listNflGameFacts(),
    listNflPlayerGames(),
    anyNotFinal ? getAllInjuries("nfl").catch(() => new Map<string, LeagueInjury>()) : Promise.resolve(new Map<string, LeagueInjury>()),
  ]);

  const facts = allFacts.filter((f) => f.season === season);
  const priorFacts = facts.filter((f) => f.week < week);
  const priorEvents = new Set(priorFacts.map((f) => f.event_id));
  const priorRows = playerRows.filter((r) => priorEvents.has(r.event_id));
  if (priorRows.length === 0) {
    return { week, throughPriorWeek: week - 1, players: [] };
  }

  const throughPriorWeek = priorRows.reduce((m, r) => (r.week > m ? r.week : m), 0);
  const l5MinWeek = Math.max(1, week - 5);

  // Track each team's prior game weeks so we know each team's most recent completed week.
  const teamPriorWeeks = new Map<string, number[]>();
  for (const f of priorFacts) {
    for (const abbr of [f.home_abbr, f.away_abbr]) {
      const list = teamPriorWeeks.get(abbr) ?? [];
      list.push(f.week);
      teamPriorWeeks.set(abbr, list);
    }
  }
  for (const list of teamPriorWeeks.values()) list.sort((a, b) => a - b);

  // Opponent defense TD leaks over the prior 5 weeks (week - 5 .. week - 1).
  const rowsByEventTeam = new Map<string, NflPlayerGameRow[]>();
  for (const r of priorRows) {
    if (r.week < l5MinWeek) continue;
    const k = `${r.event_id}:${r.team_abbr}`;
    const list = rowsByEventTeam.get(k) ?? [];
    list.push(r);
    rowsByEventTeam.set(k, list);
  }

  const defL5 = new Map<string, { games: number; tot: number; RB: number; WR: number; TE: number }>();
  for (const f of priorFacts) {
    if (f.week < l5MinWeek) continue;
    for (const [atk, def] of [
      [f.home_abbr, f.away_abbr],
      [f.away_abbr, f.home_abbr],
    ]) {
      const entry = defL5.get(def) ?? { games: 0, tot: 0, RB: 0, WR: 0, TE: 0 };
      entry.games += 1;
      for (const p of rowsByEventTeam.get(`${f.event_id}:${atk}`) ?? []) {
        const td = p.rush_td + p.rec_td;
        entry.tot += td;
        if (p.position === "RB" || p.position === "WR" || p.position === "TE") entry[p.position] += td;
      }
      defL5.set(def, entry);
    }
  }

  // Map every team playing in `week` to its matchup context.
  const teamMatchup = new Map<
    string,
    {
      opponent: string;
      game: ScoreGame;
      impliedPts: number | null;
      teamSpread: number | null;
    }
  >();
  for (const g of games) {
    const imp = g.overUnder !== null && g.spread !== null ? impliedPoints(g.overUnder, g.spread) : null;
    teamMatchup.set(g.away.abbr, {
      opponent: g.home.abbr,
      game: g,
      impliedPts: imp ? round1(imp.away) : null,
      teamSpread: g.spread !== null ? -g.spread : null,
    });
    teamMatchup.set(g.home.abbr, {
      opponent: g.away.abbr,
      game: g,
      impliedPts: imp ? round1(imp.home) : null,
      teamSpread: g.spread,
    });
  }

  // Live/final TD lookup for this week's games.
  const gameByLabel = new Map(games.map((g) => [g.label, g]));
  const liveTds = new Map<string, number>();
  for (const s of liveScorers) {
    const g = gameByLabel.get(s.game);
    if (g) liveTds.set(`${g.id}:${s.athleteId}`, s.touchdowns);
  }

  // Aggregate prior skill-player (RB/WR/TE) logs.
  type Agg = {
    athleteId: string;
    name: string;
    position: "RB" | "WR" | "TE";
    team: string;
    rows: NflPlayerGameRow[];
  };
  const byAthlete = new Map<string, Agg>();
  for (const r of priorRows) {
    if (r.position === "QB") continue;
    let agg = byAthlete.get(r.athlete_id);
    if (!agg) {
      agg = { athleteId: r.athlete_id, name: r.player_name, position: r.position, team: r.team_abbr, rows: [] };
      byAthlete.set(r.athlete_id, agg);
    }
    agg.rows.push(r);
    // Keep latest team/name if traded mid-season.
    agg.team = r.team_abbr;
    agg.name = r.player_name;
  }

  const minGames = Math.min(4, Math.max(2, week - 2));
  const minTds = week >= 10 ? 5 : Math.max(2, Math.floor(week / 2));

  const candidates: { score: number; player: Omit<ObviousScorer, "rank"> }[] = [];

  for (const agg of byAthlete.values()) {
    const m = teamMatchup.get(agg.team);
    if (!m) continue;
    const sorted = [...agg.rows].sort((a, b) => a.week - b.week);
    const priorGames = sorted.length;
    const priorTds = sorted.reduce((s, r) => s + r.rush_td + r.rec_td, 0);
    if (priorGames < minGames || priorTds < minTds) continue;

    // Require recent activity (played in at least one of their team's last 2 prior games)
    // so long-term IR players don't clog the list.
    const teamWeeks = teamPriorWeeks.get(agg.team) ?? [];
    const lastTeamWeek = teamWeeks.at(-1) ?? week - 1;
    const prevTeamWeek = teamWeeks.at(-2) ?? lastTeamWeek - 1;
    const lastPlayedWeek = sorted.at(-1)?.week ?? 0;
    if (lastPlayedWeek < prevTeamWeek) continue;

    const injury = injuries.get(`${agg.team}:${agg.name.toLowerCase()}`) ?? injuries.get(agg.name.toLowerCase()) ?? null;
    const injuryStatus = cleanInjuryStatus(injury);
    if (injuryStatus && injuryStatus.toLowerCase().includes("injured reserve")) continue;

    const priorTdGames = sorted.filter((r) => r.rush_td + r.rec_td >= 1).length;
    const priorTdRate = round2(priorTdGames / priorGames);
    const l5Rows = sorted.filter((r) => r.week >= l5MinWeek);
    const l5Games = l5Rows.length;
    const l5TdGames = l5Rows.filter((r) => r.rush_td + r.rec_td >= 1).length;
    const l5Tds = l5Rows.reduce((s, r) => s + r.rush_td + r.rec_td, 0);
    const l5RushAttPerGame = l5Games ? round1(l5Rows.reduce((s, r) => s + r.rush_att, 0) / l5Games) : 0;
    const l5TargetsPerGame = l5Games ? round1(l5Rows.reduce((s, r) => s + r.targets, 0) / l5Games) : 0;
    const l5Rate = l5Games ? l5TdGames / l5Games : priorTdRate;
    const l5Touches = l5RushAttPerGame + l5TargetsPerGame;

    // Current consecutive TD-game streak entering this week.
    let tdStreak = 0;
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i].rush_td + sorted[i].rec_td >= 1) tdStreak++;
      else break;
    }

    const lastTeamGameRow = sorted.find((r) => r.week === lastTeamWeek);
    const missedLastWeek = !lastTeamGameRow;
    const scoredLastWeek = Boolean(lastTeamGameRow && lastTeamGameRow.rush_td + lastTeamGameRow.rec_td >= 1);

    const obviousScore = (priorTdGames / (priorGames + 2)) * 90 + priorTds * 2.2 + l5Rate * 25 + l5Touches * 0.7;

    // Matchup / environment classification (Green Light vs. Trap Matchup).
    const oppDef = defL5.get(m.opponent);
    const oppL5TdPerGame = oppDef && oppDef.games > 0 ? round2(oppDef.tot / oppDef.games) : null;
    const oppL5PosTdPerGame = oppDef && oppDef.games > 0 ? round2(oppDef[agg.position] / oppDef.games) : null;

    let matchupScore = 0;
    const signals: ObviousSignal[] = [];

    if (m.impliedPts !== null) {
      if (m.impliedPts >= 25.0) {
        matchupScore += 2;
        signals.push({ text: `${m.impliedPts} imp`, tone: "good" });
      } else if (m.impliedPts <= 19.5) {
        matchupScore -= 2;
        signals.push({ text: `${m.impliedPts} imp`, tone: "bad" });
      }
    }

    if (oppL5PosTdPerGame !== null) {
      const posSoft = agg.position === "TE" ? oppL5PosTdPerGame >= 0.6 : oppL5PosTdPerGame >= 1.1;
      const posTough = agg.position === "TE" ? oppL5PosTdPerGame <= 0.25 : oppL5PosTdPerGame <= 0.5;
      if (posSoft) {
        matchupScore += 2;
        signals.push({ text: `${m.opponent} ${oppL5PosTdPerGame} ${agg.position}/g`, tone: "good" });
      } else if (posTough) {
        matchupScore -= 2;
        signals.push({ text: `${m.opponent} ${oppL5PosTdPerGame} ${agg.position}/g`, tone: "bad" });
      }
    }

    if (oppL5TdPerGame !== null) {
      if (oppL5TdPerGame >= 2.75) {
        matchupScore += 1.5;
        if (signals.length < 2) signals.push({ text: `${m.opponent} ${oppL5TdPerGame} TD/g`, tone: "good" });
      } else if (oppL5TdPerGame <= 1.65) {
        matchupScore -= 1.5;
        if (signals.length < 2) signals.push({ text: `${m.opponent} ${oppL5TdPerGame} TD/g`, tone: "bad" });
      }
    }

    if (agg.position === "RB" && m.teamSpread !== null) {
      if (m.teamSpread >= 5.5) {
        matchupScore -= 1.5;
        signals.push({ text: `+${m.teamSpread} dog RB`, tone: "bad" });
      } else if (m.teamSpread <= -3.5) {
        matchupScore += 1;
        if (signals.length < 3) signals.push({ text: `${m.teamSpread} fav RB`, tone: "good" });
      }
    }

    const indoor = Boolean(m.game.indoor);
    if (agg.position === "WR" && indoor) {
      matchupScore += 1.5;
      signals.push({ text: "Indoor WR", tone: "good" });
    } else if (agg.position === "TE" && !indoor) {
      matchupScore += 0.5;
    }

    if (tdStreak >= 3) {
      signals.push({ text: `${tdStreak}-gm streak`, tone: "good" });
    }

    const touchdowns = liveTds.get(`${m.game.id}:${agg.athleteId}`) ?? 0;
    const status: ObviousStatus =
      touchdowns >= 1
        ? "hit"
        : m.game.state === "post"
          ? "missed"
          : m.game.state === "in"
            ? "live"
            : "pending";

    candidates.push({
      score: obviousScore,
      player: {
        athleteId: agg.athleteId,
        name: agg.name,
        position: agg.position,
        team: agg.team,
        opponent: m.opponent,
        eventId: m.game.id,
        gameLabel: m.game.label,
        kickoff: m.game.date,
        gameState: m.game.state,
        gameDetail: m.game.detail,
        window: kickoffWindow(m.game.date),
        indoor,
        headshot: headshotUrl(agg.athleteId, "nfl"),
        espnUrl: playerUrl(agg.athleteId, "nfl"),
        injuryStatus,
        priorGames,
        priorTdGames,
        priorTds,
        priorTdRate,
        l5Games,
        l5TdGames,
        l5Tds,
        l5RushAttPerGame,
        l5TargetsPerGame,
        tdStreak,
        scoredLastWeek,
        missedLastWeek,
        impliedPts: m.impliedPts,
        overUnder: m.game.overUnder,
        teamSpread: m.teamSpread,
        oppL5TdPerGame,
        oppL5PosTdPerGame,
        tier: matchupScore >= 0 ? "green" : "trap",
        matchupScore: round1(matchupScore),
        signals: signals.slice(0, 3),
        touchdowns,
        status,
      },
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  const players: ObviousScorer[] = candidates.slice(0, 24).map(({ player }, idx) => ({
    rank: idx + 1,
    ...player,
  }));

  return { week, throughPriorWeek, players };
}
