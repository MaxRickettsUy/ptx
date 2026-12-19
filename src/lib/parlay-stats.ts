import { listParlays, modelOf, type LegRow, type ParlayRow } from "./db";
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
  return "Other";
}

function sizeBucket(legCount: number): string {
  if (legCount <= 2) return "1–2 legs";
  if (legCount === 3) return "3 legs";
  if (legCount === 4) return "4 legs";
  return "5+ legs";
}

const SIZE_ORDER = ["1–2 legs", "3 legs", "4 legs", "5+ legs"];
const BUILDER_ORDER = ["You", "Co-built", "Claude", "ChatGPT", "Other"];

/** Personal betting performance computed directly from settled parlays and legs in Supabase. */
export async function getMyParlaysReport(options: { sport?: SportFilter; includeMocks?: boolean } = {}): Promise<MyParlaysReport> {
  const sport: SportFilter = options.sport ?? "all";
  const includeMocks = options.includeMocks ?? false;
  const all = await listParlays();

  const parlays = all.filter((p) => {
    if (!includeMocks && p.is_mock) return false;
    if (sport === "all") return true;
    return p.legs.some((l) => l.sport === sport);
  });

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
  const marketMap = new Map<string, MarketStat>();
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

    for (const bucket of [getBucket(sizes, sizeBucket(activeLegs.length)), getBucket(builders, builderLabel(parlay))]) {
      bucket.slips += 1;
      if (outcome === "won") bucket.won += 1;
      if (outcome === "lost") bucket.lost += 1;
      bucket.legs += decidedLegs.length;
      bucket.hitLegs += slipHits;
      bucket.wagered += wager;
      bucket.returned += ret;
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

  const markets = [...marketMap.values()]
    .filter((m) => m.legs > 0)
    .map((m) => ({ ...m, hitRate: rate(m.hits, m.legs) }))
    .sort((a, b) => b.legs - a.legs || (b.hitRate ?? 0) - (a.hitRate ?? 0));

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
    mvps,
    traps,
    recentWins,
    fetchedAt: new Date().toISOString(),
  };
}
