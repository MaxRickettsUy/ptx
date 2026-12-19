// Pre-populates the finished-game box score caches used by the Stats page:
//   - NFL: every final regular-season game so far (`nfl_game_facts`, `nfl_player_games`, `defense_allowed`)
//   - NBA: finished games over the last 35 days (`nba_games`, `nba_player_games`)
//
// Safe to re-run anytime: games already stored in Supabase are skipped.
//
//   pnpm stats:backfill          # the local database (.env.local)
//   pnpm stats:backfill --prod   # the hosted database (.env.production.local)

import { existsSync } from "node:fs";
import path from "node:path";

const prod = process.argv.includes("--prod");
const envFile = path.join(import.meta.dirname, "..", prod ? ".env.production.local" : ".env.local");
if (!existsSync(envFile)) throw new Error(`${path.basename(envFile)} is missing.`);
process.loadEnvFile(envFile);

const daysArg = process.argv.find((a) => a.startsWith("--days="));
const lookbackDays = daysArg ? Math.max(1, Number(daysArg.split("=")[1]) || 35) : 35;

const { syncNflGameCache } = await import("../src/lib/nfl-angles");
const { getDefenseReport } = await import("../src/lib/defense");
const { syncNbaGameCache } = await import("../src/lib/nba-angles");

console.log(`Backfilling Stats cache in the ${prod ? "hosted" : "local"} database…`);

const nfl = await syncNflGameCache();
console.log(`  NFL player/TD cache (through week ${nfl.throughWeek}): added ${nfl.added}, total ${nfl.total} games`);
if (nfl.problems.length) console.log(`  NFL problems (${nfl.problems.length}):`, nfl.problems.slice(0, 5));

const def = await getDefenseReport();
console.log(`  NFL defense_allowed (through week ${def.throughWeek}): ${def.defenses.length} teams`);

const nba = await syncNbaGameCache({ lookbackDays });
console.log(`  NBA box score cache (last ${nba.checkedDays} days): added ${nba.added} new games`);
if (nba.problems.length) console.log(`  NBA problems (${nba.problems.length}):`, nba.problems.slice(0, 5));

console.log("Done.");
