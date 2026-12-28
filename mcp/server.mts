// MCP server that lets Claude Code research NFL and NBA props and save parlays to the tracker,
// save season-long fantasy lineups, keep the user's player watchlist and blacklist, and save the
// model's own picks shown on the Scores page.
// Registered in .mcp.json; it talks over stdio, so nothing here may write to stdout.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  addTarget,
  addToList,
  archiveResearchCard,
  archiveTargets,
  createParlay,
  deletePredictions,
  findLeague,
  findLegs,
  listDraftPicks,
  listDraftVerdicts,
  listGameTotals,
  listLeagues,
  listParlays,
  listPlayers,
  listResearchCards,
  listTargets,
  removeDraftVerdicts,
  removeFromList,
  saveDraftedTeam,
  saveDraftVerdicts,
  saveLeague,
  saveLineup,
  savePredictions,
  saveResearchCard,
  saveTotalPredictions,
  setLegVoided,
  updateLeg,
  type LegChanges,
  type LegWithSlip,
  type NewDraftPick,
  type NewDraftVerdict,
  type NewLineupPlayer,
  type NewPrediction,
  type NewTotalPrediction,
  type NewWatchlistPlayer,
  type PlayerList,
  type TargetKind,
} from "../src/lib/db";
import {
  gameLogUrl,
  gameUrl,
  getAthletePosition,
  getGameLog,
  getGameStats,
  getInjuries,
  getRoster,
  getScoreboard,
  getTeams,
  getWeekScores,
  searchPlayers,
  teamInjuriesUrl,
  teamScheduleUrl,
  type Game,
  type ScoreGame,
} from "../src/lib/espn";
import { SCORING, SCORING_KEYS, SLOT_KEYS, SLOTS, canFill } from "../src/lib/fantasy";
import { getLineups, type LineupPlayer, type LineupSide } from "../src/lib/lineups";
import { getTotalPicks, withTotals } from "../src/lib/totals";
import { getSeasonFinals } from "../src/lib/season";
import { PREDICTION_MARKETS, getFirstTdScorers, getPredictions, type PredictionMarket } from "../src/lib/scorers";
import { getDefenseReport } from "../src/lib/defense";
import { DEFENSE_POSITIONS, RANKED_BY, type DefensePosition, type DefenseVsPosition } from "../src/lib/defense-ranks";
import { getHitRate } from "../src/lib/hit-rate";
import { MODELS, type Model } from "../src/lib/labels";
import { getNbaAngles } from "../src/lib/nba-angles";
import { getNflAngles } from "../src/lib/nfl-angles";
import { impliedPoints } from "../src/lib/odds";
import { getMyParlaysReport, type SportFilter } from "../src/lib/parlay-stats";
import { PERIOD_KEYS, SPORTS, STAT_KEYS, STATS, isPeriodKey, isStatKey, statsFor, type PeriodKey, type Sport, type StatKey } from "../src/lib/stats";

// Claude Code writes to the hosted database when .env.production.local exists (the same file
// `next start` reads), while `pnpm dev` keeps using the local one in .env.local.
const hostedEnv = path.join(import.meta.dirname, "..", ".env.production.local");
process.loadEnvFile(existsSync(hostedEnv) ? hostedEnv : path.join(import.meta.dirname, "..", ".env.local"));

// Where the board lives, for the links tools hand back: the local dev server unless PTX_URL says otherwise.
const BOARD_URL = (process.env.PTX_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const LINEUPS_URL = `${BOARD_URL}/lineups`;

const server = new McpServer({ name: "parlay", version: "0.1.0" });

// When the model doesn't say which it is, go by the connecting client: Codex and other OpenAI
// clients count as ChatGPT, and anything else is taken to be Claude Code, which is what
// .mcp.json and /parlay are set up for.
function connectedModel(): Model {
  const client = server.server.getClientVersion()?.name ?? "";
  if (/codex|openai|chatgpt/i.test(client)) return "chatgpt";
  if (/gemini|antigravity/i.test(client)) return "gemini";
  return "claude";
}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

// Tool failures go back to the model as readable text so it can correct course.
async function respond(run: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return { content: [{ type: "text", text: JSON.stringify(await run()) }] };
  } catch (error) {
    return { content: [{ type: "text", text: (error as Error).message }], isError: true };
  }
}

async function findGame(eventId: string, sport: Sport): Promise<Game> {
  const { games } = await getScoreboard(sport);
  const onSlate = games.find((g) => g.id === eventId);
  if (onSlate) return onSlate;
  return (await getGameStats(eventId, sport)).game;
}

const sportInput = z.enum(SPORTS).describe("nfl or nba");

