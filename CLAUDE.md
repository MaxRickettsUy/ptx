# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

ptx tracks NFL and NBA player-prop parlays. Slips are built conversationally in Claude Code via the `/parlay` skill (`.claude/skills/parlay/`) and the `parlay` MCP server, saved to Supabase, and shown on a Next.js board that grades every leg live against ESPN's box score. Scores (`/scores`) shows one NFL week's games at a time as a grid of game cards (NFL only). Stats (`/stats`) is a 3-tab parlay research page covering NBA angles (double-double & triple-double radar, hot players, tonight's matchups & defense leaks), NFL angles (TD Central for All-TE TDs, 2+ TDs and First TDs, hot players, weekly matchups and defense vs position), and personal parlay history (`My parlays`). Lineups (`/lineups`) tracks season-long fantasy football lineups, saved via the `/lineup` skill and scored live from the same box scores. The `/hedge` skill reads a saved matchup (MCP `get_matchup`) and builds prop slips against the opponent's players. The `/predict` skill makes the model's own picks for an NFL week (an over or under on every game, a first-TD scorer per game, a 2+ TD shortlist) and saves them to the Scores page with MCP `save_total_predictions` and `save_predictions`; `get_predictions` reads them back graded, and `get_team_scoring` gives each team's points for and against for judging totals. The user's player watchlist (table `watchlist`, MCP `get_watchlist` / `update_watchlist`) is where `/parlay` starts daily slips, and the blacklist (table `blacklist`, MCP `get_blacklist` / `update_blacklist`) holds players `/parlay` never proposes; a player is on one list or the other, never both (`addToList` in `db.ts`). Watchlist (`/watchlist`, `src/lib/watchlist.ts`) shows the NBA players on the watchlist with today's game, their live line and last-five averages, and the NBA blacklist below them; it's read-only, and players are added or removed through `/parlay`. Draft (`/draft`, `src/lib/draft.ts`) has a page per season (`?season=`, newest by default): who to redraft and who to avoid (table `draft_verdicts`, one per player per season, MCP `get_draft_verdicts` / `update_draft_verdicts`), which is separate from the blacklist and doesn't affect `/parlay`, and the team drafted in each league, pick by pick (table `draft_picks`; a season's drafted teams show on that season's page, with buttons that set the next season's verdict on each pick, MCP `get_drafted_teams` / `save_drafted_team`).

## Commands

```bash
supabase start               # local Postgres via Docker; applies supabase/migrations
pnpm db:pull                 # reset local DB and copy prod's data into it (scripts/db-pull.sh)
pnpm totals:backfill [--prod] # store closing over/unders and spreads for every past game (local, or hosted with --prod)
pnpm stats:backfill [--prod]  # seed finished NFL & NBA game caches used by /stats (local, or hosted with --prod)
pnpm dev                     # http://localhost:3000
pnpm lint                    # eslint
npx tsc --noEmit             # typecheck (no separate script)
pnpm build
supabase gen types typescript --local > src/lib/database.types.ts   # after any schema change
```

There is no test suite. Verify changes with `tsc` + `lint`, by hitting the API routes with `curl`, and by loading the page. With `pnpm dev` running, the Next dev server reports build/runtime errors at `POST /_next/mcp` (tool `get_errors`).

Env lives in `.env.local` (from `.env.example`): `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (the "Secret" key from `supabase status`).

## Hosting

Production runs on Vercel (auto-deploys from `main`) against a hosted Supabase project; apply migrations there with `supabase db push --remote` (since Supabase CLI v3, a bare `db push` targets the local database). Vercel needs `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `SITE_PASSWORD`. The site is public to read: `src/proxy.ts` (Next 16's renamed middleware) asks for that one password (HTTP Basic Auth, any username) only on API requests that change something, i.e. anything but GET/HEAD/OPTIONS, except the `POST /api/scores` and `/api/stats` cache refreshes. It does nothing when `SITE_PASSWORD` is unset locally, and on Vercel (`VERCEL` set) a missing password refuses edits with a 503. The MCP server always runs locally and loads `.env.production.local` (hosted Supabase, plus `PTX_URL` for the board address in the links its tools return) when that file exists, else `.env.local`. So Claude Code writes to the hosted database while `pnpm dev` keeps using the local one.

## Git

Commit straight to `main` and push; don't create feature branches or PRs.

## Architecture

**Data flows one way: ESPN → `src/lib` → API routes → client components that poll.** Every page is a client component (`src/components/{board,scores,stats,lineups,draft,watchlist}.tsx`) that fetches its `/api/*` route and polls (15s while a game is live, 60s otherwise; stats every 5 min). `next.config.ts` has `cacheComponents: true`, so pages that read `useSearchParams` are wrapped in `<Suspense>`.

- `src/lib/espn.ts` is the **only** file that knows ESPN's undocumented response shapes; swapping stats providers means replacing it. Every call takes a `Sport` (`nfl` | `nba`); each leg stores its sport in `legs.sport`, so one slip can mix leagues. The NFL slate is a week, the NBA's a day. It has an in-memory TTL cache (`cached()`), so data is per server process. Scoreboards are cached by week and TTL; `forgetScoreboards()` clears them and backs the `POST /api/scores` and `POST /api/stats` refresh endpoints.
- Quarter-by-quarter player stats aren't in the box score. `quarterStatsFromPlays` rebuilds them from play-by-play text, and `board.ts` refuses to settle a quarter leg whose quarters don't sum to the official box-score total. That parser is NFL-only, so `save_parlay` limits NBA legs to `period: game`.
- `src/lib/stats.ts` is the registry of sports (`SPORTS`), trackable markets (`STATS`, each tagged with its sport) and periods (`PERIODS`). Adding a market there makes it available to both the MCP `save_parlay` tool and the board. `monotonic: false` (yardage) means the leg can only settle at the final whistle.
- `src/lib/grade.ts` holds the pure leg/parlay status rules.
- `src/lib/board.ts` joins saved legs with live stats. **It also settles on read:** when a game is final, `getBoard()` writes leg and parlay results back to the database as a side effect of `GET /api/board`. A leg can be voided (`legs.voided_at`, from the board's leg rows via `PATCH /api/legs/[id]` or MCP `update_leg`): it keeps its own result but counts as `void`, which `gradeParlay` drops, and voiding or restoring clears the slip's stored result so it's graded again.
- `src/lib/demo.ts`: any leg whose `event_id` starts with `demo-` is graded against a simulated, always-live game on a one-hour loop, for trying the board when no real game is on.
- Team logos live in `public/team-logos/{nfl,nba}/` (the leagues share abbreviations) and are downloaded by `pnpm logos`.
- `src/lib/fantasy.ts` holds the lineup slots, scoring presets (`standard`, `half_ppr`, `ppr`) and the pure points rules. Each lineup belongs to a row in `leagues` (a user-chosen name, unique ignoring case, plus the team name and scoring), one lineup per league per week; the page filters by `?league=<id>`. `src/lib/lineups.ts` is the lineups page's `board.ts`: it scores saved lineups against live box scores and **also settles on read**, writing each player's final points and stat line once their game is final, then the lineup's totals and result. D/ST lines come from team totals in `espn.ts` (`GameStats.defenses`). It isn't marked `server-only` because the MCP server's `get_matchup` calls `getLineups()` too.
- `src/lib/nfl-angles.ts`, `src/lib/nba-angles.ts`, `src/lib/parlay-stats.ts`: back the 3-tab Stats page (`/api/stats/{nfl,nba,parlays}`). Finished NFL games cache once to `nfl_game_facts` / `nfl_player_games` and finished NBA games cache once to `nba_games` / `nba_player_games` (write-on-read, or pre-seeded via `pnpm stats:backfill`). `nfl_game_facts.season` keeps seasons apart: filter by it before using `week`. `src/lib/backup-first-tds.ts` works out from those rows, on read, which first TDs were scored by a backup RB or TE (a teammate at his position who also played averaged more touches over his last four games), tallied by season. `src/lib/season.ts` supplies regular-season final game lists.
- `src/lib/defense.ts` reports what each defense gives up to opposing QBs, RBs, WRs and TEs per game (season and last four, ranked 1 = softest), for the Stats page (`GET /api/defense`) and MCP `get_defense_vs_position`. It **writes on read** to `defense_allowed`: each final game's box score is read once, every player bucketed by his roster position (`getNflPositions`, falling back to `getAthletePosition`, since box scores carry none), and stored. `src/lib/defense-ranks.ts` holds its pure half (positions, types, `RANKED_BY`) so the client table can import it without pulling in `db.ts`.
- `src/lib/totals.ts` gives each game on the Scores page its over/under and spread (DraftKings via ESPN) and **writes on read** to `game_totals`: before kickoff it keeps the scoreboard's current lines; once a game starts it stores the closing lines from ESPN's odds feed (`getClosingLine`) and never refetches them, since the scoreboard drops lines after the game. The spread is the home team's (negative when favoured); `impliedPoints` in `src/lib/odds.ts` splits the total by it into each team's implied points, shown on the cards before kickoff and returned by MCP `get_schedule` for NFL weeks. It also grades the `total_predictions` table (a model's over or under pick on each game, against the line it picked at), shown on the game cards with the model's logo and saved by MCP `save_total_predictions`. Every pick in both tables carries `sources` (jsonb, `[{title, url}]`, the pages the research tools report as `source` / `source_url`), listed on the back of its card; a click flips any card that has a pick.
- `src/lib/scorers.ts` reads each started game's box score for the Scores page's player sections (so far: every player with a rushing or receiving TD, most first). Finished games' box scores are cached for an hour. It also finds each game's first touchdown scorer for the game cards (`getFirstTouchdown`, the same lookup the first-TD market uses), and grades the `predictions` table (a model's player picks: market `two_plus_td` for 2+ TDs, `first_td` for a game's first TD scorer), which the Scores page shows with the model's logo; picks are saved by MCP `save_predictions` (via `/predict`), which only takes games that haven't kicked off.
- `src/lib/hit-rate.ts` backs MCP `get_hit_rate`: how often a full-game prop would have hit over a player's season (last 5 and 10, home and away, vs an opponent), from his game log (`getLoggedGames` in `espn.ts`, which maps the log's own column names onto a stat line).
- `src/lib/db.ts` uses the Supabase **secret key** (bypasses RLS; tables have RLS on with no policies). It's shared by the Next server and the MCP server; never import it into a client component.

**MCP server (`mcp/server.mts`)**, registered in `.mcp.json` and run with `tsx`, imports `src/lib/*` directly and loads `.env.local` itself. It talks over stdio, so **nothing it imports may write to stdout**. Prop lines always come from the user; there's no odds feed for props.

## UI conventions

- Components are shadcn/ui, **Base UI variant** (`src/components/ui`, add with `pnpm dlx shadcn@latest add <name>`). Composition uses the `render` prop (e.g. `render={<Link href=… />}`), not `asChild`.
- Use the `type-*` text utilities from `src/app/globals.css` (`type-hero`, `type-caption`, `type-fine`, …) rather than adding `text-*` theme tokens: the class merger drops unknown `text-*` names when a text colour is also present. Hit/miss colours are `text-hit` / `bg-miss` etc.
- The app is dark-only (`className="dark"` on `<html>`).
- Each page builds its own `<Sidebar>` but shares `PanelHeader` and `SectionNav` from `src/components/section-nav.tsx`. Add new top-level pages to `SECTIONS` there. The panel open/closed state is one localStorage flag shared across pages.

## Known limits (by design)

- An inactive player shows 0, so an over grades as missed; sportsbooks usually void those legs, so void it on the board by hand. A voided leg doesn't change the slip's payout, since the board has no per-leg odds; correct the payout in the slip's stake editor.
- The `/parlay` conversation isn't stored; only the slip's note is.
