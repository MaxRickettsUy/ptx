import { listParlays } from "./db";
import { STATS, isStatKey, type Sport } from "./stats";

export type GameExposureLeg = {
  legId: string;
  parlayId: string;
  parlayName: string;
  isMock: boolean;
  lockedIn: boolean;
  athleteId: string;
  playerName: string;
  team: string | null;
  stat: string;
  statLabel: string;
  direction: "over" | "under";
  line: number;
  result: "hit" | "lost" | "push" | null;
  finalValue: number | null;
};

export type GameExposure = {
  totalLegs: number;
  realLegs: number;
  hits: number;
  losses: number;
  pending: number;
  parlayCount: number;
  legs: GameExposureLeg[];
};

/**
 * Summarizes the user's non-voided parlay legs for a set of games, keyed by event id.
 * Gives the Scores page instant "My action" badges and leg details inside each game's drawer.
 */
export async function getGameExposure(eventIds: string[], sport: Sport): Promise<Record<string, GameExposure>> {
  if (eventIds.length === 0) return {};
  const wanted = new Set(eventIds);
  const parlays = await listParlays().catch(() => []);
  const byEvent = new Map<string, { legs: GameExposureLeg[]; parlayIds: Set<string> }>();

  for (const parlay of parlays) {
    for (const leg of parlay.legs) {
      if (leg.voided_at !== null || leg.sport !== sport || !wanted.has(leg.event_id)) continue;
      let entry = byEvent.get(leg.event_id);
      if (!entry) {
        entry = { legs: [], parlayIds: new Set() };
        byEvent.set(leg.event_id, entry);
      }
      entry.parlayIds.add(parlay.id);
      entry.legs.push({
        legId: leg.id,
        parlayId: parlay.id,
        parlayName: parlay.name,
        isMock: parlay.is_mock,
        lockedIn: parlay.locked_at !== null,
        athleteId: leg.athlete_id,
        playerName: leg.player_name,
        team: leg.team_abbr,
        stat: leg.stat,
        statLabel: isStatKey(leg.stat) ? STATS[leg.stat].label : leg.stat,
        direction: leg.direction,
        line: Number(leg.line),
        result: leg.result,
        finalValue: leg.final_value === null ? null : Number(leg.final_value),
      });
    }
  }

  const out: Record<string, GameExposure> = {};
  for (const [eventId, { legs, parlayIds }] of byEvent) {
    const realLegs = legs.filter((l) => !l.isMock).length;
    const hits = legs.filter((l) => l.result === "hit").length;
    const losses = legs.filter((l) => l.result === "lost").length;
    const pending = legs.filter((l) => l.result === null).length;
    out[eventId] = {
      totalLegs: legs.length,
      realLegs,
      hits,
      losses,
      pending,
      parlayCount: parlayIds.size,
      legs,
    };
  }
  return out;
}
