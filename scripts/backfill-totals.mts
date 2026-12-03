// Stores the closing over/under and spread for every regular-season game played so far, plus the
// current lines for games yet to start, so the Scores page has lines for past weeks without waiting
// for someone to open each one. Safe to re-run: games already closed with a spread are skipped.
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
console.log(`Filling over/unders and spreads for weeks 1–${through} in the ${prod ? "hosted" : "local"} database…`);

let withLine = 0;
let games = 0;
for (let week = 1; week <= through; week++) {
  const scores = await withTotals(await getWeekScores(week));
  if (scores.totalsProblem) throw new Error(`Week ${week}: ${scores.totalsProblem}`);
  const found = scores.games.filter((g) => g.overUnder !== null && g.spread !== null).length;
  withLine += found;
  games += scores.games.length;
  console.log(`  Week ${week}: ${found} of ${scores.games.length} games have both lines`);
}
console.log(`Done: ${withLine} of ${games} games have an over/under and spread.`);
