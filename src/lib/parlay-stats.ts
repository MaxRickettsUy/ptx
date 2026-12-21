import { listNflPlayerGames, listParlays, modelOf, type LegRow, type ParlayRow } from "./db";
import { headshotUrl, playerUrl } from "./espn";
import { impliedPayout } from "./odds";
import { STATS, isStatKey, type Sport } from "./stats";

export type SportFilter = "all" | Sport;

export type MarketStat = {
  stat: string;
  label: string;
  sport: Sport;
  legs: number;
  hits: number;
  losses: number;
  pushes: number;
  hitRate: number | null;
  overLegs: number;
  overHits: number;
  underLegs: number;
  underHits: number;
  /** Signed average margin vs. the line on numeric settled legs (+ beat, - missed). */
  avgMargin: number | null;
  /** Average miss distance on lost numeric legs (line >= 1.5). */
  avgMissBy: number | null;
  nearMisses: number;
  numericLosses: number;
};

export type KillerStat = {
  key: string;
  label: string;
  sport: Sport;
  count: number;
  athleteId?: string;
  team?: string | null;
};

export type TimelinePoint = {
  date: string;
  slips: number;
  won: number;
  lost: number;
  legs: number;
  hitLegs: number;
  dayProfit: number;
  cumProfit: number;
  cumHitRate: number | null;
};

export type TdStackSlipDiag = {
  id: string;
  name: string;
  createdAt: string;
  isMock: boolean;
  outcome: "won" | "lost" | "push";
  hits: number;
  legs: number;
  gameLabel: string;
  /** Team(s) targeted; single team for 3-same-team, two teams for 2+2 shootout. */
  teams: string[];
  /** Distinct rush/rec TD scorers actually produced by the targeted team(s) in that game, when cached. */
  actualDistinctScorers: Record<string, number> | null;
  diagnosis: "won" | "player_selection" | "game_environment" | "unknown";
  missedPlayers: string[];
};

export type TdStackStrategyReport = {
  key: "same_team_3_td" | "same_game_2x2_td";
  label: string;
  slips: number;
  won: number;
  lost: number;
  nearMissSlips: number;
  legs: number;
  hitLegs: number;
  legHitRate: number | null;
  playerSelectionMisses: number;
  gameEnvironmentMisses: number;
  byPosition: { position: string; hits: number; losses: number; hitRate: number | null }[];
  recent: TdStackSlipDiag[];
};

export type PersonalEdgeLookup = {
  /** Keyed by `${sport}:${athleteId}` */
  players: Record<string, { hits: number; losses: number; legs: number; hitRate: number }>;
  /** Keyed by `${sport}:${stat}` */
  markets: Record<string, { hits: number; losses: number; legs: number; hitRate: number }>;
};

export type PlayerEdge = {
  athleteId: string;
  name: string;
  team: string | null;
  sport: Sport;
  headshot: string | null;
  espnUrl: string | null;
  legs: number;
  hits: number;
  losses: number;
  hitRate: number;
  topMarkets: string[];
};

export type BucketStat = {
  label: string;
  slips: number;
  won: number;
  lost: number;
  winRate: number | null;
  legs: number;
  hitLegs: number;
  legHitRate: number | null;
  wagered: number;
  returned: number;
  netProfit: number;
};

export type RecentWin = {
  id: string;
  name: string;
  createdAt: string;
  legs: number;
  sports: Sport[];
  wager: number | null;
  payout: number | null;
};

