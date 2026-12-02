// Stores the closing over/under for every regular-season game played so far, plus the current
// line for games yet to start, so the Scores page has a line for past weeks without waiting for
// someone to open each one. Safe to re-run: games already closed are skipped.
//
//   pnpm totals:backfill          # the local database (.env.local)
//   pnpm totals:backfill --prod   # the hosted database (.env.production.local)

import { existsSync } from "node:fs";
import path from "node:path";

const prod = process.argv.includes("--prod");
const envFile = path.join(import.meta.dirname, "..", prod ? ".env.production.local" : ".env.local");
if (!existsSync(envFile)) throw new Error(`${path.basename(envFile)} is missing.`);
process.loadEnvFile(envFile);

// Imported after the env is loaded; db.ts reads it when first used.
const { getWeekScores } = await import("../src/lib/espn");
const { withTotals } = await import("../src/lib/totals");

const current = await getWeekScores();
const through = current.currentWeek ?? current.weeks;
console.log(`Filling over/unders for weeks 1–${through} in the ${prod ? "hosted" : "local"} database…`);

let withLine = 0;
let games = 0;
for (let week = 1; week <= through; week++) {
  const scores = await withTotals(await getWeekScores(week));
  if (scores.totalsProblem) throw new Error(`Week ${week}: ${scores.totalsProblem}`);
  const found = scores.games.filter((g) => g.overUnder !== null).length;
  withLine += found;
  games += scores.games.length;
  console.log(`  Week ${week}: ${found} of ${scores.games.length} games have a line`);
}
console.log(`Done: ${withLine} of ${games} games have an over/under.`);
