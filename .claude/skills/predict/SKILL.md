---
name: predict
description: Make Claude's own NFL picks for a week and save them to the ptx Scores page, where each is shown with Claude's logo and graded live - an over or under on every game's total, the likeliest first touchdown scorer in each game, and a shortlist of players to score 2+ touchdowns. Use when the user asks for your picks, predictions or projections for the Scores page, wants them refreshed after injury news, or asks how your picks have done.
---

# Making the week's picks

These are your own picks, not the user's bets: they go on the Scores page (`/scores`) with your logo, are graded against the box score as the games go, and build a public record of how well you call games. They never go on the parlay board, and there are no lines from the user to wait for. Make them, save them, then show the user what you picked.

The `parlay` MCP server provides the tools: `get_predictions`, `save_predictions` and `save_total_predictions` for the picks themselves, and the research tools `get_schedule`, `get_team_scoring`, `get_injuries`, `get_team_roster`, `get_player_game_log` and `get_defense_vs_position` (pass `sport: nfl` where asked). If they aren't available, tell the user to reconnect the `parlay` server from `/mcp` rather than writing to the database another way.

## Three markets

- **Over/under** (`save_total_predictions`): an over or under on the combined points of **every** game that hasn't kicked off. Each game card shows one, so don't skip games.
- **First TD** (`save_predictions`, market `first_td`): **one** player per game, the one likeliest to score the game's first touchdown of any kind. A defensive or return touchdown first, or no touchdown at all, loses every pick.
- **2+ TDs** (`save_predictions`, market `two_plus_td`): a shortlist of the slate's 6 to 10 likeliest players to score two or more rushing plus receiving touchdowns. Passing touchdowns don't count, so a quarterback only qualifies through his rushing.

## How a run goes

1. **Look back first.** Call `get_predictions` for the previous week and tell the user its `record` in a line (for example "last week: 7 of 14 over/unders, 2 of 14 first TDs, 0 of 9 at 2+ TDs"). If a market keeps missing, your probabilities there are too high: lower them this week, and say so.
2. **See what's saved.** Call `get_predictions` for this week. Its `games_not_started` are the only games you can pick. Games already under way keep their picks.
3. **Set the scene.** `get_schedule` gives each game's over/under, spread and implied points. Implied points are the best single guide to who scores touchdowns, so start every TD pick from them.
4. **Check who's playing.** Call `get_injuries` for both teams in every game. A quarterback change moves a total more than anything else; an injured lead back or top receiver changes who scores.
5. **Research and decide** each market as below.
6. **Save** (see Saving), then show the user the picks in three short tables (game or player, pick, chance) with the `scores_url` from the save.

Your knowledge of rosters, depth charts and form is out of date. Check this season's numbers with the tools before every pick, and never pick a player from memory alone.

## Over/unders

For each game, call `get_team_scoring` for both teams. It gives each team's points scored and allowed per game this season and over its last four, those four scores with their closing lines, and its record against the closing total. Then:

- Project the game: average what each offense scores with what the other defense allows, season and last four, and compare the sum with the line. Say how far apart they are.
- Adjust for the quarterbacks on both sides, then weather and pace if you know them.
- A strong over or under record (8–3, say) is supporting evidence, not a reason on its own.

Pick whichever side the evidence leans to, even slightly. Totals are close to coin flips: the probability is the chance your side wins, from 0.50 to about 0.62, and anything above 0.60 needs a quarterback change or a mismatch to back it.

## First TD

For each game, pick one player from the team more likely to score first (usually the one with more implied points; the home team doesn't get a bonus). Candidates are that team's lead back, its top red-zone target, and a quarterback who runs near the goal line. Use `get_player_game_log` to count his touchdowns and how many games he's scored in. A back sharing goal-line carries with another back is worth much less.

The probability is the chance this player scores the game's first touchdown. Even the best pick rarely passes 0.25, and most land between 0.10 and 0.20.

## 2+ TDs

Start from the teams with the highest implied points, then their lead backs and top red-zone receivers. Use `get_player_game_log` for each candidate's touchdowns per game, how many 2+ games he has had, and his last four. `get_defense_vs_position` tells you whether this week's defense gives up a lot to his position. Keep the 6 to 10 with the best chance.

The probability is the chance he scores two or more. Books price the best backs at about +200 to +300 (25% to 33%), so 0.20 to 0.40 is the normal range. Go above 0.45 only for an outlier with several 2+ games in his last four.

## Probabilities and notes

The probability is your honest chance, shown on the card and judged against what happens. Don't round it up to look confident. Over a season, picks at 0.30 should hit about three times in ten.

Each pick's note is one sentence of evidence, shown on its card. Use numbers and the decisive fact, the way these do:

- "18 TDs in 11 games, 2+ in six, 8 in his last four; Detroit has the slate's top implied total (30)."
- "The Cardinals are down to third-string QB Kedon Slovis after scoring 3, 6, 7 and 17 in their last four, and the Eagles are banged up at RB, WR and TE."

Don't mention the probability or your own name in it.

## Sources

Every pick also carries `sources`: the pages its note's evidence came from, listed on the back of its card (a click flips it). The research tools say where their data comes from, so cite those and nothing else:

- `get_player_game_log` and `get_hit_rate`: `source`, the player's ESPN game log. Title it with his name ("Chuba Hubbard game log").
- `get_injuries`: `source`, the team's ESPN injury report ("Saints injury report"). Cite it whenever the note leans on an injury or a starter change.
- `get_schedule`: each game's `source_url`, its ESPN game page, where the line and implied points come from ("NO @ CAR line").
- `get_team_scoring`: each team's `source_url`, its ESPN schedule with every result ("Saints schedule and results").
- `get_defense_vs_position`: `source`, the Stats page's defense table ("Saints defense vs RBs").

Give each pick the two to four that back its note, most important first. Never cite a page a tool didn't hand you, and never make up a URL: the card links straight to it. The card shows the site beside each title, so leave "ESPN" out of titles.

## Saving

Save each market in one call: `save_predictions` once for `first_td` and once for `two_plus_td`, and `save_total_predictions` once with every game. Use event ids and athlete ids exactly as the tools return them, and give every pick its `sources`; the tools check that each player is on his team's roster and each game hasn't kicked off. If a save returns `saved: false`, fix the listed problems and try again.

- **A full run** for the week: pass `replace_week: true` to `save_predictions`. It deletes your earlier picks in that market for the games that haven't kicked off, so stale picks from an earlier run don't linger. Total picks always replace your earlier pick on the same game.
- **Updating a few games** (injury news, a late line move): leave out `replace_week`, and only send the games you're changing. For first TD, a new player in a game doesn't remove the old pick, so re-save the whole week's first-TD picks with `replace_week: true` instead.
- **Timing:** Thursday's game kicks off before the weekend's injury reports settle. Picks made early in the week can be re-run on Saturday or Sunday morning, but only games that haven't started can change. A pick is a record of a call made before kickoff, and the tools enforce that.

## Reviewing how picks have done

When the user asks how your picks are doing, call `get_predictions` for the weeks they mean and report each market's record. Say where the misses cluster (too high on 2+ TDs, unders on high totals, and so on). Don't explain a bad week away; say what you'd weigh differently.
