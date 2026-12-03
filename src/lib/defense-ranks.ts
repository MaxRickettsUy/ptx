// The pure half of the defense-vs-position report: positions, the report's shape and how each
// position is ranked. Kept apart from defense.ts, which reads the database, so the Stats page's
// client component can use it.

export type DefensePosition = "QB" | "RB" | "WR" | "TE";

export const DEFENSE_POSITIONS: readonly DefensePosition[] = ["QB", "RB", "WR", "TE"];

export function isDefensePosition(value: string): value is DefensePosition {
  return (DEFENSE_POSITIONS as readonly string[]).includes(value);
}

/** What a defense gave up to one position, per game. */
export type Allowed = {
  passYds: number;
  passTd: number;
  ints: number;
  rushYds: number;
  rushTd: number;
  targets: number;
  receptions: number;
  recYds: number;
  recTd: number;
};

export type AllowedSplit = {
  games: number;
  perGame: Allowed;
  /** Among all 32 defenses by the position's main yardage (below), 1 being the most given up: the softest matchup. */
  rank: number;
};

export type DefenseVsPosition = {
  abbr: string;
  name: string;
  positions: Record<DefensePosition, { season: AllowedSplit; last4: AllowedSplit }>;
};

export type DefenseReport = {
  throughWeek: number;
  games: number;
  defenses: DefenseVsPosition[];
  problems: string[];
};

/**
 * The yardage each position is ranked by: passing yards for quarterbacks, rushing plus receiving
 * for backs, receiving for wide receivers and tight ends.
 */
export const RANKED_BY: Record<DefensePosition, { label: string; value: (a: Allowed) => number }> = {
  QB: { label: "Passing yards", value: (a) => a.passYds },
  RB: { label: "Rush + rec yards", value: (a) => a.rushYds + a.recYds },
  WR: { label: "Receiving yards", value: (a) => a.recYds },
  TE: { label: "Receiving yards", value: (a) => a.recYds },
};
