import { listDefenseAllowed, saveDefenseAllowed, type DefenseAllowedRow } from "./db";
import { DEFENSE_POSITIONS, RANKED_BY, type Allowed, type DefensePosition, type DefenseReport, type DefenseVsPosition } from "./defense-ranks";
import { getAthletePosition, getGameStats, getNflPositions, type ScoreGame } from "./espn";
import { getSeasonFinals } from "./season";

const HOUR = 60 * 60 * 1000;

// Roster abbreviations counted under each position. A fullback's touches go with the backs.
const BUCKET: Record<string, DefensePosition> = { QB: "QB", RB: "RB", FB: "RB", HB: "RB", WR: "WR", TE: "TE" };

const emptyRow = (game: ScoreGame, defense: string, offense: string, position: DefensePosition): DefenseAllowedRow => ({
  event_id: game.id,
  week: game.week ?? 0,
  defense,
  offense,
  position,
  pass_att: 0,
  pass_cmp: 0,
  pass_yds: 0,
  pass_td: 0,
  ints: 0,
  rush_att: 0,
  rush_yds: 0,
  rush_td: 0,
  targets: 0,
  receptions: 0,
  rec_yds: 0,
  rec_td: 0,
});

/**
 * One final game's rows: for each defense, every opposing QB's, RB's, WR's and TE's line added up.
 * A player whose position can't be found is left out and named in `problems`, if he did anything.
 */
async function gameRows(game: ScoreGame, positions: Map<string, string>, problems: string[]): Promise<DefenseAllowedRow[]> {
  const stats = await getGameStats(game.id, "nfl", HOUR);
  const opponent: Record<string, string> = { [game.home.abbr]: game.away.abbr, [game.away.abbr]: game.home.abbr };
  const rows = new Map<string, DefenseAllowedRow>();
  for (const [defense, offense] of Object.entries(opponent)) {
    for (const position of DEFENSE_POSITIONS) rows.set(`${defense}:${position}`, emptyRow(game, defense, offense, position));
  }

  for (const [athleteId, player] of Object.entries(stats.players)) {
    const defense = opponent[player.team];
    const { line } = player;
    const touched = line.passAtt + line.rushAtt + line.targets + line.rec > 0;
    if (!defense || !touched) continue;
    const position = positions.get(athleteId) ?? (await getAthletePosition(athleteId).catch(() => null));
    const bucket = position ? BUCKET[position] : undefined;
    if (!bucket) {
      // A punter's fake or a defender's trick-play carry belongs to no offensive position.
      if (!position) problems.push(`No position found for ${player.name} (${player.team}, ${game.label}); his numbers are left out.`);
      continue;
    }
    const row = rows.get(`${defense}:${bucket}`)!;
    row.pass_att += line.passAtt;
    row.pass_cmp += line.passCmp;
    row.pass_yds += line.passYds;
    row.pass_td += line.passTd;
    row.ints += line.passInt;
    row.rush_att += line.rushAtt;
    row.rush_yds += line.rushYds;
    row.rush_td += line.rushTd;
    row.targets += line.targets;
    row.receptions += line.rec;
    row.rec_yds += line.recYds;
    row.rec_td += line.recTd;
  }
  return [...rows.values()];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function perGame(rows: DefenseAllowedRow[], games: number): Allowed {
  const sum = (pick: (r: DefenseAllowedRow) => number) => (games ? round1(rows.reduce((total, r) => total + pick(r), 0) / games) : 0);
  return {
    passYds: sum((r) => r.pass_yds),
    passTd: sum((r) => r.pass_td),
    ints: sum((r) => r.ints),
    rushYds: sum((r) => r.rush_yds),
    rushTd: sum((r) => r.rush_td),
    targets: sum((r) => r.targets),
    receptions: sum((r) => r.receptions),
    recYds: sum((r) => r.rec_yds),
    recTd: sum((r) => r.rec_td),
  };
}

/**
 * What every defense has given up to each position this season, per game, overall and over its last
 * four games. Like the board, this **writes on read**: a final game not yet stored is read from its
 * box score once, its rows saved to `defense_allowed`, and never read again. The first call of a
 * season therefore reads every game so far (eight at a time); later ones read only new finals.
 */
export async function getDefenseReport(): Promise<DefenseReport> {
  const { through, finals } = await getSeasonFinals();
  const problems: string[] = [];
  const stored = await listDefenseAllowed(finals.map((g) => g.id));
  const have = new Set(stored.map((r) => r.event_id));
  const missing = finals.filter((g) => !have.has(g.id));

  const rows = [...stored];
  if (missing.length > 0) {
    const positions = await getNflPositions();
    for (let i = 0; i < missing.length; i += 8) {
      const batch = await Promise.all(
        missing.slice(i, i + 8).map((game) =>
          gameRows(game, positions, problems).catch((error) => {
            problems.push(`Box score unavailable for ${game.label}: ${(error as Error).message}`);
            return [];
          }),
        ),
      );
      const fresh = batch.flat();
      await saveDefenseAllowed(fresh);
      rows.push(...fresh);
    }
  }

  const names = new Map<string, string>();
  for (const game of finals) for (const team of [game.home, game.away]) names.set(team.abbr, team.name);

  const byDefense = new Map<string, DefenseAllowedRow[]>();
  for (const row of rows) byDefense.set(row.defense, [...(byDefense.get(row.defense) ?? []), row]);

  const defenses: DefenseVsPosition[] = [...byDefense].map(([abbr, mine]) => {
    // The defense's games, most recent first, so its last four are the first four.
    const events = [...new Map(mine.map((r) => [r.event_id, r.week])).entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const recent = new Set(events.slice(0, 4));
    const positions = Object.fromEntries(
      DEFENSE_POSITIONS.map((position) => {
        const at = mine.filter((r) => r.position === position);
        const last = at.filter((r) => recent.has(r.event_id));
        return [
          position,
          { season: { games: events.length, perGame: perGame(at, events.length), rank: 0 }, last4: { games: recent.size, perGame: perGame(last, recent.size), rank: 0 } },
        ];
      }),
    ) as DefenseVsPosition["positions"];
    return { abbr, name: names.get(abbr) ?? abbr, positions };
  });

  // Rank each position's season and last-four numbers across the league, most given up first.
  for (const position of DEFENSE_POSITIONS) {
    for (const split of ["season", "last4"] as const) {
      const value = (d: DefenseVsPosition) => RANKED_BY[position].value(d.positions[position][split].perGame);
      [...defenses].sort((a, b) => value(b) - value(a)).forEach((d, i) => (d.positions[position][split].rank = i + 1));
    }
  }

  return { throughWeek: through, games: finals.length, defenses: defenses.sort((a, b) => a.abbr.localeCompare(b.abbr)), problems };
}
