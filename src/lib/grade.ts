export type GameState = "pre" | "in" | "post";
export type Direction = "over" | "under";
/** "void" is a leg the book voided; it never comes from the box score, only from the user. */
export type LegStatus = "pending" | "live" | "hit" | "lost" | "push" | "void";
export type ParlayStatus = "pending" | "live" | "won" | "lost" | "push";

export function gradeLeg(input: {
  direction: Direction;
  line: number;
  value: number;
  state: GameState;
  monotonic: boolean;
}): LegStatus {
  const { direction, line, value, state, monotonic } = input;
  if (state === "pre") return "pending";

  if (state === "post") {
    if (value === line) return "push";
    return value > line === (direction === "over") ? "hit" : "lost";
  }

  // Mid-game, only a stat that can't decrease can settle a leg early.
  if (monotonic && value > line) return direction === "over" ? "hit" : "lost";
  return "live";
}

/** An each-quarter leg needs all four quarters, so one missed quarter loses it straight away. */
export function gradeQuarters(quarters: LegStatus[]): LegStatus {
  if (quarters.includes("lost")) return "lost";
  if (quarters.every((s) => s === "push")) return "push";
  if (quarters.every((s) => s === "hit" || s === "push")) return "hit";
  if (quarters.every((s) => s === "pending")) return "pending";
  return "live";
}

/** Voided legs drop out, as books settle them; a slip with every leg voided is a push. */
export function gradeParlay(statuses: LegStatus[]): ParlayStatus {
  if (statuses.length === 0) return "pending";
  const legs = statuses.filter((s) => s !== "void");
  if (legs.length === 0) return "push";
  if (legs.includes("lost")) return "lost";
  if (legs.every((s) => s === "push")) return "push";
  if (legs.every((s) => s === "hit" || s === "push")) return "won";
  if (legs.every((s) => s === "pending")) return "pending";
  return "live";
}
