import "server-only";

import { listDraftPicks, listDraftVerdicts, listLeagues, type DraftVerdict } from "./db";
import { headshotUrl, playerUrl } from "./espn";

export type DraftPlayer = {
  /** ESPN's id, or dst-<team> for a team defense. */
  athleteId: string;
  name: string;
  position: string | null;
  team: string;
  teamLogo: string;
  headshot: string | null;
  espnUrl: string | null;
  maybe: boolean;
  notes: string | null;
};

export type DraftedPick = {
  round: number;
  pick: number;
  /** ESPN's id, or dst-<team> for a team defense. */
  athleteId: string;
  name: string;
  position: string | null;
  team: string;
  teamLogo: string;
  headshot: string | null;
  espnUrl: string | null;
  /** The user's verdict on drafting him the season after, if any. */
  nextVerdict: DraftVerdict | null;
};

export type DraftedTeam = {
  leagueId: string;
  league: string;
  teamName: string;
  picks: DraftedPick[];
};

export type DraftSeason = {
  season: number;
  redraft: DraftPlayer[];
  doNotDraft: DraftPlayer[];
  /** The team the user drafted in each league, once the season's drafts are done. */
  draftedTeams: DraftedTeam[];
};

export type DraftPrep = {
  /** Every season with a player to redraft or avoid, or a drafted team, newest first. */
  seasons: DraftSeason[];
  fetchedAt: string;
};

const teamLogo = (abbr: string) => `/team-logos/nfl/${abbr.toLowerCase()}.png`;
const DEFENSE = /^dst-/;

/** What a verdict and a drafted pick both show of a player; a team defense has no photo or ESPN page. */
function describe(row: { athlete_id: string | null; player_name: string; team_abbr: string; player_position: string | null }) {
  const athleteId = row.athlete_id ?? `dst-${row.team_abbr}`;
  const isPlayer = !DEFENSE.test(athleteId);
  return {
    athleteId,
    name: row.player_name,
    position: row.player_position === "PK" ? "K" : row.player_position,
    team: row.team_abbr,
    teamLogo: teamLogo(row.team_abbr),
    headshot: isPlayer ? headshotUrl(athleteId, "nfl") : null,
    espnUrl: isPlayer ? playerUrl(athleteId, "nfl") : null,
  };
}

/** Each season's draft: who to redraft or avoid going in, and the teams that came out of it. */
export async function getDraftPrep(): Promise<DraftPrep> {
  const [verdicts, picks, leagues] = await Promise.all([listDraftVerdicts(), listDraftPicks(), listLeagues()]);
  const verdictOn = new Map(verdicts.map((v) => [`${v.season}:${v.athlete_id}`, v.verdict]));
  const seasons = [...new Set([...verdicts, ...picks].map((r) => r.season))].sort((a, b) => b - a);

  return {
    seasons: seasons.map((season) => {
      const players = (verdict: DraftVerdict): DraftPlayer[] =>
        verdicts
          .filter((v) => v.season === season && v.verdict === verdict)
          .map((v) => ({ ...describe(v), maybe: v.maybe, notes: v.notes }));
      return {
        season,
        redraft: players("redraft"),
        doNotDraft: players("avoid"),
        draftedTeams: leagues
          .map((league) => ({
            leagueId: league.id,
            league: league.name,
            teamName: league.team_name,
            picks: picks
              .filter((p) => p.season === season && p.league_id === league.id)
              .map((p) => {
                const player = describe(p);
                return { round: p.round, pick: p.pick, ...player, nextVerdict: verdictOn.get(`${season + 1}:${player.athleteId}`) ?? null };
              }),
          }))
          .filter((team) => team.picks.length > 0),
      };
    }),
    fetchedAt: new Date().toISOString(),
  };
}
