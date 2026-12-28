import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "./database.types";
import type { Direction } from "./grade";
import type { DefensePosition } from "./defense-ranks";
import { isModel, type SlipLabels } from "./labels";
import type { Sport } from "./stats";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.local and fill it in.`);
  return value;
}

let client: ReturnType<typeof createClient<Database>> | undefined;

// The secret key bypasses RLS, so this module is for the Next.js server and the MCP server only.
// Never import it into a client component.
function db() {
  client ??= createClient<Database>(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export type LegRow = {
  id: string;
  parlay_id: string;
  position_in_parlay: number;
  sport: Sport;
  athlete_id: string;
  player_name: string;
  team_abbr: string | null;
  player_position: string | null;
  event_id: string;
  game_label: string;
  game_date: string;
  stat: string;
  direction: Direction;
  line: number;
  period: string;
  final_value: number | null;
  /** What an each-quarter leg finished with in each of the four quarters. */
  quarter_values: number[] | null;
  result: "hit" | "lost" | "push" | null;
  /** When the book voided the leg; null while it counts. */
  voided_at: string | null;
};

export type ParlayRow = {
  id: string;
  name: string;
  notes: string | null;
  result: "won" | "lost" | "push" | null;
  settled_at: string | null;
  marked_lost_at: string | null;
  locked_at: string | null;
  wager: number | null;
  odds: number | null;
  multiplier: number | null;
  payout: number | null;
  by_human: boolean;
  model: string | null;
  is_mock: boolean;
  created_at: string;
  legs: LegRow[];
};

export type NewLeg = Omit<LegRow, "id" | "parlay_id" | "position_in_parlay" | "final_value" | "quarter_values" | "result" | "voided_at">;

// PostgREST caps each response (1000 rows by default), so every slip is read a page at a time.
const PARLAY_PAGE = 500;

/** Every saved slip, newest first, with its legs in order. */
export async function listParlays(): Promise<ParlayRow[]> {
  const rows: ParlayRow[] = [];
  for (let from = 0; ; from += PARLAY_PAGE) {
    const { data, error } = await db()
      .from("parlays")
      .select("*, legs(*)")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .order("position_in_parlay", { referencedTable: "legs", ascending: true })
      .range(from, from + PARLAY_PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as ParlayRow[]));
    if (!data || data.length < PARLAY_PAGE) return rows;
  }
}

export type Stake = { wager: number | null; odds: number | null; multiplier: number | null; payout: number | null };

const labelColumns = (labels: SlipLabels) => ({ by_human: labels.human, model: labels.model, is_mock: labels.mock });

/** The stored model name, or null for one the app no longer knows. */
export const modelOf = (row: ParlayRow) => (isModel(row.model) ? row.model : null);

export async function createParlay(input: {
  name: string;
  notes: string | null;
  legs: NewLeg[];
  stake?: Stake;
  labels?: SlipLabels;
  lockedIn?: boolean;
}): Promise<string> {
  const locked = Boolean(input.lockedIn);
  const labels = input.labels ? labelColumns({ ...input.labels, mock: locked ? false : input.labels.mock }) : undefined;
  const { data, error } = await db()
    .from("parlays")
    .insert({
      name: input.name,
      notes: input.notes,
      ...input.stake,
      ...labels,
      ...(locked && { locked_at: new Date().toISOString() }),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const parlayId = data.id;

  const { error: legsError } = await db()
    .from("legs")
    .insert(input.legs.map((leg, i) => ({ ...leg, parlay_id: parlayId, position_in_parlay: i })));
  if (legsError) {
    await db().from("parlays").delete().eq("id", parlayId);
    throw new Error(legsError.message);
  }
  return parlayId;
}

export type LegWithSlip = LegRow & { parlay_name: string };

const legWithSlip = ({ parlays, ...leg }: LegRow & { parlays: { name: string } | null }): LegWithSlip => ({
  ...leg,
  parlay_name: parlays?.name ?? "",
});

/** One leg by id, or a player's legs in one game across every slip, each with its slip's name. */
export async function findLegs(match: { id: string } | { athleteId: string; eventId: string }): Promise<LegWithSlip[]> {
  let query = db().from("legs").select("*, parlays(name)");
  query = "id" in match ? query.eq("id", match.id) : query.eq("athlete_id", match.athleteId).eq("event_id", match.eventId);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => legWithSlip(row as unknown as LegRow & { parlays: { name: string } | null }));
}

export type LegChanges = Partial<Pick<LegRow, "stat" | "direction" | "line" | "period">>;

/**
 * Changes what a saved leg bets on. Any result already stored for the leg and its slip is cleared,
 * since the board treats a stored result as final; it grades both again on its next read.
 */
export async function updateLeg(leg: LegRow, changes: LegChanges): Promise<void> {
  const { error } = await db()
    .from("legs")
    .update({ ...changes, result: null, final_value: null, quarter_values: null })
    .eq("id", leg.id);
  if (error) throw new Error(error.message);
  const { error: parlayError } = await db().from("parlays").update({ result: null, settled_at: null }).eq("id", leg.parlay_id);
  if (parlayError) throw new Error(parlayError.message);
}

/**
 * Voids a leg, as the book does when a player doesn't play, or restores it. The leg keeps its own
 * stored result; its slip's is cleared so the board grades the slip again without it. Returns
 * false when there's no such leg.
 */
export async function setLegVoided(id: string, voided: boolean): Promise<boolean> {
  const { data, error } = await db()
    .from("legs")
    .update({ voided_at: voided ? new Date().toISOString() : null })
    .eq("id", id)
    .select("parlay_id");
  if (error) throw new Error(error.message);
  const parlayId = data?.[0]?.parlay_id;
  if (!parlayId) return false;
  const { error: parlayError } = await db().from("parlays").update({ result: null, settled_at: null }).eq("id", parlayId);
  if (parlayError) throw new Error(parlayError.message);
  return true;
}

export async function deleteParlay(id: string): Promise<void> {
  const { error } = await db().from("parlays").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Saves what the slip editor holds: the stake, and the labels when they are sent too. */
export async function setDetails(id: string, stake: Stake, labels?: SlipLabels): Promise<void> {
  const { error } = await db()
    .from("parlays")
    // A slip that turns out to be a mock wasn't really placed, so it can't stay locked in.
    .update({ ...stake, ...(labels && labelColumns(labels)), ...(labels?.mock && { locked_at: null }) })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Writes a slip off by hand, or clears that so it follows its legs again. */
export async function setMarkedLost(id: string, markedLost: boolean): Promise<void> {
  const { error } = await db()
    .from("parlays")
    .update({ marked_lost_at: markedLost ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Marks a slip as really placed with a book, or clears that. A locked-in slip is never a mock. */
export async function setLockedIn(id: string, lockedIn: boolean): Promise<void> {
  const { error } = await db()
    .from("parlays")
    .update(lockedIn ? { locked_at: new Date().toISOString(), is_mock: false } : { locked_at: null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function settleLeg(
  id: string,
  finalValue: number,
  result: "hit" | "lost" | "push",
  quarterValues: number[] | null = null,
): Promise<void> {
  const { error } = await db()
    .from("legs")
    .update({ final_value: finalValue, quarter_values: quarterValues, result })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function settleParlay(id: string, result: "won" | "lost" | "push"): Promise<void> {
  const { error } = await db()
    .from("parlays")
    .update({ result, settled_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export type LineupPlayerRow = {
  id: string;
  lineup_id: string;
  side: "mine" | "opponent";
  slot: string;
  position_in_lineup: number;
  /** Null for a team defense. */
  athlete_id: string | null;
  player_name: string;
  team_abbr: string;
  player_position: string | null;
  /** Null when the player's team is on bye. */
  event_id: string | null;
  game_label: string | null;
  game_date: string | null;
  final_points: number | null;
  final_stats: unknown;
};

export type LeagueRow = {
  id: string;
  name: string;
  team_name: string;
  scoring: string;
  created_at: string;
};

export type LineupRow = {
  id: string;
  league_id: string;
  season: number;
  week: number;
  opponent_name: string | null;
  notes: string | null;
  points: number | null;
  opponent_points: number | null;
  result: "won" | "lost" | "tie" | null;
  settled_at: string | null;
  created_at: string;
  lineup_players: LineupPlayerRow[];
};

export type NewLineupPlayer = Omit<LineupPlayerRow, "id" | "lineup_id" | "position_in_lineup">;

export async function listLineups(): Promise<LineupRow[]> {
  const { data, error } = await db()
    .from("lineups")
    .select("*, lineup_players(*)")
    .order("season", { ascending: false })
    .order("week", { ascending: false })
    .order("created_at", { ascending: false })
    .order("position_in_lineup", { referencedTable: "lineup_players", ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as LineupRow[];
}

export async function listLeagues(): Promise<LeagueRow[]> {
  const { data, error } = await db().from("leagues").select("*").order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** The league with this name, ignoring case, or null. */
export async function findLeague(name: string): Promise<LeagueRow | null> {
  const leagues = await listLeagues();
  return leagues.find((l) => l.name.toLowerCase() === name.trim().toLowerCase()) ?? null;
}

/** Creates a league, or updates the one with `id`: its name, team name and scoring. */
export async function saveLeague(input: { id?: string; name: string; teamName: string; scoring: string }): Promise<LeagueRow> {
  const fields = { name: input.name.trim(), team_name: input.teamName, scoring: input.scoring };
  const { data, error } = input.id
    ? await db().from("leagues").update(fields).eq("id", input.id).select("*").single()
    : await db().from("leagues").insert(fields).select("*").single();
  if (error) throw new Error(error.code === "23505" ? `There is already a league called "${fields.name}".` : error.message);
  return data;
}

/** Saves a league's lineup for a week, replacing any it already has for that week. */
export async function saveLineup(input: {
  leagueId: string;
  season: number;
  week: number;
  opponentName: string | null;
  notes: string | null;
  players: NewLineupPlayer[];
}): Promise<{ id: string; replaced: boolean }> {
  const { data: old, error: findError } = await db()
    .from("lineups")
    .select("id")
    .eq("league_id", input.leagueId)
    .eq("season", input.season)
    .eq("week", input.week)
    .maybeSingle();
  if (findError) throw new Error(findError.message);
  if (old) await deleteLineup(old.id);

  const { data, error } = await db()
    .from("lineups")
    .insert({
      league_id: input.leagueId,
      season: input.season,
      week: input.week,
      opponent_name: input.opponentName,
      notes: input.notes,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const lineupId = data.id;

  const { error: playersError } = await db()
    .from("lineup_players")
    .insert(input.players.map((player, i) => ({ ...player, final_stats: player.final_stats as Json, lineup_id: lineupId, position_in_lineup: i })));
  if (playersError) {
    await deleteLineup(lineupId);
    throw new Error(playersError.message);
  }
  return { id: lineupId, replaced: old !== null };
}

export async function deleteLineup(id: string): Promise<void> {
  const { error } = await db().from("lineups").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function settleLineupPlayer(id: string, points: number, stats: object): Promise<void> {
  const { error } = await db()
    .from("lineup_players")
    .update({ final_points: points, final_stats: stats as Json })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function settleLineup(
  id: string,
  totals: { points: number; opponentPoints: number | null; result: "won" | "lost" | "tie" | null },
): Promise<void> {
  const { error } = await db()
    .from("lineups")
    .update({ points: totals.points, opponent_points: totals.opponentPoints, result: totals.result, settled_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** The user's two player lists: who to build daily parlays from, and who never to propose. */
export type PlayerList = "watchlist" | "blacklist";

const OTHER_LIST: Record<PlayerList, PlayerList> = { watchlist: "blacklist", blacklist: "watchlist" };

/** A row of either list; both tables have the same columns. */
export type WatchlistRow = {
  id: string;
  sport: Sport;
  athlete_id: string;
  player_name: string;
  /** The team when the player was added. */
  team_abbr: string;
  player_position: string | null;
  notes: string | null;
  created_at: string;
};

export type NewWatchlistPlayer = Omit<WatchlistRow, "id" | "created_at">;

export type GameTotalRow = {
  event_id: string;
  sport: Sport;
  over_under: number;
  /** The home team's line, negative when it's favoured. */
  spread: number | null;
  provider: string | null;
  closed: boolean;
};

/** Stored over/unders for these games, by event id. */
export async function listGameTotals(eventIds: string[]): Promise<Map<string, GameTotalRow>> {
  if (eventIds.length === 0) return new Map();
  const { data, error } = await db().from("game_totals").select("event_id, sport, over_under, spread, provider, closed").in("event_id", eventIds);
  if (error) throw new Error(error.message);
  return new Map(
    (data as GameTotalRow[]).map((row) => [
      row.event_id,
      { ...row, over_under: Number(row.over_under), spread: row.spread === null ? null : Number(row.spread) },
    ]),
  );
}

export async function saveGameTotals(rows: GameTotalRow[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await db()
    .from("game_totals")
    .upsert(rows.map((row) => ({ ...row, updated_at: new Date().toISOString() })), { onConflict: "event_id" });
  if (error) throw new Error(error.message);
}

/** What one defense gave up to one position in one game. */
export type DefenseAllowedRow = {
  event_id: string;
  week: number;
  defense: string;
  offense: string;
  position: DefensePosition;
  pass_att: number;
  pass_cmp: number;
  pass_yds: number;
  pass_td: number;
  ints: number;
  rush_att: number;
  rush_yds: number;
  rush_td: number;
  targets: number;
  receptions: number;
  rec_yds: number;
  rec_td: number;
};

/** The stored rows for these games. A season runs past PostgREST's 1,000-row page, so this reads page by page. */
export async function listDefenseAllowed(eventIds: string[]): Promise<DefenseAllowedRow[]> {
  if (eventIds.length === 0) return [];
  const PAGE = 1000;
  const rows: DefenseAllowedRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db()
      .from("defense_allowed")
      .select(
        "event_id, week, defense, offense, position, pass_att, pass_cmp, pass_yds, pass_td, ints, rush_att, rush_yds, rush_td, targets, receptions, rec_yds, rec_td",
      )
      .in("event_id", eventIds)
      .order("event_id")
      .order("defense")
      .order("position")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as DefenseAllowedRow[]));
    if (!data || data.length < PAGE) return rows;
  }
}

export async function saveDefenseAllowed(rows: DefenseAllowedRow[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await db().from("defense_allowed").upsert(rows, { onConflict: "event_id,defense,position" });
  if (error) throw new Error(error.message);
}

/** A page a pick's evidence came from, shown on the back of its card. */
export type PickSource = { title: string; url: string };

// sources is free-form jsonb, so only well-formed http(s) links make it out.
function readSources(value: unknown): PickSource[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (s): s is PickSource =>
      typeof s?.title === "string" && typeof s?.url === "string" && /^https?:\/\//i.test(s.url),
  );
}

export type PredictionRow = {
  id: string;
  sport: Sport;
  market: string;
  event_id: string;
  athlete_id: string;
  player_name: string;
  team_abbr: string;
  probability: number;
  note: string | null;
  sources: PickSource[];
  model: string;
};

/** Predictions for these games, most likely first. */
export async function listPredictions(eventIds: string[]): Promise<PredictionRow[]> {
  if (eventIds.length === 0) return [];
  const { data, error } = await db()
    .from("predictions")
    .select("id, sport, market, event_id, athlete_id, player_name, team_abbr, probability, note, sources, model")
    .in("event_id", eventIds)
    .order("probability", { ascending: false });
  if (error) throw new Error(error.message);
  return data.map((row) => ({
    ...row,
    sport: row.sport as Sport,
    probability: Number(row.probability),
    sources: readSources(row.sources),
  }));
}

export type TotalPredictionRow = {
  id: string;
  event_id: string;
  pick: Direction;
  line: number;
  probability: number;
  note: string | null;
  sources: PickSource[];
  model: string;
};

/** Over/under picks for these games. */
export async function listTotalPredictions(eventIds: string[]): Promise<TotalPredictionRow[]> {
  if (eventIds.length === 0) return [];
  const { data, error } = await db()
    .from("total_predictions")
    .select("id, event_id, pick, line, probability, note, sources, model")
    .in("event_id", eventIds);
  if (error) throw new Error(error.message);
  return data.map((row) => ({
    ...row,
    pick: row.pick as Direction,
    line: Number(row.line),
    probability: Number(row.probability),
    sources: readSources(row.sources),
  }));
}

export type NewPrediction = Omit<PredictionRow, "id">;

/** Saves player picks; a pick on the same player in the same game and market replaces the old one. */
export async function savePredictions(rows: NewPrediction[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await db().from("predictions").upsert(rows, { onConflict: "market,event_id,athlete_id" });
  if (error) throw new Error(error.message);
}

/** Deletes a model's picks in one market for these games, returning how many went. */
export async function deletePredictions(market: string, model: string, eventIds: string[]): Promise<number> {
  if (eventIds.length === 0) return 0;
  const { data, error } = await db()
    .from("predictions")
    .delete()
    .eq("market", market)
    .eq("model", model)
    .in("event_id", eventIds)
    .select("id");
  if (error) throw new Error(error.message);
  return data.length;
}

export type NewTotalPrediction = Omit<TotalPredictionRow, "id"> & { sport: Sport };

/** Saves over/under picks; a model's new pick on a game replaces its old one. */
export async function saveTotalPredictions(rows: NewTotalPrediction[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await db().from("total_predictions").upsert(rows, { onConflict: "event_id,model" });
  if (error) throw new Error(error.message);
}

/** One of the user's player lists, one sport or all, oldest first. */
export async function listPlayers(list: PlayerList, sport?: Sport): Promise<WatchlistRow[]> {
  let query = db().from(list).select("*").order("created_at", { ascending: true });
  if (sport) query = query.eq("sport", sport);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as WatchlistRow[];
}

/**
 * Adds players to a list, or refreshes the team, position and notes of ones already on it. A player
 * is never on both lists, so each one added is taken off the other.
 */
export async function addToList(list: PlayerList, players: NewWatchlistPlayer[]): Promise<void> {
  if (players.length === 0) return;
  for (const sport of new Set(players.map((p) => p.sport))) {
    await removeFromList(OTHER_LIST[list], sport, players.filter((p) => p.sport === sport).map((p) => p.athlete_id));
  }
  const { error } = await db().from(list).upsert(players, { onConflict: "sport,athlete_id" });
  if (error) throw new Error(error.message);
}

export async function removeFromList(list: PlayerList, sport: Sport, athleteIds: string[]): Promise<void> {
  if (athleteIds.length === 0) return;
  const { error } = await db().from(list).delete().eq("sport", sport).in("athlete_id", athleteIds);
  if (error) throw new Error(error.message);
}

/** Whether the user wants a player back next draft or wants to avoid him. */
export type DraftVerdict = "redraft" | "avoid";

/** The user's verdict on drafting one player in fantasy for one season. */
export type DraftVerdictRow = {
  id: string;
  season: number;
  verdict: DraftVerdict;
  /** ESPN's id, or dst-<team> for a team defense. */
  athlete_id: string;
  player_name: string;
  /** The team when the player was added. */
  team_abbr: string;
  player_position: string | null;
  /** The user isn't sure yet. */
  maybe: boolean;
  notes: string | null;
  created_at: string;
};

export type NewDraftVerdict = Omit<DraftVerdictRow, "id" | "created_at">;

/** Players to redraft or avoid, one season or all, sure ones first and then by name. */
export async function listDraftVerdicts(season?: number): Promise<DraftVerdictRow[]> {
  let query = db().from("draft_verdicts").select("*").order("maybe", { ascending: true }).order("player_name", { ascending: true });
  if (season) query = query.eq("season", season);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as DraftVerdictRow[];
}

/** Saves verdicts. A player has one a season, so this replaces any earlier one: redraft and avoid never overlap. */
export async function saveDraftVerdicts(verdicts: NewDraftVerdict[]): Promise<void> {
  if (verdicts.length === 0) return;
  const { error } = await db().from("draft_verdicts").upsert(verdicts, { onConflict: "season,athlete_id" });
  if (error) throw new Error(error.message);
}

export async function removeDraftVerdicts(season: number, athleteIds: string[]): Promise<void> {
  if (athleteIds.length === 0) return;
  const { error } = await db().from("draft_verdicts").delete().eq("season", season).in("athlete_id", athleteIds);
  if (error) throw new Error(error.message);
}

/** One pick of the team the user drafted in a league. */
export type DraftPickRow = {
  id: string;
  league_id: string;
  season: number;
  round: number;
  /** The pick within the round. */
  pick: number;
  /** Null for a team defense. */
  athlete_id: string | null;
  player_name: string;
  team_abbr: string;
  player_position: string;
  created_at: string;
};

export type NewDraftPick = Omit<DraftPickRow, "id" | "league_id" | "season" | "created_at">;

/** Every drafted team's picks, newest season first and then in draft order. */
export async function listDraftPicks(): Promise<DraftPickRow[]> {
  const { data, error } = await db()
    .from("draft_picks")
    .select("*")
    .order("season", { ascending: false })
    .order("round", { ascending: true })
    .order("pick", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Saves the whole team drafted in a league for a season; picks saved before and not in it are dropped. */
export async function saveDraftedTeam(leagueId: string, season: number, picks: NewDraftPick[]): Promise<void> {
  const { data, error } = await db()
    .from("draft_picks")
    .upsert(picks.map((p) => ({ ...p, league_id: leagueId, season })), { onConflict: "league_id,season,round,pick" })
    .select("id");
  if (error) throw new Error(error.message);
  const { error: staleError } = await db()
    .from("draft_picks")
    .delete()
    .eq("league_id", leagueId)
    .eq("season", season)
    .not("id", "in", `(${data.map((row) => row.id).join(",")})`);
  if (staleError) throw new Error(staleError.message);
}

export type NflGameFactRow = {
  event_id: string;
  season: number;
  week: number;
  home_abbr: string;
  away_abbr: string;
  first_td_team: string | null;
  first_td_athlete_id: string | null;
  first_td_player_name: string | null;
  first_td_position: string | null;
};

export type NflPlayerGameRow = {
  event_id: string;
  week: number;
  athlete_id: string;
  player_name: string;
  team_abbr: string;
  opponent_abbr: string;
  position: DefensePosition;
  pass_yds: number;
  pass_td: number;
  rush_att: number;
  rush_yds: number;
  rush_td: number;
  targets: number;
  receptions: number;
  rec_yds: number;
  rec_td: number;
};

export type NbaGameRow = {
  event_id: string;
  game_date: string;
  home_abbr: string;
  away_abbr: string;
  home_score: number;
  away_score: number;
};

export type NbaPlayerGameRow = {
  event_id: string;
  game_date: string;
  athlete_id: string;
  player_name: string;
  team_abbr: string;
  opponent_abbr: string;
  minutes: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  stl: number;
  blk: number;
  tov: number;
};

const STATS_PAGE = 1000;

export async function listNflGameFacts(): Promise<NflGameFactRow[]> {
  const { data, error } = await db()
    .from("nfl_game_facts")
    .select("event_id, season, week, home_abbr, away_abbr, first_td_team, first_td_athlete_id, first_td_player_name, first_td_position")
    .order("week", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listNflPlayerGames(): Promise<NflPlayerGameRow[]> {
  const rows: NflPlayerGameRow[] = [];
  for (let from = 0; ; from += STATS_PAGE) {
    const { data, error } = await db()
      .from("nfl_player_games")
      .select("event_id, week, athlete_id, player_name, team_abbr, opponent_abbr, position, pass_yds, pass_td, rush_att, rush_yds, rush_td, targets, receptions, rec_yds, rec_td")
      .order("week", { ascending: true })
      .order("event_id", { ascending: true })
      .order("athlete_id", { ascending: true })
      .range(from, from + STATS_PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as NflPlayerGameRow[]));
    if (!data || data.length < STATS_PAGE) return rows;
  }
}

export async function saveNflGameCache(facts: NflGameFactRow[], players: NflPlayerGameRow[]): Promise<void> {
  if (facts.length === 0) return;
  const { error } = await db().from("nfl_game_facts").upsert(facts, { onConflict: "event_id" });
  if (error) throw new Error(error.message);
  for (let i = 0; i < players.length; i += 500) {
    const { error: pErr } = await db()
      .from("nfl_player_games")
      .upsert(players.slice(i, i + 500), { onConflict: "event_id,athlete_id" });
    if (pErr) throw new Error(pErr.message);
  }
}

export async function listNbaGames(sinceDate: string): Promise<NbaGameRow[]> {
  const rows: NbaGameRow[] = [];
  for (let from = 0; ; from += STATS_PAGE) {
    const { data, error } = await db()
      .from("nba_games")
      .select("event_id, game_date, home_abbr, away_abbr, home_score, away_score")
      .gte("game_date", sinceDate)
      .order("game_date", { ascending: true })
      .order("event_id", { ascending: true })
      .range(from, from + STATS_PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < STATS_PAGE) return rows;
  }
}

export async function listNbaPlayerGames(sinceDate: string): Promise<NbaPlayerGameRow[]> {
  const rows: NbaPlayerGameRow[] = [];
  for (let from = 0; ; from += STATS_PAGE) {
    const { data, error } = await db()
      .from("nba_player_games")
      .select("event_id, game_date, athlete_id, player_name, team_abbr, opponent_abbr, minutes, pts, reb, ast, threes, stl, blk, tov")
      .gte("game_date", sinceDate)
      .order("game_date", { ascending: true })
      .order("event_id", { ascending: true })
      .order("athlete_id", { ascending: true })
      .range(from, from + STATS_PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < STATS_PAGE) return rows;
  }
}

export async function saveNbaGameCache(games: NbaGameRow[], players: NbaPlayerGameRow[]): Promise<void> {
  if (games.length === 0) return;
  const { error } = await db().from("nba_games").upsert(games, { onConflict: "event_id" });
  if (error) throw new Error(error.message);
  for (let i = 0; i < players.length; i += 500) {
    const { error: pErr } = await db()
      .from("nba_player_games")
      .upsert(players.slice(i, i + 500), { onConflict: "event_id,athlete_id" });
    if (pErr) throw new Error(pErr.message);
  }
}

/** A mid-week or game-day betting target pinned from the UI or MCP (a player, team stack, or shootout game). */
export type TargetKind = "player" | "team" | "game";

export type TargetRow = {
  id: string;
  sport: Sport;
  kind: TargetKind;
  strategy: string | null;
  athlete_id: string | null;
  player_name: string | null;
  team_abbr: string | null;
  opponent_abbr: string | null;
  event_id: string | null;
  game_label: string | null;
  market: string | null;
  direction: Direction | null;
  note: string | null;
  archived_at: string | null;
  created_at: string;
};

export type NewTarget = Omit<TargetRow, "id" | "archived_at" | "created_at">;

/** Active (unarchived) targets, newest first. */
export async function listTargets(sport?: Sport): Promise<TargetRow[]> {
  let query = db().from("targets").select("*").is("archived_at", null).order("created_at", { ascending: false });
  if (sport) query = query.eq("sport", sport);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as TargetRow[];
}

/** Adds a target, deduplicating an identical active target (same sport, kind, strategy, athlete/team/event). */
export async function addTarget(input: NewTarget): Promise<TargetRow> {
  const existing = await listTargets(input.sport);
  const dup = existing.find(
    (t) =>
      t.kind === input.kind &&
      (t.strategy ?? null) === (input.strategy ?? null) &&
      (t.athlete_id ?? null) === (input.athlete_id ?? null) &&
      (t.team_abbr ?? null) === (input.team_abbr ?? null) &&
      (t.event_id ?? null) === (input.event_id ?? null) &&
      (t.market ?? null) === (input.market ?? null),
  );
  if (dup) {
    const { data, error } = await db()
      .from("targets")
      .update({
        note: input.note ?? dup.note,
        game_label: input.game_label ?? dup.game_label,
        opponent_abbr: input.opponent_abbr ?? dup.opponent_abbr,
      })
      .eq("id", dup.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as TargetRow;
  }
  const { data, error } = await db().from("targets").insert(input).select("*").single();
  if (error) throw new Error(error.message);
  return data as TargetRow;
}

export async function archiveTargets(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const { data, error } = await db()
    .from("targets")
    .update({ archived_at: new Date().toISOString() })
    .in("id", ids)
    .select("id");
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

/** Archives any active target matching the same identity key `addTarget` deduplicates on. */
export async function archiveMatchingTargets(input: {
  sport: Sport;
  kind: TargetKind;
  strategy?: string | null;
  athlete_id?: string | null;
  team_abbr?: string | null;
  event_id?: string | null;
  market?: string | null;
}): Promise<number> {
  const existing = await listTargets(input.sport);
  const ids = existing
    .filter(
      (t) =>
        t.kind === input.kind &&
        (t.strategy ?? null) === (input.strategy ?? null) &&
        (t.athlete_id ?? null) === (input.athlete_id ?? null) &&
        (t.team_abbr ?? null) === (input.team_abbr ?? null) &&
        (t.event_id ?? null) === (input.event_id ?? null) &&
        (t.market ?? null) === (input.market ?? null),
    )
    .map((t) => t.id);
  return archiveTargets(ids);
}

export type ResearchMetric = {
  label: string;
  value: string;
  tone?: "hit" | "miss" | "neutral";
};

export type ResearchColumn = {
  key: string;
  label: string;
  align?: "left" | "right";
};

export type ResearchCandidate = {
  sport: Sport;
  kind: TargetKind;
  label: string;
  sub?: string;
  strategy?: string;
  athleteId?: string;
  playerName?: string;
  team?: string;
  opponent?: string;
  eventId?: string;
  gameLabel?: string;
  market?: string;
  direction?: Direction;
  note?: string;
};

export type ResearchCardRow = {
  id: string;
  sport: Sport | "all";
  title: string;
  thesis: string;
  strategy: string | null;
  metrics: ResearchMetric[];
  columns: ResearchColumn[];
  rows: Record<string, string | number | null>[];
  candidates: ResearchCandidate[];
  sources: PickSource[];
  model: string | null;
  pinned: boolean;
  archived_at: string | null;
  created_at: string;
};

export type NewResearchCard = Omit<ResearchCardRow, "id" | "archived_at" | "created_at">;

function readArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/** Active research cards for the Stats Lab tab, pinned first then newest first. */
export async function listResearchCards(sport?: Sport | "all"): Promise<ResearchCardRow[]> {
  let query = db()
    .from("research_cards")
    .select("*")
    .is("archived_at", null)
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (sport && sport !== "all") query = query.in("sport", [sport, "all"]);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    ...row,
    sport: row.sport as Sport | "all",
    metrics: readArray<ResearchMetric>(row.metrics),
    columns: readArray<ResearchColumn>(row.columns),
    rows: readArray<Record<string, string | number | null>>(row.rows),
    candidates: readArray<ResearchCandidate>(row.candidates),
    sources: readSources(row.sources),
  }));
}

export async function saveResearchCard(input: NewResearchCard): Promise<ResearchCardRow> {
  const { data, error } = await db()
    .from("research_cards")
    .insert({
      sport: input.sport,
      title: input.title,
      thesis: input.thesis,
      strategy: input.strategy,
      metrics: input.metrics as unknown as Json,
      columns: input.columns as unknown as Json,
      rows: input.rows as unknown as Json,
      candidates: input.candidates as unknown as Json,
      sources: input.sources as unknown as Json,
      model: input.model,
      pinned: input.pinned,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return {
    ...data,
    sport: data.sport as Sport | "all",
    metrics: readArray<ResearchMetric>(data.metrics),
    columns: readArray<ResearchColumn>(data.columns),
    rows: readArray<Record<string, string | number | null>>(data.rows),
    candidates: readArray<ResearchCandidate>(data.candidates),
    sources: readSources(data.sources),
  };
}

export async function setResearchCardPinned(id: string, pinned: boolean): Promise<void> {
  const { error } = await db().from("research_cards").update({ pinned }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function archiveResearchCard(id: string): Promise<void> {
  const { error } = await db()
    .from("research_cards")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}