export type MyParlaysReport = {
  sport: SportFilter;
  includeMocks: boolean;
  overview: {
    totalSlips: number;
    settledSlips: number;
    openSlips: number;
    wonSlips: number;
    lostSlips: number;
    pushSlips: number;
    slipWinRate: number | null;
    settledLegs: number;
    hitLegs: number;
    lostLegs: number;
    legHitRate: number | null;
    overLegs: number;
    overHits: number;
    underLegs: number;
    underHits: number;
    wagered: number;
    returned: number;
    netProfit: number;
    roi: number | null;
  };
  markets: MarketStat[];
  bySize: BucketStat[];
  byBuilder: BucketStat[];
  realVsMock: { real: BucketStat; mock: BucketStat };
  oneLegKillers: {
    oneLegAwaySlips: number;
    lostMultiLegSlips: number;
    byMarket: KillerStat[];
    byPlayer: KillerStat[];
  };
  marginSummary: {
    nearMisses: number;
    numericLosses: number;
    nearMissRate: number | null;
  };
  timeline: TimelinePoint[];
  tdStacks: TdStackStrategyReport[];
  mvps: PlayerEdge[];
  traps: PlayerEdge[];
  recentWins: RecentWin[];
  fetchedAt: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const rate = (hits: number, total: number) => (total > 0 ? Math.round((hits / total) * 1000) / 1000 : null);

function slipOutcome(parlay: ParlayRow): "won" | "lost" | "push" | null {
  if (parlay.marked_lost_at !== null) return "lost";
  return parlay.result;
}

function slipFinances(parlay: ParlayRow, outcome: "won" | "lost" | "push" | null): { wager: number; returned: number; payout: number | null } {
  const wager = parlay.wager === null ? 0 : Number(parlay.wager);
  const multiplier = parlay.multiplier === null ? null : Number(parlay.multiplier);
  const payout =
    parlay.payout !== null
      ? Number(parlay.payout)
      : parlay.wager !== null
        ? impliedPayout(wager, { odds: parlay.odds, multiplier })
        : null;
  if (outcome === "won") return { wager, returned: payout ?? 0, payout };
  if (outcome === "push") return { wager, returned: wager, payout };
  return { wager, returned: 0, payout };
}

function builderLabel(parlay: ParlayRow): string {
  const model = modelOf(parlay);
  if (parlay.by_human && model) return "Co-built";
  if (parlay.by_human) return "You";
  if (model === "claude") return "Claude";
  if (model === "chatgpt") return "ChatGPT";
  if (model === "gemini") return "Gemini";
  return "Other";
}

function sizeBucket(legCount: number): string {
  if (legCount <= 2) return "1–2 legs";
  if (legCount === 3) return "3 legs";
  if (legCount === 4) return "4 legs";
  return "5+ legs";
}

const SIZE_ORDER = ["1–2 legs", "3 legs", "4 legs", "5+ legs"];
const BUILDER_ORDER = ["You", "Co-built", "Claude", "ChatGPT", "Gemini", "Other"];

const round1 = (n: number) => Math.round(n * 10) / 10;

function legMargin(leg: LegRow): number | null {
  if (leg.final_value === null) return null;
  const val = Number(leg.final_value);
  const line = Number(leg.line);
  if (!Number.isFinite(val) || !Number.isFinite(line)) return null;
  return leg.direction === "over" ? val - line : line - val;
}

/** True when a lost numeric prop leg (excluding binary 0.5 yes/no props) barely missed the line. */
function isNearMiss(leg: LegRow, margin: number): boolean {
  const line = Number(leg.line);
  if (line < 1.5 || margin >= 0) return false;
  const missBy = Math.abs(margin);
  if (line < 10) return missBy <= 1.5;
  return missBy <= Math.max(4, line * 0.12);
}

function classifyTdStack(
  parlay: ParlayRow,
): { key: "same_team_3_td" | "same_game_2x2_td"; eventId: string; gameLabel: string; teams: string[]; tdLegs: LegRow[] } | null {
  const active = parlay.legs.filter((l) => l.voided_at === null);
  const tdLegs = active.filter(
    (l) => l.sport === "nfl" && l.stat === "touchdowns" && l.direction === "over" && Number(l.line) <= 0.5,
  );
  if (tdLegs.length < 3) return null;
  const byEvent = new Map<string, LegRow[]>();
  for (const leg of tdLegs) {
    const arr = byEvent.get(leg.event_id) ?? [];
    arr.push(leg);
    byEvent.set(leg.event_id, arr);
  }
  for (const [eventId, eventLegs] of byEvent) {
    const byTeam = new Map<string, LegRow[]>();
    for (const leg of eventLegs) {
      const team = leg.team_abbr ?? "UNK";
      const arr = byTeam.get(team) ?? [];
      arr.push(leg);
      byTeam.set(team, arr);
    }
    // Same game, 2+ TDs on EACH team
    const twoPlusTeams = [...byTeam.entries()].filter(([, list]) => list.length >= 2);
    if (twoPlusTeams.length >= 2) {
      return {
        key: "same_game_2x2_td",
        eventId,
        gameLabel: eventLegs[0].game_label,
        teams: twoPlusTeams.map(([team]) => team),
        tdLegs: eventLegs,
      };
    }
    // Same team, 3+ anytime TDs
    const threeTeam = [...byTeam.entries()].find(([, list]) => list.length >= 3);
    if (threeTeam) {
      return {
        key: "same_team_3_td",
        eventId,
        gameLabel: eventLegs[0].game_label,
        teams: [threeTeam[0]],
        tdLegs: threeTeam[1],
      };
    }
  }
  return null;
}

/** Lightweight personal win/loss lookup by player and market for overlaying onto Stats views. */
export async function getPersonalEdges(sport?: Sport): Promise<PersonalEdgeLookup> {
  const all = await listParlays();
  const playerAgg = new Map<string, { hits: number; losses: number }>();
  const marketAgg = new Map<string, { hits: number; losses: number }>();

  for (const p of all) {
    if (p.is_mock) continue;
    for (const leg of p.legs) {
      if (leg.voided_at !== null || (leg.result !== "hit" && leg.result !== "lost")) continue;
      if (sport && leg.sport !== sport) continue;
      const isHit = leg.result === "hit";
      const pKey = `${leg.sport}:${leg.athlete_id}`;
      const pe = playerAgg.get(pKey) ?? { hits: 0, losses: 0 };
      if (isHit) pe.hits += 1;
      else pe.losses += 1;
      playerAgg.set(pKey, pe);

      const mKey = `${leg.sport}:${leg.stat}`;
      const me = marketAgg.get(mKey) ?? { hits: 0, losses: 0 };
      if (isHit) me.hits += 1;
      else me.losses += 1;
      marketAgg.set(mKey, me);
    }
  }

  const players: PersonalEdgeLookup["players"] = {};
  for (const [k, v] of playerAgg) {
    const legs = v.hits + v.losses;
    players[k] = { ...v, legs, hitRate: Math.round((v.hits / legs) * 1000) / 1000 };
  }
  const markets: PersonalEdgeLookup["markets"] = {};
  for (const [k, v] of marketAgg) {
    const legs = v.hits + v.losses;
    markets[k] = { ...v, legs, hitRate: Math.round((v.hits / legs) * 1000) / 1000 };
  }
  return { players, markets };
}

/** Personal betting performance computed directly from settled parlays and legs in Supabase. */
export async function getMyParlaysReport(options: { sport?: SportFilter; includeMocks?: boolean } = {}): Promise<MyParlaysReport> {
  const sport: SportFilter = options.sport ?? "all";
  const includeMocks = options.includeMocks ?? false;
  const [all, nflPlayerGames] = await Promise.all([
    listParlays(),
    listNflPlayerGames().catch(() => []),
  ]);

  // Distinct rush/rec TD scorers per (event_id, team_abbr) for diagnosing NFL TD-stack slips.
  const distinctByEventTeam = new Map<string, Set<string>>();
  const cachedEvents = new Set<string>();
  for (const row of nflPlayerGames) {
    cachedEvents.add(row.event_id);
    if (row.rush_td + row.rec_td >= 1) {
      const k = `${row.event_id}:${row.team_abbr}`;
      let set = distinctByEventTeam.get(k);
      if (!set) {
        set = new Set();
        distinctByEventTeam.set(k, set);
      }
      set.add(row.athlete_id);
    }
  }

  const sportParlays = all.filter((p) => sport === "all" || p.legs.some((l) => l.sport === sport));
  const parlays = sportParlays.filter((p) => includeMocks || !p.is_mock);

  let settledSlips = 0;
  let openSlips = 0;
  let wonSlips = 0;
  let lostSlips = 0;
  let pushSlips = 0;
  let wagered = 0;
  let returned = 0;

  let settledLegs = 0;
  let hitLegs = 0;
  let lostLegs = 0;
  let overLegs = 0;
  let overHits = 0;
  let underLegs = 0;
  let underHits = 0;
  let totalNearMisses = 0;
  let totalNumericLosses = 0;

  type MutableBucket = {
    label: string;
    slips: number;
    won: number;
    lost: number;
    legs: number;
    hitLegs: number;
    wagered: number;
    returned: number;
  };
  const sizes = new Map<string, MutableBucket>();
  const builders = new Map<string, MutableBucket>();
  const realBucket: MutableBucket = { label: "Real slips", slips: 0, won: 0, lost: 0, legs: 0, hitLegs: 0, wagered: 0, returned: 0 };
  const mockBucket: MutableBucket = { label: "Mock / sandbox", slips: 0, won: 0, lost: 0, legs: 0, hitLegs: 0, wagered: 0, returned: 0 };

  const marketMap = new Map<
    string,
    MarketStat & { marginSum: number; marginCount: number; missSum: number; missCount: number }
  >();
  const playerMap = new Map<
    string,
    {
      athleteId: string;
      name: string;
      team: string | null;
      sport: Sport;
      legs: number;
      hits: number;
      losses: number;
      markets: Map<string, number>;
    }
  >();
  const recentWins: RecentWin[] = [];

  // 1-leg-away killers
  let oneLegAwaySlips = 0;
  let lostMultiLegSlips = 0;
  const killerMarkets = new Map<string, KillerStat>();
  const killerPlayers = new Map<string, KillerStat>();

  // Daily P/L & hit rate timeline
  const byDay = new Map<string, { slips: number; won: number; lost: number; legs: number; hitLegs: number; profit: number }>();

  // TD Stack diagnostics
  type MutableStack = {
    key: "same_team_3_td" | "same_game_2x2_td";
    label: string;
    slips: number;
    won: number;
    lost: number;
    nearMissSlips: number;
    legs: number;
    hitLegs: number;
    playerSelectionMisses: number;
    gameEnvironmentMisses: number;
    byPosition: Map<string, { hits: number; losses: number }>;
    recent: TdStackSlipDiag[];
  };
  const stackMap = new Map<"same_team_3_td" | "same_game_2x2_td", MutableStack>([
    [
      "same_team_3_td",
      {
        key: "same_team_3_td",
        label: "Same team, 3 anytime TDs",
        slips: 0,
        won: 0,
        lost: 0,
        nearMissSlips: 0,
        legs: 0,
        hitLegs: 0,
        playerSelectionMisses: 0,
        gameEnvironmentMisses: 0,
        byPosition: new Map(),
        recent: [],
      },
    ],
    [
      "same_game_2x2_td",
      {
        key: "same_game_2x2_td",
        label: "Same game, 2 TDs each team",
        slips: 0,
        won: 0,
        lost: 0,
        nearMissSlips: 0,
        legs: 0,
        hitLegs: 0,
        playerSelectionMisses: 0,
        gameEnvironmentMisses: 0,
        byPosition: new Map(),
        recent: [],
      },
    ],
  ]);

  // Populate Real vs Mock comparison across all slips for the selected sport.
  for (const parlay of sportParlays) {
    const outcome = slipOutcome(parlay);
    if (outcome === null) continue;
    const bucket = parlay.is_mock ? mockBucket : realBucket;
    const { wager, returned: ret } = slipFinances(parlay, outcome);
    const decided = parlay.legs.filter(
      (l) => l.voided_at === null && (sport === "all" || l.sport === sport) && (l.result === "hit" || l.result === "lost"),
    );
    bucket.slips += 1;
    if (outcome === "won") bucket.won += 1;
    if (outcome === "lost") bucket.lost += 1;
    bucket.legs += decided.length;
    bucket.hitLegs += decided.filter((l) => l.result === "hit").length;
    bucket.wagered += wager;
    bucket.returned += ret;
  }

  const getBucket = (map: Map<string, MutableBucket>, label: string): MutableBucket => {
    let b = map.get(label);
    if (!b) {
      b = { label, slips: 0, won: 0, lost: 0, legs: 0, hitLegs: 0, wagered: 0, returned: 0 };
      map.set(label, b);
    }
    return b;
  };

  const countLeg = (leg: LegRow) => {
    if (leg.voided_at !== null || leg.result === null) return;
    if (sport !== "all" && leg.sport !== sport) return;
    const isHit = leg.result === "hit";
    const isLoss = leg.result === "lost";
    const isPush = leg.result === "push";

    if (isHit || isLoss) {
      settledLegs += 1;
      if (isHit) hitLegs += 1;
      if (isLoss) lostLegs += 1;
      if (leg.direction === "over") {
        overLegs += 1;
        if (isHit) overHits += 1;
      } else {
        underLegs += 1;
        if (isHit) underHits += 1;
      }
    }

    const mKey = `${leg.sport}:${leg.stat}`;
    const label = isStatKey(leg.stat) ? STATS[leg.stat].label : leg.stat;
    let m = marketMap.get(mKey);
    if (!m) {
      m = {
        stat: leg.stat,
        label,
        sport: leg.sport,
        legs: 0,
        hits: 0,
        losses: 0,
        pushes: 0,
        hitRate: null,
        overLegs: 0,
        overHits: 0,
        underLegs: 0,
        underHits: 0,
        avgMargin: null,
        avgMissBy: null,
        nearMisses: 0,
        numericLosses: 0,
        marginSum: 0,
        marginCount: 0,
        missSum: 0,
        missCount: 0,
      };
      marketMap.set(mKey, m);
    }
    if (isPush) {
      m.pushes += 1;
    } else {
      m.legs += 1;
      if (isHit) m.hits += 1;
      if (isLoss) m.losses += 1;
      if (leg.direction === "over") {
        m.overLegs += 1;
        if (isHit) m.overHits += 1;
      } else {
        m.underLegs += 1;
        if (isHit) m.underHits += 1;
      }

      const margin = legMargin(leg);
      if (margin !== null && Number(leg.line) >= 1.5) {
        m.marginSum += margin;
        m.marginCount += 1;
        if (isLoss) {
          m.numericLosses += 1;
          totalNumericLosses += 1;
          m.missSum += Math.abs(margin);
          m.missCount += 1;
          if (isNearMiss(leg, margin)) {
            m.nearMisses += 1;
            totalNearMisses += 1;
          }
        }
      }
    }

    if (isHit || isLoss) {
      const pKey = `${leg.sport}:${leg.athlete_id}`;
      let p = playerMap.get(pKey);
      if (!p) {
        p = {
          athleteId: leg.athlete_id,
          name: leg.player_name,
          team: leg.team_abbr,
          sport: leg.sport,
          legs: 0,
          hits: 0,
          losses: 0,
          markets: new Map(),
        };
        playerMap.set(pKey, p);
      }
      p.legs += 1;
      if (isHit) p.hits += 1;
      if (isLoss) p.losses += 1;
      if (!p.team && leg.team_abbr) p.team = leg.team_abbr;
      p.markets.set(label, (p.markets.get(label) ?? 0) + 1);
    }
  };

  for (const parlay of parlays) {
    const outcome = slipOutcome(parlay);
    for (const leg of parlay.legs) countLeg(leg);

    if (outcome === null) {
      openSlips += 1;
      continue;
    }

    settledSlips += 1;
    if (outcome === "won") wonSlips += 1;
    else if (outcome === "lost") lostSlips += 1;
    else pushSlips += 1;

    const { wager, returned: ret, payout } = slipFinances(parlay, outcome);
    wagered += wager;
    returned += ret;

    const activeLegs = parlay.legs.filter((l) => l.voided_at === null);
    const decidedLegs = activeLegs.filter((l) => (sport === "all" || l.sport === sport) && (l.result === "hit" || l.result === "lost"));
    const slipHits = decidedLegs.filter((l) => l.result === "hit").length;
    const slipLosses = decidedLegs.filter((l) => l.result === "lost");

    for (const bucket of [getBucket(sizes, sizeBucket(activeLegs.length)), getBucket(builders, builderLabel(parlay))]) {
      bucket.slips += 1;
      if (outcome === "won") bucket.won += 1;
      if (outcome === "lost") bucket.lost += 1;
      bucket.legs += decidedLegs.length;
      bucket.hitLegs += slipHits;
      bucket.wagered += wager;
      bucket.returned += ret;
    }

    // Track 1-leg-away killers
    if (outcome === "lost" && decidedLegs.length >= 2) {
      lostMultiLegSlips += 1;
      if (slipLosses.length === 1) {
        oneLegAwaySlips += 1;
        const culprit = slipLosses[0];
        const mKey = `${culprit.sport}:${culprit.stat}`;
        const mLabel = isStatKey(culprit.stat) ? STATS[culprit.stat].label : culprit.stat;
        const km = killerMarkets.get(mKey) ?? { key: mKey, label: mLabel, sport: culprit.sport, count: 0 };
        km.count += 1;
        killerMarkets.set(mKey, km);

        const pKey = `${culprit.sport}:${culprit.athlete_id}`;
        const kp = killerPlayers.get(pKey) ?? {
          key: pKey,
          label: culprit.player_name,
          sport: culprit.sport,
          count: 0,
          athleteId: culprit.athlete_id,
          team: culprit.team_abbr,
        };
        if (culprit.team_abbr) kp.team = culprit.team_abbr;
        kp.count += 1;
        killerPlayers.set(pKey, kp);
      }
    }

    // Timeline aggregation by local YYYY-MM-DD of created_at
    const dayKey = parlay.created_at.slice(0, 10);
    const dayEntry = byDay.get(dayKey) ?? { slips: 0, won: 0, lost: 0, legs: 0, hitLegs: 0, profit: 0 };
    dayEntry.slips += 1;
    if (outcome === "won") dayEntry.won += 1;
    if (outcome === "lost") dayEntry.lost += 1;
    dayEntry.legs += decidedLegs.length;
    dayEntry.hitLegs += slipHits;
    dayEntry.profit += ret - wager;
    byDay.set(dayKey, dayEntry);

    // TD Stack Diagnostics (NFL)
    if (sport === "all" || sport === "nfl") {
      const stack = classifyTdStack(parlay);
      if (stack) {
        const s = stackMap.get(stack.key)!;
        const stackDecided = stack.tdLegs.filter((l) => l.result === "hit" || l.result === "lost");
        const stackHits = stackDecided.filter((l) => l.result === "hit").length;
        const stackMisses = stackDecided.filter((l) => l.result === "lost");

        s.slips += 1;
        if (outcome === "won") s.won += 1;
        if (outcome === "lost") s.lost += 1;
        if (outcome === "lost" && stackMisses.length === 1) s.nearMissSlips += 1;
        s.legs += stackDecided.length;
        s.hitLegs += stackHits;

        for (const leg of stackDecided) {
          const pos = leg.player_position ?? "Other";
          const pe = s.byPosition.get(pos) ?? { hits: 0, losses: 0 };
          if (leg.result === "hit") pe.hits += 1;
          else pe.losses += 1;
          s.byPosition.set(pos, pe);
        }

        let actualDistinctScorers: Record<string, number> | null = null;
        let diagnosis: TdStackSlipDiag["diagnosis"] = outcome === "won" ? "won" : "unknown";
        if (cachedEvents.has(stack.eventId)) {
          actualDistinctScorers = {};
          for (const team of stack.teams) {
            actualDistinctScorers[team] = distinctByEventTeam.get(`${stack.eventId}:${team}`)?.size ?? 0;
          }
          if (outcome === "lost") {
            const envHit =
              stack.key === "same_team_3_td"
                ? (actualDistinctScorers[stack.teams[0]] ?? 0) >= 3
                : stack.teams.every((t) => (actualDistinctScorers![t] ?? 0) >= 2);
            diagnosis = envHit ? "player_selection" : "game_environment";
            if (envHit) s.playerSelectionMisses += 1;
            else s.gameEnvironmentMisses += 1;
          }
        }

        if (s.recent.length < 6) {
          s.recent.push({
            id: parlay.id,
            name: parlay.name,
            createdAt: parlay.created_at,
            isMock: parlay.is_mock,
            outcome,
            hits: stackHits,
            legs: stackDecided.length,
            gameLabel: stack.gameLabel,
            teams: stack.teams,
            actualDistinctScorers,
            diagnosis,
            missedPlayers: stackMisses.map((l) => l.player_name),
          });
        }
      }
    }

    if (outcome === "won" && recentWins.length < 8) {
      recentWins.push({
        id: parlay.id,
        name: parlay.name,
        createdAt: parlay.created_at,
        legs: activeLegs.length,
        sports: [...new Set(activeLegs.map((l) => l.sport))],
        wager: parlay.wager === null ? null : Number(parlay.wager),
        payout,
      });
    }
  }

  const finalizeBucket = (b: MutableBucket): BucketStat => ({
    label: b.label,
    slips: b.slips,
    won: b.won,
    lost: b.lost,
    winRate: rate(b.won, b.won + b.lost),
    legs: b.legs,
    hitLegs: b.hitLegs,
    legHitRate: rate(b.hitLegs, b.legs),
    wagered: round2(b.wagered),
    returned: round2(b.returned),
    netProfit: round2(b.returned - b.wagered),
  });

  const markets: MarketStat[] = [...marketMap.values()]
    .filter((m) => m.legs > 0)
    .map((m) => ({
      stat: m.stat,
      label: m.label,
      sport: m.sport,
      legs: m.legs,
      hits: m.hits,
      losses: m.losses,
      pushes: m.pushes,
      hitRate: rate(m.hits, m.legs),
      overLegs: m.overLegs,
      overHits: m.overHits,
      underLegs: m.underLegs,
      underHits: m.underHits,
      avgMargin: m.marginCount > 0 ? round1(m.marginSum / m.marginCount) : null,
      avgMissBy: m.missCount > 0 ? round1(m.missSum / m.missCount) : null,
      nearMisses: m.nearMisses,
      numericLosses: m.numericLosses,
    }))
    .sort((a, b) => b.legs - a.legs || (b.hitRate ?? 0) - (a.hitRate ?? 0));

  const timeline: TimelinePoint[] = [];
  let runningProfit = 0;
  let runningLegs = 0;
  let runningHits = 0;
  for (const [date, d] of [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    runningProfit += d.profit;
    runningLegs += d.legs;
    runningHits += d.hitLegs;
    timeline.push({
      date,
      slips: d.slips,
      won: d.won,
      lost: d.lost,
      legs: d.legs,
      hitLegs: d.hitLegs,
      dayProfit: round2(d.profit),
      cumProfit: round2(runningProfit),
      cumHitRate: rate(runningHits, runningLegs),
    });
  }

  const tdStacks: TdStackStrategyReport[] = [...stackMap.values()].map((s) => ({
    key: s.key,
    label: s.label,
    slips: s.slips,
    won: s.won,
    lost: s.lost,
    nearMissSlips: s.nearMissSlips,
    legs: s.legs,
    hitLegs: s.hitLegs,
    legHitRate: rate(s.hitLegs, s.legs),
    playerSelectionMisses: s.playerSelectionMisses,
    gameEnvironmentMisses: s.gameEnvironmentMisses,
    byPosition: [...s.byPosition.entries()]
      .map(([position, v]) => ({ position, hits: v.hits, losses: v.losses, hitRate: rate(v.hits, v.hits + v.losses) }))
      .sort((a, b) => b.hits + b.losses - (a.hits + a.losses)),
    recent: s.recent,
  }));

  const players: PlayerEdge[] = [...playerMap.values()]
    .filter((p) => p.legs >= 2)
    .map((p) => ({
      athleteId: p.athleteId,
      name: p.name,
      team: p.team,
      sport: p.sport,
      headshot: headshotUrl(p.athleteId, p.sport),
      espnUrl: playerUrl(p.athleteId, p.sport),
      legs: p.legs,
      hits: p.hits,
      losses: p.losses,
      hitRate: Math.round((p.hits / p.legs) * 1000) / 1000,
      topMarkets: [...p.markets.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([label]) => label),
    }));

  const mvps = players
    .filter((p) => p.hitRate >= 0.5 && p.hits >= 2)
    .sort((a, b) => b.hitRate - a.hitRate || b.hits - a.hits || a.name.localeCompare(b.name))
    .slice(0, 10);

  const traps = players
    .filter((p) => p.hitRate < 0.5 && p.losses >= 2)
    .sort((a, b) => a.hitRate - b.hitRate || b.losses - a.losses || a.name.localeCompare(b.name))
    .slice(0, 10);

  const netProfit = round2(returned - wagered);

  return {
    sport,
    includeMocks,
    overview: {
      totalSlips: parlays.length,
      settledSlips,
      openSlips,
      wonSlips,
      lostSlips,
      pushSlips,
      slipWinRate: rate(wonSlips, wonSlips + lostSlips),
      settledLegs,
      hitLegs,
      lostLegs,
      legHitRate: rate(hitLegs, settledLegs),
      overLegs,
      overHits,
      underLegs,
      underHits,
      wagered: round2(wagered),
      returned: round2(returned),
      netProfit,
      roi: wagered > 0 ? Math.round((netProfit / wagered) * 1000) / 1000 : null,
    },
    markets,
    bySize: SIZE_ORDER.map((k) => sizes.get(k)).filter((b): b is MutableBucket => Boolean(b)).map(finalizeBucket),
    byBuilder: BUILDER_ORDER.map((k) => builders.get(k)).filter((b): b is MutableBucket => Boolean(b)).map(finalizeBucket),
    realVsMock: { real: finalizeBucket(realBucket), mock: finalizeBucket(mockBucket) },
    oneLegKillers: {
      oneLegAwaySlips,
      lostMultiLegSlips,
      byMarket: [...killerMarkets.values()].sort((a, b) => b.count - a.count).slice(0, 6),
      byPlayer: [...killerPlayers.values()].sort((a, b) => b.count - a.count).slice(0, 6),
    },
    marginSummary: {
      nearMisses: totalNearMisses,
      numericLosses: totalNumericLosses,
      nearMissRate: rate(totalNearMisses, totalNumericLosses),
    },
    timeline,
    tdStacks,
    mvps,
    traps,
    recentWins,
    fetchedAt: new Date().toISOString(),
  };
}