// The research tools say which page their data comes from (as `source`, or `source_url` per item), so a
// pick saved to the Scores page can cite them on the back of its card.
const sourcesInput = z
  .array(
    z.object({
      title: z.string().trim().min(1).max(80).describe("What the page is, e.g. \"Chuba Hubbard game log\" or \"Panthers injury report\"; the card shows the site beside it"),
      url: z
        .string()
        .url()
        .refine((u) => /^https?:\/\//i.test(u), "Use an http(s) link")
        .describe("The source or source_url a research tool returned"),
    }),
  )
  .min(1)
  .max(6)
  .describe(
    "The pages the note's evidence came from, shown on the back of the pick's card: the source or source_url each research tool you relied on returned (game logs, injury reports, the game page for its line, team schedules). Cite only links a tool gave you.",
  );

// What a leg's market has to satisfy beyond its schema: shared by save_parlay and update_leg.
function marketProblem(leg: { sport: Sport; stat: StatKey; period: PeriodKey; line: number; player_name: string }): string | null {
  const def = STATS[leg.stat];
  if (def.sport !== leg.sport) return `${leg.player_name}: ${leg.stat} is not tracked for the ${leg.sport.toUpperCase()}.`;
  // Quarter lines are rebuilt from NFL play-by-play only, so an NBA leg couldn't be graded.
  if (leg.sport === "nba" && leg.period !== "game") return `${leg.player_name}: NBA legs can only cover the full game.`;
  if ("betLabels" in def && (leg.period !== "game" || leg.line !== 0.5)) {
    return `${leg.player_name}: ${leg.stat} is a full-game yes/no market; save it with line 0.5 (over = ${def.betLabels.over.toLowerCase()}).`;
  }
  return null;
}

server.registerTool(
  "get_schedule",
  {
    description:
      "List games with their event ids, start times and status: an NFL week (defaults to the current week) or an NBA day (defaults to today). Call this first to get the event_id every leg needs. NFL games also carry the book's lines (DraftKings via ESPN): the over/under, the spread as the favourite gives it, and each team's implied points, which split the total by the spread. Implied points are the best quick guide to which offenses should score, so lean on them for touchdown and volume props. Each NFL game's source_url is its ESPN page, where those lines are shown.",
    inputSchema: {
      sport: sportInput,
      week: z.number().int().min(1).max(18).optional().describe("NFL only: regular-season week. Omit for the current week."),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
        .optional()
        .describe("NBA only: the day as YYYY-MM-DD, in US Eastern time. Omit for today."),
    },
  },
  ({ sport, week, date }) =>
    respond(async () => {
      if (sport === "nfl") {
        const scores = await withTotals(await getWeekScores(week));
        return {
          week: scores.week,
          games: scores.games.map((g) => ({
            event_id: g.id,
            matchup: g.label,
            kickoff: g.date,
            status: g.detail,
            state: g.state,
            ...gameLines(g),
            source_url: gameUrl(g.id, "nfl"),
          })),
          ...(scores.totalsProblem && { problems: [scores.totalsProblem] }),
        };
      }
      const board = await getScoreboard(sport, { date });
      return {
        date: board.date,
        games: board.games.map((g) => ({
          event_id: g.id,
          matchup: g.label,
          kickoff: g.date,
          status: g.detail,
          state: g.state,
        })),
      };
    }),
);

server.registerTool(
  "search_players",
  {
    description: "Find a player by name. Returns athlete ids, position and current team.",
    inputSchema: { sport: sportInput, query: z.string().describe("Full or partial player name") },
  },
  ({ sport, query }) => respond(async () => ({ players: await searchPlayers(query, sport) })),
);

server.registerTool(
  "get_team_roster",
  {
    description:
      "List a team's players with athlete ids and injury designations: for the NFL its quarterbacks, running backs, receivers, tight ends and kicker; for the NBA the whole roster. Use it to see who is actually available.",
    inputSchema: { sport: sportInput, team: z.string().describe("Team abbreviation such as KC or DEN, or a team name") },
  },
  ({ sport, team }) => respond(() => getRoster(team, sport)),
);

server.registerTool(
  "get_injuries",
  {
    description:
      "Current injury report for a team (NFL skill positions, or every NBA player), with status and the latest note.",
    inputSchema: { sport: sportInput, team: z.string().describe("Team abbreviation such as KC or DEN, or a team name") },
  },
  ({ sport, team }) =>
    respond(async () => {
      const report = await getInjuries(team, sport);
      return { ...report, source: { title: `${report.team} injury report`, url: teamInjuriesUrl(report.team, sport) } };
    }),
);

// The book's lines for a game: "KC -1.5" for the spread, and each side's implied points.
function gameLines(g: ScoreGame) {
  const { home, away } = g;
  const spread =
    g.spread === null ? null : g.spread === 0 ? "Pick'em" : g.spread < 0 ? `${home.abbr} ${g.spread}` : `${away.abbr} -${g.spread}`;
  const implied = g.overUnder !== null && g.spread !== null ? impliedPoints(g.overUnder, g.spread) : null;
  return {
    over_under: g.overUnder,
    spread,
    implied_points: implied && { [away.abbr]: implied.away, [home.abbr]: implied.home },
  };
}

server.registerTool(
  "get_hit_rate",
  {
    description:
      "How often a full-game prop would have hit over a player's games: the last 5 and 10, the season, home and away, and against one opponent if you name it, each with his average, plus his last ten values game by game. Use it to check a line the user gives, or to test a leg before proposing it. Only games he played count. Not for first-TD legs or single-quarter props. Pass a season year to look at an earlier season when this one's sample is thin.",
    inputSchema: {
      sport: sportInput,
      athlete_id: z.string().describe("ESPN athlete id, as search_players returns it"),
      stat: z.enum(STAT_KEYS).describe("The market, as in save_parlay"),
      direction: z.enum(["over", "under"]),
      line: z.number().describe("The line, exactly as the user gave it. Record '60+' as 59.5."),
      opponent: z.string().optional().describe("This game's opponent as an abbreviation, e.g. DAL, for a split against them"),
      season: z
        .number()
        .int()
        .optional()
        .describe("Season year. Omit for the current season. ESPN names an NBA season by the year it ends: 2026-27 is 2027."),
    },
  },
  ({ sport, athlete_id, stat, direction, line, opponent, season }) =>
    respond(async () => {
      const rate = await getHitRate({ sport, athleteId: athlete_id, stat, direction, line, opponent, season });
      const url = gameLogUrl(athlete_id, sport);
      return url ? { ...rate, source: { title: "Game log", url } } : rate;
    }),
);

server.registerTool(
  "get_defense_vs_position",
  {
    description:
      "What NFL defenses give up to opposing quarterbacks, running backs, wide receivers and tight ends, per game, this season and over each defense's last four games, with a rank among all 32 (1 gives up the most: the softest matchup for an over). Pass team for one defense's numbers against every position, the way to judge a matchup for a leg; pass position for every defense ranked at that position; pass both for one. Ranks go by passing yards for QBs, rush plus receiving yards for RBs and receiving yards for WRs and TEs.",
    inputSchema: {
      team: z.string().optional().describe("The defense, as an abbreviation such as DAL"),
      position: z.enum(DEFENSE_POSITIONS as [DefensePosition, ...DefensePosition[]]).optional(),
    },
  },
  ({ team, position }) =>
    respond(async () => {
      if (!team && !position) return { problems: ["Pass a team, a position, or both."] };
      const report = await getDefenseReport();
      const positions = position ? [position] : DEFENSE_POSITIONS;
      const view = (d: DefenseVsPosition) => ({
        defense: d.abbr,
        name: d.name,
        games: d.positions.QB.season.games,
        ...Object.fromEntries(
          positions.map((p) => {
            const { season, last4 } = d.positions[p];
            return [p, { rank: season.rank, per_game: season.perGame, last4_rank: last4.rank, last4_per_game: last4.perGame }];
          }),
        ),
      });
      const ranked_by = Object.fromEntries(positions.map((p) => [p, RANKED_BY[p].label]));
      const problems = report.problems.length ? { problems: report.problems } : {};
      // Worked out here from ESPN's box scores; the Stats page shows the same table.
      const source = { title: "Defense vs position, from ESPN box scores", url: `${BOARD_URL}/stats` };

      if (team) {
        const d = report.defenses.find((x) => x.abbr === team.toUpperCase());
        if (!d) return { problems: [`No defense "${team}". Use an abbreviation such as ${report.defenses.slice(0, 4).map((x) => x.abbr).join(", ")}.`] };
        return { through_week: report.throughWeek, ranked_by, ...view(d), source, ...problems };
      }
      const defenses = [...report.defenses].sort((a, b) => a.positions[position!].season.rank - b.positions[position!].season.rank);
      return { through_week: report.throughWeek, ranked_by, defenses: defenses.map(view), source, ...problems };
    }),
);

server.registerTool(
  "get_player_game_log",
  {
    description:
      "A player's game-by-game stat lines, most recent first. Defaults to this season; pass a season year for earlier ones when this season's sample is thin.",
    inputSchema: {
      sport: sportInput,
      athlete_id: z.string(),
      last_n: z.number().int().min(1).max(25).optional().describe("How many games to return. Defaults to 6."),
      season: z
        .number()
        .int()
        .optional()
        .describe("Season year, e.g. 2025. Omit for the current season. ESPN names an NBA season by the year it ends: 2026-27 is 2027."),
    },
  },
  ({ sport, athlete_id, last_n, season }) =>
    respond(async () => {
      const log = await getGameLog(athlete_id, sport, { lastN: last_n, season });
      const url = gameLogUrl(athlete_id, sport);
      return url ? { ...log, source: { title: "Game log", url } } : log;
    }),
);

const markets = SPORTS.map(
  (sport) => `${sport.toUpperCase()}: ${statsFor(sport).map((key) => `${key} (${STATS[key].label})`).join(", ")}`,
).join(". ");

server.registerTool(
  "save_parlay",
  {
    description: `Save an approved parlay to the live tracker. Only call this after the user has confirmed the final slip, including every line. A slip can mix NFL and NBA legs. Trackable markets by sport, ${markets}.`,
    inputSchema: {
      name: z.string().describe("Short name for the slip, e.g. 'SNF Ravens stack'"),
      notes: z.string().optional().describe("One or two sentences on the idea behind the parlay; shown on the board"),
      human_involved: z
        .boolean()
        .describe("True if the user chose or shaped any of the legs themselves, beyond supplying lines and approving. Shown on the slip as 🧑."),
      model_involved: z
        .boolean()
        .describe("True if you proposed or shaped any of the legs. False only when the user dictated the whole slip and you just recorded it. Shown on the slip as your logo."),
      model: z
        .enum(MODELS.map((m) => m.key) as [Model, ...Model[]])
        .optional()
        .describe(
          "Which model you are, so the slip shows the right logo: claude if you are Claude (Anthropic), chatgpt if you are ChatGPT or another OpenAI model, gemini if you are Gemini (Google). Only used when model_involved is true.",
        ),
      mock: z
        .boolean()
        .optional()
        .describe("True for a what-if/draft slip the user is not actually submitting to a book yet. Shown as 🧪. Defaults to false."),
      locked_in: z
        .boolean()
        .optional()
        .describe("True when the user has already placed this slip with a sportsbook and wants it locked in immediately (forces mock: false)."),
      archive_target_ids: z
        .array(z.string())
        .max(20)
        .optional()
        .describe("Optional pinned target ids (from get_targets) that were used in this slip and should be archived."),
      wager: z.number().nonnegative().optional().describe("Stake in dollars, if the user gave one"),
      odds: z
        .number()
        .int()
        .refine((n) => n >= 100 || n <= -100, "American odds are +100 or higher, or -100 or lower")
        .optional()
        .describe("The whole parlay's American odds as the sportsbook shows them, e.g. 450 for +450 or -120. Leave out if the book shows a multiple instead."),
      multiplier: z
        .number()
        .gt(1)
        .optional()
        .describe("Payout multiple, for books such as Underdog that show 1.9x or 6x instead of American odds. Pass 1.9 for 1.9x. Never pass both this and odds."),
      payout: z
        .number()
        .nonnegative()
        .optional()
        .describe("Total payout the book shows, stake included. Only pass it if it differs from what the odds imply, such as a boost."),
      legs: z
        .array(
          z.object({
            sport: sportInput,
            athlete_id: z.string().describe("ESPN athlete id exactly as returned by search_players or get_team_roster"),
            player_name: z.string(),
            team: z.string().describe("The player's team abbreviation, e.g. KC or DEN"),
            event_id: z.string().describe("ESPN event id exactly as returned by get_schedule"),
            stat: z.enum(STAT_KEYS),
            direction: z.enum(["over", "under"]),
            line: z.number().describe("The sportsbook line the user gave. Record '60+' as 59.5."),
            period: z
              .enum(PERIOD_KEYS)
              .optional()
              .describe(
                "The part of the game the leg covers. Defaults to game, which is the only option for NBA legs. NFL only: q1 to q4 count that quarter only. each_quarter means the line must be beaten in every one of the four quarters separately, e.g. '10+ rushing yards in each quarter' is rushing_yards over 9.5 with each_quarter. Overtime counts towards none of the quarters.",
              ),
          }),
        )
        .min(1)
        .max(15),
    },
  },
  ({ name, notes, human_involved, model_involved, model, mock, locked_in, archive_target_ids, wager, odds, multiplier, payout, legs }) =>
    respond(async () => {
      const problems: string[] = [];
      if (odds !== undefined && multiplier !== undefined) {
        return { saved: false, problems: ["Pass either odds or multiplier for the slip, not both."] };
      }
      const resolved = await Promise.all(
        legs.map(async (leg) => {
          const market = marketProblem({ ...leg, period: leg.period ?? "game" });
          if (market) {
            problems.push(market);
            return null;
          }
          const game = await findGame(leg.event_id, leg.sport).catch(() => null);
          if (!game) {
            problems.push(`${leg.player_name}: no game found for event_id ${leg.event_id}.`);
            return null;
          }
          const team = leg.team.toUpperCase();
          if (team !== game.home.abbr && team !== game.away.abbr) {
            problems.push(`${leg.player_name}: ${team} is not playing in ${game.label}.`);
            return null;
          }
          const roster = await getRoster(team, leg.sport);
          const player = roster.players.find((p: { athleteId: string }) => p.athleteId === leg.athlete_id);
          if (!player) {
            problems.push(`${leg.player_name}: athlete_id ${leg.athlete_id} is not on the ${team} roster. Look them up with search_players.`);
            return null;
          }
          return {
            sport: leg.sport,
            athlete_id: leg.athlete_id,
            player_name: player.name as string,
            team_abbr: team,
            player_position: player.position as string,
            event_id: game.id,
            game_label: game.label,
            game_date: game.date,
            stat: leg.stat,
            direction: leg.direction,
            line: leg.line,
            period: leg.period ?? "game",
          };
        }),
      );

      const valid = resolved.filter((leg) => leg !== null);
      if (problems.length > 0) return { saved: false, problems };

      const parlayId = await createParlay({
        name,
        notes: notes ?? null,
        legs: valid,
        stake: { wager: wager ?? null, odds: odds ?? null, multiplier: multiplier ?? null, payout: payout ?? null },
        labels: { human: human_involved, model: model_involved ? (model ?? connectedModel()) : null, mock: mock ?? false },
        lockedIn: locked_in ?? false,
      });
      const archivedTargets = archive_target_ids?.length ? await archiveTargets(archive_target_ids).catch(() => 0) : 0;

      // Non-blocking personal-history check: warn if the slip includes repeat trap players or killer markets.
      const warnings: string[] = [];
      const history = await getMyParlaysReport({ includeMocks: false }).catch(() => null);
      if (history) {
        const trapByKey = new Map(history.traps.map((t) => [`${t.sport}:${t.athleteId}`, t]));
        const spoilerByKey = new Map(history.oneLegKillers.byPlayer.map((k) => [k.key, k]));
        const killerMarketByKey = new Map(history.oneLegKillers.byMarket.map((k) => [k.key, k]));
        const marketStatByKey = new Map(history.markets.map((m) => [`${m.sport}:${m.stat}`, m]));
        const warnedMarkets = new Set<string>();

        for (const leg of valid) {
          const pKey = `${leg.sport}:${leg.athlete_id}`;
          const trap = trapByKey.get(pKey);
          const spoiler = spoilerByKey.get(pKey);
          if (trap) {
            const extra = spoiler && spoiler.count >= 2 ? ` and killed ${spoiler.count} slips by 1 leg` : "";
            warnings.push(
              `${leg.player_name} is on your Traps list (${trap.hits}/${trap.legs}, ${Math.round(trap.hitRate * 100)}%${extra}).`,
            );
          } else if (spoiler && spoiler.count >= 2) {
            warnings.push(`${leg.player_name} has killed ${spoiler.count} of your slips by a single leg.`);
          }

          const mKey = `${leg.sport}:${leg.stat}`;
          if (!warnedMarkets.has(mKey)) {
            const km = killerMarketByKey.get(mKey);
            const ms = marketStatByKey.get(mKey);
            if (km && km.count >= 3 && ms && ms.legs >= 10 && ms.hitRate !== null && ms.hitRate < 0.4) {
              warnedMarkets.add(mKey);
              warnings.push(
                `${ms.label} (${leg.sport.toUpperCase()}) is a repeat 1-leg killer (${km.count} slips, ${Math.round(ms.hitRate * 100)}% hit rate over ${ms.legs} legs).`,
              );
            }
          }
        }
      }

      return {
        saved: true,
        parlay_id: parlayId,
        locked_in: Boolean(locked_in),
        archived_targets: archivedTargets,
        ...(warnings.length > 0 && { warnings }),
        board_url: BOARD_URL,
        legs: valid,
      };
    }),
);

// How a leg reads back to the model when it has to pick one or confirm a change.
const describeLeg = (leg: LegWithSlip) => ({
  leg_id: leg.id,
  parlay_id: leg.parlay_id,
  parlay_name: leg.parlay_name,
  player_name: leg.player_name,
  game: leg.game_label,
  stat: leg.stat,
  direction: leg.direction,
  line: Number(leg.line),
  period: leg.period,
  settled: leg.result,
  voided: leg.voided_at !== null,
});

server.registerTool(
  "update_leg",
  {
    description:
      "Change a leg on a slip that's already saved, e.g. when the user actually bet the under or the book moved the line. It changes the market, direction, line or period, or voids the leg (voided: true) when the book voided it, most often because the player didn't play; a voided leg drops out of the slip's grading, and voided: false restores it. To swap the player, tell the user to delete the slip on the board and save it again. Find the leg with athlete_id and event_id (from search_players and get_schedule); if that player has more than one leg in that game, nothing is changed and the matches come back with their leg_id, so ask the user which one they mean and call again with leg_id. A leg or slip that had already settled is graded again on the board's next load. Confirm the change with the user before calling.",
    inputSchema: {
      leg_id: z.string().optional().describe("The leg to change, as an earlier update_leg call returned it. Pass this or athlete_id with event_id."),
      athlete_id: z.string().optional().describe("ESPN athlete id of the leg's player, as search_players returns it"),
      event_id: z.string().optional().describe("ESPN event id of the leg's game, as get_schedule returns it"),
      stat: z.enum(STAT_KEYS).optional().describe("New market"),
      direction: z.enum(["over", "under"]).optional().describe("New direction"),
      line: z.number().optional().describe("New line, exactly as the user gave it. Record '60+' as 59.5."),
      period: z.enum(PERIOD_KEYS).optional().describe("New period; NFL only, as in save_parlay"),
      voided: z.boolean().optional().describe("true to void the leg as the book did, false to restore a voided leg"),
    },
  },
  ({ leg_id, athlete_id, event_id, stat, direction, line, period, voided }) =>
    respond(async () => {
      const changes: LegChanges = {
        ...(stat && { stat }),
        ...(direction && { direction }),
        ...(line !== undefined && { line }),
        ...(period && { period }),
      };
      if (Object.keys(changes).length === 0 && voided === undefined) {
        return { updated: false, problems: ["Pass at least one of stat, direction, line, period or voided to change."] };
      }

      let legs: LegWithSlip[];
      if (leg_id) legs = await findLegs({ id: leg_id });
      else if (athlete_id && event_id) legs = await findLegs({ athleteId: athlete_id, eventId: event_id });
      else return { updated: false, problems: ["Pass leg_id, or athlete_id with event_id, to say which leg to change."] };

      if (legs.length === 0) return { updated: false, problems: ["No saved leg matches. Check the ids with search_players and get_schedule."] };
      if (legs.length > 1) {
        return {
          updated: false,
          problems: ["That player has more than one saved leg in this game. Ask the user which one, then call again with its leg_id."],
          matches: legs.map(describeLeg),
        };
      }

      const [leg] = legs;
      const next = {
        sport: leg.sport,
        stat: changes.stat ?? leg.stat,
        period: changes.period ?? leg.period,
        line: changes.line ?? Number(leg.line),
        player_name: leg.player_name,
      };
      if (!isStatKey(next.stat) || !isPeriodKey(next.period)) return { updated: false, problems: [`${leg.player_name}: this leg's market is no longer tracked.`] };
      const problem = marketProblem({ ...next, stat: next.stat, period: next.period });
      if (problem) return { updated: false, problems: [problem] };

      if (Object.keys(changes).length > 0) await updateLeg(leg, changes);
      if (voided !== undefined) await setLegVoided(leg.id, voided);
      const voidedAt = voided === undefined ? leg.voided_at : voided ? new Date().toISOString() : null;
      return {
        updated: true,
        was: describeLeg(leg),
        now: describeLeg({ ...leg, ...changes, result: Object.keys(changes).length > 0 ? null : leg.result, voided_at: voidedAt }),
        board_url: BOARD_URL,
      };
    }),
);

server.registerTool(
  "list_leagues",
  {
    description: "List the user's fantasy leagues: each one's name, their team's name in it, and its scoring. save_lineup takes one of these names.",
    inputSchema: {},
  },
  () =>
    respond(async () => ({
      leagues: (await listLeagues()).map((l) => ({ name: l.name, team_name: l.team_name, scoring: l.scoring })),
    })),
);

server.registerTool(
  "save_league",
  {
    description: `Create a fantasy league, or change one: its name, the user's team name in it, or its scoring. A league's name is whatever the user calls it and must be unique, ignoring case. To rename a league pass its old name as current_name. Changing scoring re-scores every week that hasn't finished. Scoring presets: ${SCORING_KEYS.map((key) => `${key} (${SCORING[key].label})`).join(", ")}.`,
    inputSchema: {
      name: z.string().min(1).describe("The league's name as the user wants it shown, e.g. 'Work league'"),
      team_name: z.string().min(1).describe("The user's fantasy team name in this league"),
      scoring: z.enum(SCORING_KEYS).describe("The league's scoring: standard (no points per catch), half_ppr or ppr"),
      current_name: z.string().optional().describe("Only when changing an existing league's name: what it's called now"),
    },
  },
  ({ name, team_name, scoring, current_name }) =>
    respond(async () => {
      const existing = await findLeague(current_name ?? name);
      if (current_name && !existing) {
        const known = (await listLeagues()).map((l) => l.name);
        return { saved: false, problems: [`No league called "${current_name}". Leagues: ${known.join(", ") || "none yet"}.`] };
      }
      // Only an explicit rename changes a league's name; matching one by name keeps its spelling.
      const league = await saveLeague({ id: existing?.id, name: current_name || !existing ? name : existing.name, teamName: team_name, scoring });
      return {
        saved: true,
        created: !existing,
        league: { name: league.name, team_name: league.team_name, scoring: league.scoring },
        ...(existing && { was: { name: existing.name, team_name: existing.team_name, scoring: existing.scoring } }),
      };
    }),
);

server.registerTool(
  "get_matchup",
  {
    description:
      "Read a saved fantasy lineup: the user's team and, if saved, their opponent's, with live fantasy points, each player's athlete_id, event_id and game status. Use the ids directly in save_parlay. Defaults to the league's latest saved week.",
    inputSchema: {
      league: z.string().describe("The league's name, as list_leagues returns it"),
      week: z.number().int().min(1).max(18).optional().describe("NFL regular-season week. Omit for the latest saved week."),
    },
  },
  ({ league: leagueName, week }) =>
    respond(async () => {
      const league = await findLeague(leagueName);
      if (!league) {
        const known = (await listLeagues()).map((l) => l.name);
        return { found: false, problems: [`No league called "${leagueName}". Leagues: ${known.join(", ") || "none yet"}.`] };
      }
      const { lineups, problems } = await getLineups();
      const lineup = lineups.filter((l) => l.leagueId === league.id).find((l) => week === undefined || l.week === week);
      if (!lineup) return { found: false, problems: [`No lineup saved in ${league.name}${week ? ` for week ${week}` : ""}.`] };

      const player = (p: LineupPlayer) => ({
        slot: p.slot,
        athlete_id: p.athleteId,
        event_id: p.eventId,
        name: p.name,
        position: p.position,
        team: p.team,
        points: p.points,
        status: p.state === "post" ? "final" : p.state === "in" ? "live" : p.state === "bye" ? "bye" : "not started",
        game: p.game ? `${p.game.label} · ${p.game.detail}` : null,
        kickoff: p.game?.date ?? null,
        stats: p.summary,
      });
      const side = (s: LineupSide) => ({
        team: s.name,
        points: s.points,
        starters_still_to_finish: s.yetToFinish,
        starters: s.starters.map(player),
        bench: s.bench.map(player),
      });

      return {
        found: true,
        league: league.name,
        scoring: lineup.scoringLabel,
        week: lineup.week,
        result: lineup.result,
        mine: side(lineup.mine),
        opponent: lineup.opponent ? side(lineup.opponent) : null,
        problems,
      };
    }),
);

const lineupPlayer = z.object({
  slot: z.enum(SLOT_KEYS).describe("The lineup slot. BN is the bench, which doesn't count towards the score."),
  athlete_id: z
    .string()
    .optional()
    .describe("ESPN athlete id exactly as returned by search_players or get_team_roster. Leave out for a team defense (slot DST, or a defense on the bench)."),
  player_name: z.string().describe("The player's name, or the team for a defense"),
  team: z.string().describe("The player's NFL team abbreviation, e.g. KC. For a defense, the team whose D/ST it is."),
});

server.registerTool(
  "save_lineup",
  {
    description: `Save a season-long fantasy football lineup for one NFL week to one of the user's leagues, where its points are scored live from the box score with that league's scoring. Create the league first with save_league. Only call this after the user has confirmed every player and slot. A league has one lineup a week, so saving the same league and week again replaces it; use that after a swap too. Slots: ${SLOT_KEYS.map((key) => `${key} (${SLOTS[key].positions.join("/")})`).join(", ")}.`,
    inputSchema: {
      league: z.string().describe("The league's name, as list_leagues returns it"),
      week: z.number().int().min(1).max(18).optional().describe("NFL regular-season week. Omit for the current week."),
      notes: z.string().optional().describe("A sentence on the week's thinking, such as a start/sit call; shown with the lineup"),
      players: z.array(lineupPlayer).min(1).max(30).describe("The user's starters, then their bench"),
      opponent_name: z.string().optional().describe("This week's opponent's fantasy team name, for a head-to-head matchup"),
      opponent_players: z.array(lineupPlayer).max(30).optional().describe("The opponent's starters and bench, if the user gave them"),
    },
  },
  ({ league: leagueName, week, notes, players, opponent_name, opponent_players }) =>
    respond(async () => {
      const league = await findLeague(leagueName);
      if (!league) {
        const known = (await listLeagues()).map((l) => l.name);
        return {
          saved: false,
          problems: [`No league called "${leagueName}". Leagues: ${known.join(", ") || "none yet"}. Create it with save_league first.`],
        };
      }
      const board = await getScoreboard("nfl", { week });
      if (!board.week || !board.season) return { saved: false, problems: ["Couldn't tell which NFL week this is. Pass week explicitly."] };
      const teams = await getTeams("nfl");
      const problems: string[] = [];
      const warnings: string[] = [];

      const fromBoxScore = async (athleteId: string, abbr: string): Promise<{ name: string; position: string | null } | undefined> => {
        const game = board.games.find((g) => g.home.abbr === abbr || g.away.abbr === abbr);
        if (!game || game.state === "pre") return undefined;
        const row = (await getGameStats(game.id, "nfl").catch(() => null))?.players[athleteId];
        if (row?.team !== abbr) return undefined;
        return { name: row.name, position: await getAthletePosition(athleteId).catch(() => null) };
      };

      const resolve = async (player: z.infer<typeof lineupPlayer>, side: "mine" | "opponent"): Promise<NewLineupPlayer | null> => {
        const abbr = player.team.toUpperCase();
        const team = teams.find((t) => t.abbr === abbr);
        if (!team) {
          problems.push(`${player.player_name}: unknown team ${player.team}.`);
          return null;
        }

        let name: string;
        let position: string;
        let athleteId: string | null = null;
        if (player.athlete_id === undefined) {
          if (player.slot !== "DST" && player.slot !== "BN") {
            problems.push(`${player.player_name}: athlete_id is required in the ${player.slot} slot. Only a defense goes without one.`);
            return null;
          }
          name = `${team.name} D/ST`;
          position = "DST";
        } else {
          const roster = await getRoster(abbr, "nfl");
          let found: { name: string; position: string | null } | undefined = roster.players.find(
            (p: { athleteId: string }) => p.athleteId === player.athlete_id,
          );
          // ESPN's rosters can lag a mid-season signing. A player in this team's box score for the
          // week plainly played for it, and the box score is what he's scored from.
          if (!found) found = await fromBoxScore(player.athlete_id, abbr);
          if (!found) {
            problems.push(`${player.player_name}: athlete_id ${player.athlete_id} is not on the ${abbr} roster. Look them up with search_players.`);
            return null;
          }
          name = found.name;
          position = found.position ?? "";
          athleteId = player.athlete_id;
        }
        if (!canFill(player.slot, position)) {
          problems.push(`${name}: a ${position || "player with no position"} can't fill the ${player.slot} slot.`);
          return null;
        }

        const game = board.games.find((g) => g.home.abbr === abbr || g.away.abbr === abbr);
        // A team on bye scores nothing, which is final from the start.
        if (!game && player.slot !== "BN") warnings.push(`${name} is starting but ${abbr} is on bye in week ${board.week}.`);
        return {
          side,
          slot: player.slot,
          athlete_id: athleteId,
          player_name: name,
          team_abbr: abbr,
          player_position: position,
          event_id: game?.id ?? null,
          game_label: game?.label ?? null,
          game_date: game?.date ?? null,
          final_points: game ? null : 0,
          final_stats: null,
        };
      };

      const resolved = await Promise.all([
        ...players.map((p) => resolve(p, "mine")),
        ...(opponent_players ?? []).map((p) => resolve(p, "opponent")),
      ]);
      if (problems.length > 0) return { saved: false, problems };

      const { id, replaced } = await saveLineup({
        leagueId: league.id,
        season: board.season,
        week: board.week,
        opponentName: opponent_name ?? null,
        notes: notes ?? null,
        players: resolved.filter((p) => p !== null),
      });
      return {
        saved: true,
        lineup_id: id,
        league: league.name,
        replaced_earlier_lineup: replaced,
        week: board.week,
        lineups_url: `${LINEUPS_URL}?league=${league.id}&week=${board.week}`,
        warnings,
      };
    }),
);

// The model's picks on the Scores page: player picks (2+ TDs, first TD) and each game's over/under.
// They're a record of calls made before kickoff, so a game that has started can't be picked or changed.

const PICK_MARKET_LABELS: Record<PredictionMarket, string> = {
  two_plus_td: "2+ rushing and receiving TDs",
  first_td: "the game's first TD of any kind",
};

const modelInput = z
  .enum(MODELS.map((m) => m.key) as [Model, ...Model[]])
  .optional()
  .describe("Which model you are, for the logo on the pick: claude if you are Claude (Anthropic), chatgpt if you are ChatGPT or another OpenAI model, gemini if you are Gemini (Google).");

const weekInput = z.number().int().min(1).max(18).optional().describe("Regular-season week. Omit for the current week.");

// Fails a pick whose game isn't in the week or has already kicked off.
function unpickable(game: ScoreGame | undefined, eventId: string, week: number): string | null {
  if (!game) return `event_id ${eventId} isn't a week ${week} game. Use the ids get_schedule returns.`;
  if (game.state !== "pre") return `${game.label} has already kicked off (${game.detail}); picks are only taken before kickoff.`;
  return null;
}

server.registerTool(
  "get_team_scoring",
  {
    description:
      "NFL teams' scoring this season from every final game: points scored and allowed per game, the same over their last four games with each of those scores, and how their games have gone against the closing over/under. Use it to judge a game total. Pass teams to limit it to those teams. Each team's source_url is its ESPN schedule page, which lists those results.",
    inputSchema: {
      teams: z.array(z.string()).max(32).optional().describe("Team abbreviations such as KC or DEN; omit for all 32"),
    },
  },
  ({ teams }) =>
    respond(async () => {
      const { through, finals } = await getSeasonFinals();
      const lines = await listGameTotals(finals.map((g) => g.id));
      const wanted = teams?.map((t) => t.toUpperCase());
      const abbrs = [...new Set(finals.flatMap((g) => [g.home.abbr, g.away.abbr]))].filter((a) => !wanted || wanted.includes(a)).sort();
      const perGame = (n: number, games: number) => (games ? Math.round((n / games) * 10) / 10 : null);

      return {
        through_week: through,
        teams: abbrs.map((abbr) => {
          const games = finals
            .filter((g) => g.home.abbr === abbr || g.away.abbr === abbr)
            .sort((a, b) => (a.week ?? 0) - (b.week ?? 0))
            .map((g) => {
              const home = g.home.abbr === abbr;
              const line = lines.get(g.id)?.over_under ?? null;
              return {
                week: g.week,
                opponent: home ? g.away.abbr : `@${g.home.abbr}`,
                scored: home ? g.home.score : g.away.score,
                allowed: home ? g.away.score : g.home.score,
                total: g.total,
                line,
              };
            });
          const last4 = games.slice(-4);
          const sum = (gs: typeof games, key: "scored" | "allowed") => gs.reduce((n, g) => n + g[key], 0);
          const withLine = games.filter((g) => g.line !== null);
          return {
            team: abbr,
            source_url: teamScheduleUrl(abbr, "nfl"),
            games: games.length,
            scored_per_game: perGame(sum(games, "scored"), games.length),
            allowed_per_game: perGame(sum(games, "allowed"), games.length),
            last4: {
              scored_per_game: perGame(sum(last4, "scored"), last4.length),
              allowed_per_game: perGame(sum(last4, "allowed"), last4.length),
              games: last4.map((g) => `Wk ${g.week} ${g.opponent} ${g.scored}-${g.allowed}${g.line === null ? "" : ` (O/U ${g.line})`}`),
            },
            vs_closing_total: {
              over: withLine.filter((g) => g.total > g.line!).length,
              under: withLine.filter((g) => g.total < g.line!).length,
              push: withLine.filter((g) => g.total === g.line).length,
            },
          };
        }),
      };
    }),
);

server.registerTool(
  "get_predictions",
  {
    description:
      "Your picks shown on the Scores page for an NFL week: player picks (2+ TDs, first TD scorer) and each game's over/under pick, graded as the games go, with how many have hit so far. Read it before making a week's picks to see what's already saved, and read a past week to see how your picks have done.",
    inputSchema: { week: weekInput },
  },
  ({ week }) =>
    respond(async () => {
      const scores = await withTotals(await getWeekScores(week));
      const firstTd = await getFirstTdScorers(scores.games);
      const [players, totals] = await Promise.all([getPredictions(scores.games, firstTd), getTotalPicks(scores.games)]);
      const record = (statuses: string[]) => {
        const decided = statuses.filter((s) => s === "hit" || s === "missed");
        return { hit: decided.filter((s) => s === "hit").length, decided: decided.length, total: statuses.length };
      };
      const totalPicks = scores.games
        .filter((g) => totals[g.id])
        .map((g) => {
          const t = totals[g.id];
          return {
            event_id: g.id,
            matchup: g.label,
            pick: t.pick,
            line: t.line,
            current_over_under: g.overUnder,
            points_so_far: g.state === "pre" ? null : g.total,
            probability: t.probability,
            note: t.note,
            sources: t.sources,
            model: t.model,
            status: t.status,
          };
        });
      return {
        week: scores.week,
        scores_url: `${BOARD_URL}/scores?week=${scores.week}`,
        record: {
          ...Object.fromEntries(PREDICTION_MARKETS.map((m) => [m, record(players.filter((p) => p.market === m).map((p) => p.status))])),
          over_under: record(totalPicks.map((t) => t.status)),
        },
        player_picks: Object.fromEntries(
          PREDICTION_MARKETS.map((m) => [
            m,
            players
              .filter((p) => p.market === m)
              .map((p) => ({
                athlete_id: p.athleteId,
                name: p.name,
                team: p.team,
                game: p.game,
                probability: p.probability,
                note: p.note,
                sources: p.sources,
                model: p.model,
                status: p.status,
                result: p.result,
              })),
          ]),
        ),
        over_under_picks: totalPicks,
        games_not_started: scores.games.filter((g) => g.state === "pre").map((g) => ({ event_id: g.id, matchup: g.label })),
        ...(scores.totalsProblem && { problems: [scores.totalsProblem] }),
      };
    }),
);

server.registerTool(
  "save_predictions",
  {
    description: `Save your NFL player picks for one market to the Scores page, where they're shown with your logo and graded live. Markets: ${PREDICTION_MARKETS.map((m) => `${m} (${PICK_MARKET_LABELS[m]})`).join(", ")}. Only games that haven't kicked off can be picked. A pick on a player already picked in that game and market replaces it. With replace_week, your earlier picks in this market for every game of the week that hasn't kicked off are deleted first, so this call's picks become the whole set; picks in games already under way are kept either way.`,
    inputSchema: {
      market: z.enum(PREDICTION_MARKETS),
      week: weekInput,
      replace_week: z
        .boolean()
        .optional()
        .describe("True when these picks are the full set for the week's remaining games, e.g. when re-running a week. Defaults to false (add to what's saved)."),
      model: modelInput,
      picks: z
        .array(
          z.object({
            event_id: z.string().describe("ESPN event id exactly as returned by get_schedule"),
            athlete_id: z.string().describe("ESPN athlete id exactly as returned by search_players or get_team_roster"),
            player_name: z.string(),
            team: z.string().describe("The player's team abbreviation, e.g. KC"),
            probability: z.number().gt(0).lt(1).describe("Your honest chance the pick hits, 0 to 1, e.g. 0.38"),
            note: z.string().min(1).describe("One sentence of evidence behind the pick, shown on its card"),
            sources: sourcesInput,
          }),
        )
        .max(40),
    },
  },
  ({ market, week, replace_week, model, picks }) =>
    respond(async () => {
      const scores = await getWeekScores(week);
      const games = new Map(scores.games.map((g) => [g.id, g]));
      const problems: string[] = [];
      const rows: NewPrediction[] = [];
      const seen = new Set<string>();

      for (const pick of picks) {
        const game = games.get(pick.event_id);
        const gameProblem = unpickable(game, pick.event_id, scores.week);
        if (gameProblem) {
          problems.push(`${pick.player_name}: ${gameProblem}`);
          continue;
        }
        const team = pick.team.toUpperCase();
        if (team !== game!.home.abbr && team !== game!.away.abbr) {
          problems.push(`${pick.player_name}: ${team} is not playing in ${game!.label}.`);
          continue;
        }
        const key = `${pick.event_id}:${pick.athlete_id}`;
        if (seen.has(key)) {
          problems.push(`${pick.player_name} is picked twice in ${game!.label}.`);
          continue;
        }
        seen.add(key);
        const roster = await getRoster(team, "nfl");
        const player = roster.players.find((p: { athleteId: string }) => p.athleteId === pick.athlete_id);
        if (!player) {
          problems.push(`${pick.player_name}: athlete_id ${pick.athlete_id} is not on the ${team} roster. Look them up with search_players.`);
          continue;
        }
        rows.push({
          sport: "nfl",
          market,
          event_id: game!.id,
          athlete_id: pick.athlete_id,
          player_name: player.name,
          team_abbr: team,
          probability: Math.round(pick.probability * 100) / 100,
          note: pick.note.trim(),
          sources: pick.sources,
          model: model ?? connectedModel(),
        });
      }
      if (problems.length > 0) return { saved: false, problems };

      const notStarted = scores.games.filter((g) => g.state === "pre").map((g) => g.id);
      const replaced = replace_week ? await deletePredictions(market, model ?? connectedModel(), notStarted) : 0;
      await savePredictions(rows);
      return {
        saved: true,
        market,
        week: scores.week,
        saved_picks: rows.length,
        deleted_earlier_picks: replaced,
        scores_url: `${BOARD_URL}/scores?week=${scores.week}`,
      };
    }),
);

server.registerTool(
  "save_total_predictions",
  {
    description:
      "Save your over/under picks on NFL games' combined points to the Scores page, shown on each game card with your logo and graded against the final score. One pick per game: a new pick on a game replaces your old one. Only games that haven't kicked off can be picked.",
    inputSchema: {
      week: weekInput,
      model: modelInput,
      picks: z
        .array(
          z.object({
            event_id: z.string().describe("ESPN event id exactly as returned by get_schedule"),
            pick: z.enum(["over", "under"]),
            line: z
              .number()
              .positive()
              .optional()
              .describe("The total you're picking against. Omit to use the game's current over/under from get_schedule."),
            probability: z.number().min(0.5).lt(1).describe("Your honest chance the pick is right, 0.5 to 1, e.g. 0.56"),
            note: z.string().min(1).describe("One sentence of evidence behind the pick, shown on the game card"),
            sources: sourcesInput,
          }),
        )
        .min(1)
        .max(20),
    },
  },
  ({ week, model, picks }) =>
    respond(async () => {
      const scores = await withTotals(await getWeekScores(week));
      const games = new Map(scores.games.map((g) => [g.id, g]));
      const problems: string[] = [];
      const rows: NewTotalPrediction[] = [];
      const seen = new Set<string>();

      for (const pick of picks) {
        const game = games.get(pick.event_id);
        const gameProblem = unpickable(game, pick.event_id, scores.week);
        if (gameProblem) {
          problems.push(gameProblem);
          continue;
        }
        if (seen.has(game!.id)) {
          problems.push(`${game!.label} is picked twice.`);
          continue;
        }
        seen.add(game!.id);
        const line = pick.line ?? game!.overUnder;
        if (line === null) {
          problems.push(`${game!.label} has no over/under yet; pass the line you're picking against.`);
          continue;
        }
        rows.push({
          sport: "nfl",
          event_id: game!.id,
          pick: pick.pick,
          line,
          probability: Math.round(pick.probability * 100) / 100,
          note: pick.note.trim(),
          sources: pick.sources,
          model: model ?? connectedModel(),
        });
      }
      if (problems.length > 0) return { saved: false, problems };

      await saveTotalPredictions(rows);
      return {
        saved: true,
        week: scores.week,
        picks: rows.map((r) => ({ matchup: games.get(r.event_id)!.label, pick: r.pick, line: r.line, probability: r.probability })),
        scores_url: `${BOARD_URL}/scores?week=${scores.week}`,
      };
    }),
);

const LIST_TOOLS: Record<PlayerList, { get: string; update: string; notes: string }> = {
  watchlist: {
    get: "List the players the user follows for daily parlays, with athlete ids and the team each was on when added. Start a daily parlay's research from these players. Trades can change a team, so check the roster or schedule before proposing a leg.",
    update:
      "Add players to the user's watchlist or remove them. Adding a player already on it refreshes their team and notes, and adding one who is on the blacklist takes them off it. Only call this after the user has confirmed which players they mean.",
    notes: "Why the user follows them, e.g. 'threes in big spots', if they said",
  },
  blacklist: {
    get: "List the players the user never wants proposed in a parlay, with athlete ids and the team each was on when added. Check it before proposing legs and leave these players out.",
    update:
      "Add players to the user's blacklist or remove them. Adding a player already on it refreshes their team and notes, and adding one who is on the watchlist takes them off it. Only call this after the user has confirmed which players they mean.",
    notes: "Why the user avoids them, e.g. 'sits on back-to-backs', if they said",
  },
};

for (const [list, text] of Object.entries(LIST_TOOLS) as [PlayerList, (typeof LIST_TOOLS)[PlayerList]][]) {
  server.registerTool(
    `get_${list}`,
    {
      description: text.get,
      inputSchema: { sport: sportInput.optional().describe("nfl or nba; omit for both") },
    },
    ({ sport }) =>
      respond(async () => ({
        players: (await listPlayers(list, sport)).map((p) => ({
          sport: p.sport,
          athlete_id: p.athlete_id,
          name: p.player_name,
          team: p.team_abbr,
          position: p.player_position,
          notes: p.notes,
        })),
      })),
  );

  const listPlayer = z.object({
    athlete_id: z.string().describe("ESPN athlete id exactly as returned by search_players or get_team_roster"),
    player_name: z.string(),
    team: z.string().describe("The player's current team abbreviation, e.g. DEN"),
    notes: z.string().optional().describe(text.notes),
  });

  server.registerTool(
    `update_${list}`,
    {
      description: text.update,
      inputSchema: {
        sport: sportInput,
        add: z.array(listPlayer).max(50).optional().describe("Players to add"),
        remove: z.array(z.string()).max(50).optional().describe("Athlete ids to remove"),
      },
    },
    ({ sport, add = [], remove = [] }) =>
      respond(async () => {
        const problems: string[] = [];
        const resolved: NewWatchlistPlayer[] = [];
        for (const player of add) {
          const roster = await getRoster(player.team, sport);
          const found = roster.players.find((p: { athleteId: string }) => p.athleteId === player.athlete_id);
          if (!found) {
            problems.push(`${player.player_name}: athlete_id ${player.athlete_id} is not on the ${roster.team} roster. Look them up with search_players.`);
            continue;
          }
          resolved.push({
            sport,
            athlete_id: player.athlete_id,
            player_name: found.name,
            team_abbr: roster.team,
            player_position: found.position,
            notes: player.notes ?? null,
          });
        }
        if (problems.length > 0) return { saved: false, problems };

        await addToList(list, resolved);
        await removeFromList(list, sport, remove);
        const players = await listPlayers(list, sport);
        return {
          saved: true,
          added: resolved.map((p) => p.player_name),
          removed: remove.length,
          [list]: players.map((p) => ({ athlete_id: p.athlete_id, name: p.player_name, team: p.team_abbr, position: p.player_position })),
        };
      }),
  );
}

const draftSeason = z.number().int().min(2026).max(2100);

server.registerTool(
  "get_draft_verdicts",
  {
    description:
      "List the players the user wants to redraft (verdict redraft) or not draft (verdict avoid) in fantasy football, by season, with athlete ids and the team each was on when added. maybe means they aren't sure yet. It's only about fantasy drafts: an avoided player can still be proposed in a parlay unless he's on the blacklist.",
    inputSchema: { season: draftSeason.optional().describe("The season being drafted for, by the year it starts; omit for all") },
  },
  ({ season }) =>
    respond(async () => ({
      players: (await listDraftVerdicts(season)).map((p) => ({
        season: p.season,
        verdict: p.verdict,
        athlete_id: p.athlete_id,
        name: p.player_name,
        team: p.team_abbr,
        position: p.player_position,
        maybe: p.maybe,
        notes: p.notes,
      })),
    })),
);

server.registerTool(
  "update_draft_verdicts",
  {
    description:
      "Mark NFL players the user wants to redraft or avoid in a season's fantasy drafts, or clear the verdict on them. A player has one verdict a season, so a new one replaces the old. Only call this once it's clear which players the user means.",
    inputSchema: {
      season: draftSeason.describe("The season being drafted for, by the year it starts, e.g. 2027 for next season during the 2026 one"),
      set: z
        .array(
          z.object({
            verdict: z.enum(["redraft", "avoid"]).describe("redraft: wants him back; avoid: the do-not-draft list"),
            athlete_id: z.string().optional().describe("ESPN athlete id exactly as returned by search_players or get_team_roster. Leave out for a team defense."),
            player_name: z.string().describe("The player's name, or the team for a defense"),
            team: z.string().describe("The player's current team abbreviation, e.g. DEN"),
            maybe: z.boolean().optional().describe("true if the user isn't sure yet (default false)"),
            notes: z.string().optional().describe("The user's reason, if they gave one"),
          }),
        )
        .max(100)
        .optional()
        .describe("Players to mark"),
      remove: z.array(z.string()).max(100).optional().describe("Athlete ids to clear, as get_draft_verdicts returns them (a defense's is dst-<team>)"),
    },
  },
  ({ season, set = [], remove = [] }) =>
    respond(async () => {
      const problems: string[] = [];
      const resolved: NewDraftVerdict[] = [];
      for (const player of set) {
        const base = { season, verdict: player.verdict, maybe: player.maybe ?? false, notes: player.notes ?? null };
        if (player.athlete_id === undefined) {
          const team = (await getTeams("nfl")).find((t) => t.abbr === player.team.toUpperCase());
          if (!team) {
            problems.push(`${player.player_name}: unknown team ${player.team}.`);
            continue;
          }
          resolved.push({ ...base, athlete_id: `dst-${team.abbr}`, player_name: `${team.name} D/ST`, team_abbr: team.abbr, player_position: "DST" });
          continue;
        }
        const roster = await getRoster(player.team, "nfl");
        const found = roster.players.find((p: { athleteId: string }) => p.athleteId === player.athlete_id);
        if (!found) {
          problems.push(`${player.player_name}: athlete_id ${player.athlete_id} is not on the ${roster.team} roster. Look them up with search_players.`);
          continue;
        }
        resolved.push({ ...base, athlete_id: player.athlete_id, player_name: found.name, team_abbr: roster.team, player_position: found.position });
      }
      if (problems.length > 0) return { saved: false, problems };

      await saveDraftVerdicts(resolved);
      await removeDraftVerdicts(season, remove);
      const names = (verdict: string) =>
        players.filter((p) => p.verdict === verdict).map((p) => ({ athlete_id: p.athlete_id, name: p.player_name, team: p.team_abbr, position: p.player_position, maybe: p.maybe }));
      const players = await listDraftVerdicts(season);
      return {
        saved: true,
        season,
        redraft: names("redraft"),
        do_not_draft: names("avoid"),
        draft_url: `${BOARD_URL}/draft?season=${season}`,
      };
    }),
);

server.registerTool(
  "get_drafted_teams",
  {
    description:
      "List the team the user drafted in each fantasy league, pick by pick, by season. It's the original draft, not the current roster: get_matchup has the latest lineup.",
    inputSchema: { season: draftSeason.optional().describe("The year the season started; omit for all") },
  },
  ({ season }) =>
    respond(async () => {
      const [picks, leagues] = await Promise.all([listDraftPicks(), listLeagues()]);
      return {
        picks: picks
          .filter((p) => !season || p.season === season)
          .map((p) => ({
            league: leagues.find((l) => l.id === p.league_id)?.name,
            season: p.season,
            round: p.round,
            pick: p.pick,
            athlete_id: p.athlete_id,
            name: p.player_name,
            team: p.team_abbr,
            position: p.player_position,
          })),
      };
    }),
);

server.registerTool(
  "save_drafted_team",
  {
    description:
      "Save the team the user drafted in one of their fantasy leagues for a season, shown on the Draft page. Pass every pick: saving the same league and season again replaces the team.",
    inputSchema: {
      league: z.string().describe("The league's name, as list_leagues returns it"),
      season: draftSeason.describe("The year the season started"),
      picks: z
        .array(
          z.object({
            round: z.number().int().min(1).max(40),
            pick: z.number().int().min(1).max(40).describe("The pick within the round: 2.8 is round 2, pick 8"),
            athlete_id: z.string().optional().describe("ESPN athlete id exactly as returned by search_players or get_team_roster. Leave out for a team defense."),
            player_name: z.string().describe("The player's name, or the team for a defense"),
            team: z.string().describe("The player's NFL team abbreviation, e.g. KC"),
          }),
        )
        .min(1)
        .max(60),
    },
  },
  ({ league: leagueName, season, picks }) =>
    respond(async () => {
      const league = await findLeague(leagueName);
      if (!league) {
        const known = (await listLeagues()).map((l) => l.name);
        return { saved: false, problems: [`No league called "${leagueName}". Leagues: ${known.join(", ") || "none yet"}.`] };
      }
      const teams = await getTeams("nfl");
      const problems: string[] = [];
      const resolved: NewDraftPick[] = [];
      const taken = new Set<string>();
      for (const p of picks) {
        const at = `${p.round}.${p.pick}`;
        if (taken.has(at)) problems.push(`${p.player_name}: pick ${at} is used twice.`);
        taken.add(at);
        const team = teams.find((t) => t.abbr === p.team.toUpperCase());
        if (!team) {
          problems.push(`${p.player_name}: unknown team ${p.team}.`);
          continue;
        }
        const base = { round: p.round, pick: p.pick, team_abbr: team.abbr };
        if (p.athlete_id === undefined) {
          resolved.push({ ...base, athlete_id: null, player_name: `${team.name} D/ST`, player_position: "DST" });
          continue;
        }
        const roster = await getRoster(team.abbr, "nfl");
        const found = roster.players.find((r: { athleteId: string }) => r.athleteId === p.athlete_id);
        // A drafted player may have been cut since, so one off the roster only needs to exist.
        const position = found?.position ?? (await getAthletePosition(p.athlete_id).catch(() => null));
        if (!position) {
          problems.push(`${p.player_name}: no NFL player has athlete_id ${p.athlete_id}. Look them up with search_players.`);
          continue;
        }
        resolved.push({ ...base, athlete_id: p.athlete_id, player_name: found?.name ?? p.player_name, player_position: position });
      }
      if (problems.length > 0) return { saved: false, problems };

      await saveDraftedTeam(league.id, season, resolved);
      return { saved: true, league: league.name, season, picks: resolved.length, draft_url: `${BOARD_URL}/draft` };
    }),
);

server.registerTool(
  "get_my_parlay_stats",
  {
    description:
      "Read the user's personal parlay performance from settled slips: overall record, ROI, hit rate & near-miss margin by market, 1-leg-away killers, Real vs. Mock comparison, NFL TD-stack diagnostics (same-team 3-anytime-TD and same-game 2+2 shootouts, including game-environment vs. player-selection misses), and their MVP cash cows and repeat traps. Call this before proposing legs so slips learn from what actually wins and loses.",
    inputSchema: {
      sport: z.enum(["all", "nfl", "nba"]).optional().describe("Filter by sport, or 'all' (default)"),
      include_mocks: z.boolean().optional().describe("Include mock/draft slips in totals (default false; realVsMock always shows both)"),
    },
  },
  ({ sport = "all", include_mocks = false }) =>
    respond(async () => {
      const report = await getMyParlaysReport({ sport: sport as SportFilter, includeMocks: include_mocks });
      return {
        overview: report.overview,
        real_vs_mock: report.realVsMock,
        margin_summary: report.marginSummary,
        one_leg_killers: report.oneLegKillers,
        markets: report.markets,
        by_size: report.bySize,
        by_builder: report.byBuilder,
        td_stacks: report.tdStacks,
        mvps: report.mvps.map((p) => ({ athlete_id: p.athleteId, name: p.name, sport: p.sport, team: p.team, record: `${p.hits}/${p.legs}`, hit_rate: p.hitRate, top_markets: p.topMarkets })),
        traps: report.traps.map((p) => ({ athlete_id: p.athleteId, name: p.name, sport: p.sport, team: p.team, record: `${p.hits}/${p.legs}`, hit_rate: p.hitRate, top_markets: p.topMarkets })),
        stats_url: `${BOARD_URL}/stats`,
      };
    }),
);

server.registerTool(
  "get_recent_parlays",
  {
    description:
      "List recent saved parlays (newest first) with every leg's line, final value, margin, and outcome. Useful for reviewing specific recent wins, near-misses, or comparing mock drafts against locked-in slips.",
    inputSchema: {
      sport: z.enum(["all", "nfl", "nba"]).optional().describe("Filter to slips containing this sport, or 'all'"),
      limit: z.number().int().min(1).max(30).optional().describe("How many slips to return (default 10)"),
      include_mocks: z.boolean().optional().describe("Include mock/draft slips (default true)"),
    },
  },
  ({ sport = "all", limit = 10, include_mocks = true }) =>
    respond(async () => {
      const all = await listParlays();
      const filtered = all
        .filter((p) => (include_mocks || !p.is_mock) && (sport === "all" || p.legs.some((l) => l.sport === sport)))
        .slice(0, limit);
      return {
        parlays: filtered.map((p) => ({
          id: p.id,
          name: p.name,
          notes: p.notes,
          created_at: p.created_at,
          is_mock: p.is_mock,
          locked_in: p.locked_at !== null,
          result: p.marked_lost_at ? "lost" : p.result,
          wager: p.wager,
          odds: p.odds,
          multiplier: p.multiplier,
          payout: p.payout,
          legs: p.legs.map((l) => ({
            sport: l.sport,
            athlete_id: l.athlete_id,
            player_name: l.player_name,
            team: l.team_abbr,
            position: l.player_position,
            game: l.game_label,
            stat: l.stat,
            direction: l.direction,
            line: Number(l.line),
            final_value: l.final_value === null ? null : Number(l.final_value),
            result: l.result,
            voided: l.voided_at !== null,
          })),
        })),
      };
    }),
);

server.registerTool(
  "get_angles",
  {
    description:
      "Read the app's computed weekly NFL or daily NBA research angles from cached season box scores. For NFL, includes the '3-Scorer Teams' board (for same-team 3 anytime TDs), '2+2 Shootouts' board (for same-game 2 TDs each team), All-TE TDs, 2+ TD hunters, First-TD radar (including how often backup RBs and TEs score a game's first TD, by season, and each one this season), and hot players. For NBA, includes the Double-Double / Triple-Double radar, hot players, and softest defenses.",
    inputSchema: {
      sport: sportInput,
      focus: z
        .enum(["all", "three_scorer_teams", "two_by_two_shootouts", "te_td", "multi_td", "first_td", "dd_td", "hot"])
        .optional()
        .describe("Optional slice to return so the payload stays focused (default 'all')"),
    },
  },
  ({ sport, focus = "all" }) =>
    respond(async () => {
      if (sport === "nfl") {
        const r = await getNflAngles();
        if (focus === "three_scorer_teams") return { week: r.week, games_cached: r.gamesCached, three_scorer_teams: r.threeScorerTeams };
        if (focus === "two_by_two_shootouts") return { week: r.week, games_cached: r.gamesCached, two_by_two_shootouts: r.twoByTwoShootouts };
        if (focus === "te_td") return { week: r.week, te_td_board: r.teTdBoard };
        if (focus === "multi_td") return { week: r.week, multi_td_hunters: r.multiTdHunters };
        if (focus === "first_td") return { week: r.week, first_td_radar: r.firstTdRadar };
        if (focus === "hot") return { week: r.week, hot_players: r.hotPlayers };
        return {
          week: r.week,
          games_cached: r.gamesCached,
          three_scorer_teams: r.threeScorerTeams.slice(0, 8),
          two_by_two_shootouts: r.twoByTwoShootouts.slice(0, 8),
          te_td_targets: r.teTdBoard.targets.slice(0, 8),
          multi_td_hunters: r.multiTdHunters.slice(0, 8),
          first_td_players: r.firstTdRadar.players.slice(0, 8),
          hot_players: r.hotPlayers.slice(0, 8),
          stats_url: `${BOARD_URL}/stats`,
        };
      }
      const r = await getNbaAngles();
      if (focus === "dd_td") {
        return {
          slate_date: r.slateDate,
          triple_double_radar: r.tripleDoubleRadar.slice(0, 12),
          double_double_radar: r.doubleDoubleRadar.slice(0, 12),
        };
      }
      if (focus === "hot") return { slate_date: r.slateDate, hot_players: r.hotPlayers.slice(0, 14) };
      return {
        slate_date: r.slateDate,
        tonight_games: r.tonightGamesCount,
        triple_double_radar: r.tripleDoubleRadar.slice(0, 8),
        double_double_radar: r.doubleDoubleRadar.slice(0, 8),
        hot_players: r.hotPlayers.slice(0, 10),
        tonight_matchups: r.tonightMatchups,
        stats_url: `${BOARD_URL}/stats`,
      };
    }),
);

server.registerTool(
  "get_targets",
  {
    description:
      "Read the user's active pinned game-day targets (players, 3-TD team stacks, or 2+2 shootout games) saved mid-week from the UI or MCP. Check this first when building a slip so you start from what the user has been eyeing.",
    inputSchema: {
      sport: sportInput.optional().describe("nfl or nba; omit for both"),
    },
  },
  ({ sport }) =>
    respond(async () => ({
      targets: await listTargets(sport),
      watchlist_url: `${BOARD_URL}/watchlist`,
    })),
);

server.registerTool(
  "update_targets",
  {
    description:
      "Pin new game-day targets (a player, a team for a 3-TD stack, or a game for a 2+2 shootout) or archive target ids that are no longer needed.",
    inputSchema: {
      add: z
        .array(
          z.object({
            sport: sportInput,
            kind: z.enum(["player", "team", "game"]),
            strategy: z.string().optional().describe("e.g. 'same_team_3_td', 'same_game_2x2_td', 'te_td', 'dd_td', 'prop'"),
            athlete_id: z.string().optional(),
            player_name: z.string().optional(),
            team: z.string().optional(),
            opponent: z.string().optional(),
            event_id: z.string().optional(),
            game_label: z.string().optional(),
            market: z.string().optional(),
            direction: z.enum(["over", "under"]).optional(),
            note: z.string().optional(),
          }),
        )
        .max(25)
        .optional(),
      archive_ids: z.array(z.string()).max(50).optional().describe("Target ids to archive"),
    },
  },
  ({ add = [], archive_ids = [] }) =>
    respond(async () => {
      const added = [];
      for (const item of add) {
        const saved = await addTarget({
          sport: item.sport,
          kind: item.kind as TargetKind,
          strategy: item.strategy ?? null,
          athlete_id: item.athlete_id ?? null,
          player_name: item.player_name ?? null,
          team_abbr: item.team ? item.team.toUpperCase() : null,
          opponent_abbr: item.opponent ? item.opponent.toUpperCase() : null,
          event_id: item.event_id ?? null,
          game_label: item.game_label ?? null,
          market: item.market ?? null,
          direction: item.direction ?? null,
          note: item.note ?? null,
        });
        added.push(saved);
      }
      const archived = await archiveTargets(archive_ids);
      return { saved: true, added: added.length, archived, targets: await listTargets(), watchlist_url: `${BOARD_URL}/watchlist` };
    }),
);

server.registerTool(
  "save_research_card",
  {
    description:
      "Publish a structured mid-week research card into the app's Stats → Lab tab so the user can visually explore an angle, compare metrics, and 1-click pin candidates to their game-day targets.",
    inputSchema: {
      sport: z.enum(["nfl", "nba", "all"]),
      title: z.string().describe("Short headline, e.g. 'Week 16: Top 3-Scorer Team Stacks'"),
      thesis: z.string().describe("2–4 sentence summary of the angle or finding"),
      strategy: z.string().optional().describe("Optional strategy tag, e.g. 'same_team_3_td', 'same_game_2x2_td', 'parlay_review'"),
      metrics: z
        .array(
          z.object({
            label: z.string(),
            value: z.string(),
            tone: z.enum(["hit", "miss", "neutral"]).optional(),
          }),
        )
        .max(6)
        .optional(),
      columns: z
        .array(
          z.object({
            key: z.string(),
            label: z.string(),
            align: z.enum(["left", "right"]).optional(),
          }),
        )
        .max(8)
        .optional(),
      rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))).max(20).optional(),
      candidates: z
        .array(
          z.object({
            sport: sportInput,
            kind: z.enum(["player", "team", "game"]),
            label: z.string(),
            sub: z.string().optional(),
            strategy: z.string().optional(),
            athleteId: z.string().optional(),
            playerName: z.string().optional(),
            team: z.string().optional(),
            opponent: z.string().optional(),
            eventId: z.string().optional(),
            gameLabel: z.string().optional(),
            market: z.string().optional(),
            direction: z.enum(["over", "under"]).optional(),
            note: z.string().optional(),
          }),
        )
        .max(12)
        .optional(),
      sources: z
        .array(z.object({ title: z.string(), url: z.string().url() }))
        .max(10)
        .optional(),
      pinned: z.boolean().optional(),
    },
  },
  ({ sport, title, thesis, strategy, metrics = [], columns = [], rows = [], candidates = [], sources = [], pinned = false }) =>
    respond(async () => {
      const card = await saveResearchCard({
        sport,
        title,
        thesis,
        strategy: strategy ?? null,
        metrics,
        columns,
        rows,
        candidates,
        sources,
        model: connectedModel(),
        pinned,
      });
      return { saved: true, card_id: card.id, lab_url: `${BOARD_URL}/stats` };
    }),
);

server.registerTool(
  "list_research_cards",
  {
    description: "List active research cards currently shown in the Stats → Lab tab.",
    inputSchema: { sport: z.enum(["nfl", "nba", "all"]).optional() },
  },
  ({ sport = "all" }) =>
    respond(async () => ({
      cards: await listResearchCards(sport),
      lab_url: `${BOARD_URL}/stats`,
    })),
);

server.registerTool(
  "archive_research_card",
  {
    description: "Archive a research card so it no longer appears in the Stats → Lab tab.",
    inputSchema: { id: z.string().describe("Research card id from list_research_cards") },
  },
  ({ id }) =>
    respond(async () => {
      await archiveResearchCard(id);
      return { archived: true, id };
    }),
);

await server.connect(new StdioServerTransport());
