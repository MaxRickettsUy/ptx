"use client";

import { useState } from "react";
import { DefenseTable } from "@/components/defense-table";
import { PlayerLink } from "@/components/player-link";
import { PersonalRecordBadge, PinTargetButton, PlayerListButtons } from "@/components/quick-actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { BackupFirstTdReport, BackupPosition } from "@/lib/backup-first-tds";
import type { TargetRow } from "@/lib/db";
import type { NflAnglesReport, TdStackCandidate } from "@/lib/nfl-angles";
import type { PersonalEdgeLookup } from "@/lib/parlay-stats";
import { cn } from "@/lib/utils";

export type NflAnglesViewData = NflAnglesReport & {
  personalEdges?: PersonalEdgeLookup;
  targets?: TargetRow[];
  watchlistIds?: string[];
  blacklistIds?: string[];
};

const pct = (n: number) => `${Math.round(n * 100)}%`;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

function rankTone(rank: number | null, total = 32) {
  if (!rank) return "text-muted-foreground";
  if (rank <= 8) return "text-hit";
  if (rank > total - 8) return "text-miss";
  return "text-muted-foreground";
}

function injuryBadge(status: string | undefined) {
  if (!status) return null;
  const s = status.trim().toLowerCase();
  if (!s || s === "active" || s === "healthy") return null;
  const severe = s.includes("out") || s.includes("doubt") || s.includes("ir");
  return (
    <Badge
      variant="outline"
      className={cn(
        "px-1.5 py-0 type-fine font-normal",
        severe ? "border-miss/40 text-miss" : "border-amber-500/40 text-amber-400",
      )}
    >
      {status}
    </Badge>
  );
}

function formatSpread(spread: number | null): string {
  if (spread === null) return "–";
  if (spread === 0) return "PK";
  return spread > 0 ? `+${spread}` : `${spread}`;
}

const perGame = (n: number) => n.toFixed(1);

/** First touchdowns by backups at one position: a tally per season, then each one in the newest. */
function BackupFirstTds({ report, position }: { report: BackupFirstTdReport; position: BackupPosition }) {
  const scorers = report.scorers.filter((s) => s.position === position);
  const counts = new Map<string, number>();
  for (const s of scorers) counts.set(s.athleteId, (counts.get(s.athleteId) ?? 0) + 1);
  return (
    <div className="overflow-x-auto rounded-xl border">
      <div className="border-b bg-card px-4 py-2.5">
        <h3 className="type-caption font-semibold">First TDs by backup {position}s</h3>
        <p className="mt-0.5 type-fine text-muted-foreground">
          A teammate at his position in that game had averaged more {position === "RB" ? "carries + targets" : "targets"} over
          his last four.
        </p>
      </div>
      <dl className="divide-y border-b">
        {report.seasons.map((s) => (
          <div key={s.season} className="flex items-baseline gap-x-4 px-4 py-2.5 type-caption tabular-nums">
            <dt className="font-semibold">{s.season}</dt>
            <dd className="text-muted-foreground">
              <span className="font-semibold text-foreground">
                {s[position].backups} of {s.games} games ({pct(s[position].backups / Math.max(1, s.games))})
              </span>
              , out of {s[position].all} first TDs by {position}s
              {s[position].perWeek !== null && (
                <>
                  {" · "}
                  <span className="font-semibold text-foreground">{perGame(s[position].perWeek)} a week</span> on average
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {scorers.length > 0 && (
        <table className="w-full type-caption tabular-nums">
          <thead className="border-b bg-card/60 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-normal">Wk</th>
              <th className="px-3 py-2 text-left font-normal">Player</th>
              <th className="px-3 py-2 text-right font-normal">{position === "RB" ? "Touches/g" : "Targets/g"}</th>
              <th className="px-3 py-2 text-left font-normal">Behind</th>
            </tr>
          </thead>
          <tbody>
            {scorers.map((p) => (
              <tr key={p.eventId} className="even:bg-card hover:bg-muted/40">
                <td className="px-3 py-2 text-muted-foreground">{p.week}</td>
                <td className="px-3 py-2">
                  <span className="font-semibold">{p.name}</span>
                  {counts.get(p.athleteId)! > 1 && (
                    <span className="ml-1.5 type-fine font-semibold whitespace-nowrap text-hit" title="First TDs as a backup this season">
                      ×{counts.get(p.athleteId)}
                    </span>
                  )}
                  <span className="block type-fine text-muted-foreground">
                    {p.team} vs {p.opponent}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">{p.usage === null ? "–" : perGame(p.usage)}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {p.lead.name}
                  <span className="block type-fine">
                    {perGame(p.lead.usage)}
                    {p.fromThisGame && " (that game only)"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

type TdMode = "stack3" | "shootout2x2" | "te" | "multi" | "first";

export function NflStatsView({
  data,
  onTargetAdded,
  onTargetRemoved,
}: {
  data: NflAnglesViewData;
  onTargetAdded?: (target: TargetRow) => void;
  onTargetRemoved?: (id: string | null) => void;
}) {
  const [tdMode, setTdMode] = useState<TdMode>("stack3");
  const edges = data.personalEdges?.players ?? {};
  const tdMarketEdge = data.personalEdges?.markets?.["nfl:touchdowns"];
  const watchSet = new Set(data.watchlistIds ?? []);
  const blockSet = new Set(data.blacklistIds ?? []);
  const targets = data.targets ?? [];

  const findPlayerTargetId = (athleteId: string, strategy?: string) =>
    targets.find((t) => t.kind === "player" && t.athlete_id === athleteId && (!strategy || t.strategy === strategy))?.id ?? null;
  const findTeamTargetId = (team: string, strategy: string) =>
    targets.find((t) => t.kind === "team" && t.team_abbr === team && t.strategy === strategy)?.id ?? null;
  const findGameTargetId = (eventId: string, strategy: string) =>
    targets.find((t) => t.kind === "game" && t.event_id === eventId && t.strategy === strategy)?.id ?? null;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 type-caption text-muted-foreground">
        <span>
          NFL <span className="font-medium text-foreground">Week {data.week}</span> angles · built from{" "}
          <span className="tabular-nums">{data.gamesCached}</span> final games through Week {data.throughWeek}
        </span>
        {tdMarketEdge && tdMarketEdge.legs > 0 && (
          <span className="type-fine tabular-nums">
            Your anytime TD legs:{" "}
            <span className={cn("font-semibold", tdMarketEdge.hitRate >= 0.5 ? "text-hit" : "text-miss")}>
              {tdMarketEdge.hits}/{tdMarketEdge.legs} ({pct(tdMarketEdge.hitRate)})
            </span>
          </span>
        )}
      </div>

      {/* 1. TD Central */}
      <section aria-labelledby="nfl-td-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="nfl-td-heading" className="font-heading type-tagline font-semibold">
              TD central
            </h2>
            <p className="mt-1 max-w-2xl type-caption text-muted-foreground">
              {tdMode === "stack3" &&
                "For 'same team, 3 anytime TDs': offenses that spread touchdowns across 3+ distinct scorers, ranked with implied points and opponent 3+ allowed rate."}
              {tdMode === "shootout2x2" &&
                "For 'same game, 2 TDs each team': high-total, tight-spread matchups where both sides regularly produce 2+ distinct TD scorers."}
              {tdMode === "te" &&
                "This week's best tight end touchdown matchups—combining defenses bleeding TE TDs with each TE's scoring rate and L4 targets."}
              {tdMode === "multi" &&
                "Players playing this week with proven 2+ TD ceilings, recent TD streaks, and soft red-zone matchups."}
              {tdMode === "first" &&
                "Fast-starting teams that score the game's first TD most often and players who already have multiple first-TD cashes."}
            </p>
          </div>
          <div
            role="group"
            aria-label="TD angle"
            className="flex flex-wrap items-center gap-1 rounded-2xl border bg-card p-1 type-fine sm:rounded-full sm:type-caption"
          >
            {(
              [
                ["stack3", "3-Scorer Teams", "Teams likely to have 3 different touchdown scorers"],
                ["shootout2x2", "2+2 Shootouts", "Games where both teams could score 2 or more touchdowns"],
                ["te", "All-TE TDs", "Best tight end touchdown matchups"],
                ["multi", "2+ / Multi-TD", "Players who could score 2 or more touchdowns"],
                ["first", "First TD", "Who scores a game's first touchdown most often"],
              ] as const
            ).map(([key, label, hint]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tdMode === key}
                onClick={() => setTdMode(key)}
                title={hint}
                className={cn(
                  "cursor-pointer rounded-full px-2.5 py-1 transition-colors sm:px-3",
                  tdMode === key ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Same-team, 3 anytime TDs */}
        {tdMode === "stack3" && (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {(data.threeScorerTeams ?? []).map((t) => (
              <article key={t.team} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/team-logos/nfl/${t.team.toLowerCase()}.png`}
                      alt=""
                      width={32}
                      height={32}
                      onError={(e) => (e.currentTarget.hidden = true)}
                      className="size-8 shrink-0 object-contain"
                    />
                    <div>
                      <h3 className="font-heading type-tagline font-semibold">
                        {t.team}{" "}
                        <span className="font-sans type-caption font-normal text-muted-foreground">vs {t.opponent}</span>
                      </h3>
                      <p className="type-fine text-muted-foreground tabular-nums">
                        {t.impliedPts !== null ? `Implied ${t.impliedPts} pts` : t.gameLabel}
                        {t.overUnder !== null && ` · O/U ${t.overUnder}`}
                        {t.spread !== null && ` · ${t.team} ${formatSpread(t.spread)}`}
                      </p>
                    </div>
                  </div>
                  <PinTargetButton
                    targetId={findTeamTargetId(t.team, "same_team_3_td")}
                    onPinned={onTargetAdded}
                    onUnpinned={onTargetRemoved}
                    label="Pin 3-TD team"
                    payload={{
                      sport: "nfl",
                      kind: "team",
                      strategy: "same_team_3_td",
                      team: t.team,
                      opponent: t.opponent,
                      eventId: t.eventId,
                      gameLabel: t.gameLabel,
                      market: "touchdowns",
                      direction: "over",
                      note: `3+ scorers in ${t.threePlusGames}/${t.games} (${pct(t.threePlusRate)}), implied ${t.impliedPts ?? "?"} pts vs ${t.opponent}`,
                    }}
                  />
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-background/60 p-2.5 type-fine tabular-nums">
                  <div>
                    <dt className="text-muted-foreground">Team 3+ scorers</dt>
                    <dd className={cn("mt-0.5 font-semibold", t.threePlusRate >= 0.4 && "text-hit")}>
                      {pct(t.threePlusRate)}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({t.threePlusGames}/{t.games} · L4: {t.l4ThreePlusGames})
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t.opponent} allows 3+</dt>
                    <dd className={cn("mt-0.5 font-semibold", t.oppThreePlusAllowedRate >= 0.35 && "text-hit")}>
                      {pct(t.oppThreePlusAllowedRate)}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({t.oppThreePlusAllowed}/{t.oppGames})
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Avg distinct / g</dt>
                    <dd className="mt-0.5 font-semibold">
                      {t.avgDistinctScorers}{" "}
                      <span className="font-normal text-muted-foreground">vs {t.oppAvgDistinctAllowed}</span>
                    </dd>
                  </div>
                </dl>

                <ul className="mt-3 divide-y border-t">
                  {t.candidates.map((c) => (
                    <StackCandidateRow
                      key={c.athleteId}
                      c={c}
                      opponent={t.opponent}
                      eventId={t.eventId}
                      gameLabel={t.gameLabel}
                      strategy="same_team_3_td"
                      record={edges[`nfl:${c.athleteId}`]}
                      targetId={findPlayerTargetId(c.athleteId, "same_team_3_td")}
                      onTargetAdded={onTargetAdded}
                      onTargetRemoved={onTargetRemoved}
                      onWatchlist={watchSet.has(c.athleteId)}
                      onBlacklist={blockSet.has(c.athleteId)}
                    />
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}

        {/* Same-game, 2 TDs each team */}
        {tdMode === "shootout2x2" && (
          <div className="mt-4 grid gap-4">
            {(data.twoByTwoShootouts ?? []).map((g) => (
              <article key={g.eventId} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-heading type-tagline font-semibold">{g.label}</h3>
                    <p className="type-fine text-muted-foreground tabular-nums">
                      {g.overUnder !== null ? `O/U ${g.overUnder}` : "No line"}
                      {g.spread !== null && ` · ${g.home.abbr} ${formatSpread(g.spread)}`}
                      {g.away.impliedPts !== null &&
                        g.home.impliedPts !== null &&
                        ` · Implied ${g.away.abbr} ${g.away.impliedPts} – ${g.home.abbr} ${g.home.impliedPts}`}
                    </p>
                  </div>
                  <PinTargetButton
                    targetId={findGameTargetId(g.eventId, "same_game_2x2_td")}
                    onPinned={onTargetAdded}
                    onUnpinned={onTargetRemoved}
                    label="Pin 2+2 game"
                    payload={{
                      sport: "nfl",
                      kind: "game",
                      strategy: "same_game_2x2_td",
                      team: g.away.abbr,
                      opponent: g.home.abbr,
                      eventId: g.eventId,
                      gameLabel: g.label,
                      market: "touchdowns",
                      direction: "over",
                      note: `O/U ${g.overUnder ?? "?"}, spread ${formatSpread(g.spread)}; 2+ rates ${g.away.abbr} ${pct(g.away.twoPlusRate)} / ${g.home.abbr} ${pct(g.home.twoPlusRate)}`,
                    }}
                  />
                </div>

                <div className="mt-3 grid gap-4 lg:grid-cols-2">
                  {[
                    { side: g.away, opp: g.home.abbr },
                    { side: g.home, opp: g.away.abbr },
                  ].map(({ side, opp }) => (
                    <div key={side.abbr} className="rounded-lg border bg-background/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/team-logos/nfl/${side.abbr.toLowerCase()}.png`}
                            alt=""
                            width={22}
                            height={22}
                            onError={(e) => (e.currentTarget.hidden = true)}
                            className="size-5.5 object-contain"
                          />
                          <span className="type-caption font-semibold">{side.abbr}</span>
                          {side.impliedPts !== null && (
                            <span className="type-fine text-muted-foreground tabular-nums">({side.impliedPts} imp)</span>
                          )}
                        </div>
                        <span className="type-fine text-muted-foreground tabular-nums">
                          2+ TDs:{" "}
                          <span className={cn("font-semibold", side.twoPlusRate >= 0.6 && "text-hit")}>
                            {pct(side.twoPlusRate)}
                          </span>{" "}
                          · {opp} allows 2+:{" "}
                          <span className={cn("font-semibold", side.oppTwoPlusAllowedRate >= 0.6 && "text-hit")}>
                            {pct(side.oppTwoPlusAllowedRate)}
                          </span>
                        </span>
                      </div>

                      <ul className="mt-2 divide-y border-t">
                        {side.candidates.map((c) => (
                          <StackCandidateRow
                            key={c.athleteId}
                            c={c}
                            opponent={opp}
                            eventId={g.eventId}
                            gameLabel={g.label}
                            strategy="same_game_2x2_td"
                            record={edges[`nfl:${c.athleteId}`]}
                            targetId={findPlayerTargetId(c.athleteId, "same_game_2x2_td")}
                            onTargetAdded={onTargetAdded}
                            onTargetRemoved={onTargetRemoved}
                            onWatchlist={watchSet.has(c.athleteId)}
                            onBlacklist={blockSet.has(c.athleteId)}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}

        {/* All-TE TD View */}
        {tdMode === "te" && (
          <div className="mt-4 space-y-6">
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full type-caption tabular-nums">
                <thead className="border-b bg-card text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-normal">Tight end</th>
                    <th className="px-3 py-2 text-left font-normal">Week {data.week}</th>
                    <th className="px-3 py-2 text-right font-normal">TDs</th>
                    <th className="px-3 py-2 text-right font-normal">L4 TDs</th>
                    <th className="px-3 py-2 text-right font-normal">TD Game %</th>
                    <th className="px-3 py-2 text-right font-normal">Tgt/g (L4)</th>
                    <th className="px-3 py-2 text-right font-normal">Opp TE TD/g</th>
                    <th className="px-3 py-2 text-right font-normal">Imp pts</th>
                    <th className="px-3 py-2 text-right font-normal">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.teTdBoard.targets.map((t) => (
                    <tr key={t.athleteId} className="even:bg-card hover:bg-muted/40">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <Avatar size="sm" className="bg-muted">
                            {t.headshot && <AvatarImage src={t.headshot} alt="" />}
                            <AvatarFallback className="font-semibold">{initials(t.name)}</AvatarFallback>
                          </Avatar>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">
                              <PlayerLink href={t.espnUrl}>{t.name}</PlayerLink>
                            </span>
                            <span className="type-fine text-muted-foreground">{t.team}</span>
                            {injuryBadge(t.injury?.status)}
                            <PersonalRecordBadge record={edges[`nfl:${t.athleteId}`]} />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        vs <span className="font-medium">{t.opponent}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">{t.tds}</td>
                      <td className={cn("px-3 py-2.5 text-right font-medium", t.l4Tds >= 2 ? "text-hit" : "text-muted-foreground")}>
                        {t.l4Tds}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {pct(t.tdRate)} <span className="text-muted-foreground">({t.tdGames}/{t.games})</span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {t.targetsPerGame} <span className="text-muted-foreground">({t.l4TargetsPerGame})</span>
                      </td>
                      <td className={cn("px-3 py-2.5 text-right font-medium", rankTone(t.oppTeTdRank))}>
                        {t.oppTeTdPerGame !== null ? `${t.oppTeTdPerGame} (#${t.oppTeTdRank})` : "–"}
                      </td>
                      <td className="px-3 py-2.5 text-right">{t.impliedPts ?? "–"}</td>
                      <td className="px-3 py-2.5 text-right">
                        <PinTargetButton
                          compact
                          targetId={findPlayerTargetId(t.athleteId, "te_td")}
                          onPinned={onTargetAdded}
                          onUnpinned={onTargetRemoved}
                          payload={{
                            sport: "nfl",
                            kind: "player",
                            strategy: "te_td",
                            athleteId: t.athleteId,
                            playerName: t.name,
                            team: t.team,
                            opponent: t.opponent,
                            gameLabel: t.gameLabel,
                            market: "touchdowns",
                            direction: "over",
                            note: `TE TD vs ${t.opponent} (#${t.oppTeTdRank ?? "?"} TE TD def), ${t.l4Tds} L4 TDs`,
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="mb-2 type-caption font-semibold text-muted-foreground">
                Softest defenses vs TE touchdowns (season · L4)
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {data.teTdBoard.softestDefenses.slice(0, 10).map((d) => (
                  <div key={d.defense} className="rounded-xl border bg-card px-3.5 py-2.5 type-fine tabular-nums">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        #{d.rank} {d.defense}
                      </span>
                      <span className="font-semibold text-hit">{d.teTdPerGame} TD/g</span>
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      L4: {d.teTdL4}/g · {d.teRecYdsPerGame} yds/g
                    </p>
                    {d.thisWeekOpponent && (
                      <p className="mt-1 truncate text-foreground">
                        Wk {data.week}: vs {d.thisWeekOpponent}
                        {d.oppTopTes.length > 0 && ` (${d.oppTopTes.join(", ")})`}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Multi-TD / 2+ TD Hunters */}
        {tdMode === "multi" && (
          <div className="mt-4 overflow-x-auto rounded-xl border">
            <table className="w-full type-caption tabular-nums">
              <thead className="border-b bg-card text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-normal">Player</th>
                  <th className="px-3 py-2 text-left font-normal">Matchup</th>
                  <th className="px-3 py-2 text-right font-normal">2+ TD gms</th>
                  <th className="px-3 py-2 text-right font-normal">Total TDs</th>
                  <th className="px-3 py-2 text-right font-normal">L4 TDs</th>
                  <th className="px-3 py-2 text-right font-normal">TD Game %</th>
                  <th className="px-3 py-2 text-right font-normal">Opp TD rank</th>
                  <th className="px-3 py-2 text-right font-normal">Imp pts</th>
                  <th className="px-3 py-2 text-right font-normal">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.multiTdHunters.map((p) => (
                  <tr key={p.athleteId} className="even:bg-card hover:bg-muted/40">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <Avatar size="sm" className="bg-muted">
                          {p.headshot && <AvatarImage src={p.headshot} alt="" />}
                          <AvatarFallback className="font-semibold">{initials(p.name)}</AvatarFallback>
                        </Avatar>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold">
                            <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
                          </span>
                          <span className="type-fine text-muted-foreground">
                            {p.position} · {p.team}
                          </span>
                          {injuryBadge(p.injury?.status)}
                          <PersonalRecordBadge record={edges[`nfl:${p.athleteId}`]} />
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      vs <span className="font-medium">{p.opponent}</span>
                    </td>
                    <td className={cn("px-3 py-2.5 text-right font-semibold", p.multiTdGames >= 2 && "text-hit")}>
                      {p.multiTdGames}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {p.totalTds}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({p.rushTd}r/{p.recTd}rec)
                      </span>
                    </td>
                    <td className={cn("px-3 py-2.5 text-right font-medium", p.l4Tds >= 3 ? "text-hit" : "text-muted-foreground")}>
                      {p.l4Tds}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {pct(p.tdRate)} <span className="text-muted-foreground">({p.tdGames}/{p.games})</span>
                    </td>
                    <td className={cn("px-3 py-2.5 text-right font-medium", rankTone(p.oppPosTdRank))}>
                      {p.oppPosTdRank ? `#${p.oppPosTdRank} (${p.oppPosTdPerGame}/g)` : "–"}
                    </td>
                    <td className="px-3 py-2.5 text-right">{p.impliedPts ?? "–"}</td>
                    <td className="px-3 py-2.5 text-right">
                      <PinTargetButton
                        compact
                        targetId={findPlayerTargetId(p.athleteId, "multi_td")}
                        onPinned={onTargetAdded}
                        onUnpinned={onTargetRemoved}
                        payload={{
                          sport: "nfl",
                          kind: "player",
                          strategy: "multi_td",
                          athleteId: p.athleteId,
                          playerName: p.name,
                          team: p.team,
                          opponent: p.opponent,
                          gameLabel: p.gameLabel,
                          market: "touchdowns",
                          direction: "over",
                          note: `${p.multiTdGames} multi-TD games, ${p.l4Tds} L4 TDs vs ${p.opponent}`,
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* First TD Radar */}
        {tdMode === "first" && (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border">
              <div className="border-b bg-card px-4 py-2.5">
                <h3 className="type-caption font-semibold">Fast-start teams (score game&apos;s 1st TD)</h3>
              </div>
              <table className="w-full type-caption tabular-nums">
                <thead className="border-b bg-card/60 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-normal">Team</th>
                    <th className="px-3 py-2 text-right font-normal">1st TD %</th>
                    <th className="px-3 py-2 text-left font-normal">Wk {data.week} opp</th>
                    <th className="px-3 py-2 text-right font-normal">Opp allows 1st</th>
                    <th className="px-3 py-2 text-right font-normal">Imp</th>
                  </tr>
                </thead>
                <tbody>
                  {data.firstTdRadar.teams.map((t) => (
                    <tr key={t.team} className="even:bg-card hover:bg-muted/40">
                      <td className="px-3 py-2 font-semibold">{t.team}</td>
                      <td className={cn("px-3 py-2 text-right font-semibold", t.firstTdRate >= 0.6 && "text-hit")}>
                        {pct(t.firstTdRate)}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({t.firstTdFor}/{t.games})
                        </span>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">vs {t.opponent}</td>
                      <td className={cn("px-3 py-2 text-right", t.oppFirstTdAllowedRate >= 0.55 && "font-medium text-hit")}>
                        {pct(t.oppFirstTdAllowedRate)}{" "}
                        <span className="text-muted-foreground">
                          ({t.oppFirstTdAllowed}/{t.oppGames})
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">{t.impliedPts ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border">
              <div className="border-b bg-card px-4 py-2.5">
                <h3 className="type-caption font-semibold">Proven 1st-TD scorers playing Week {data.week}</h3>
              </div>
              <table className="w-full type-caption tabular-nums">
                <thead className="border-b bg-card/60 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-normal">Player</th>
                    <th className="px-3 py-2 text-right font-normal">1st TDs</th>
                    <th className="px-3 py-2 text-right font-normal">Total TDs</th>
                    <th className="px-3 py-2 text-left font-normal">Matchup</th>
                    <th className="px-3 py-2 text-right font-normal">Pin</th>
                  </tr>
                </thead>
                <tbody>
                  {data.firstTdRadar.players.map((p) => (
                    <tr key={p.athleteId} className="even:bg-card hover:bg-muted/40">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Avatar size="sm" className="bg-muted">
                            {p.headshot && <AvatarImage src={p.headshot} alt="" />}
                            <AvatarFallback className="font-semibold">{initials(p.name)}</AvatarFallback>
                          </Avatar>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">
                              <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
                            </span>
                            <span className="type-fine text-muted-foreground">
                              {p.position} · {p.team}
                            </span>
                            {injuryBadge(p.injury?.status)}
                            <PersonalRecordBadge record={edges[`nfl:${p.athleteId}`]} />
                          </div>
                        </div>
                      </td>
                      <td className={cn("px-3 py-2 text-right font-semibold", p.firstTds >= 2 && "text-hit")}>{p.firstTds}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{p.totalTds}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">vs {p.opponent}</td>
                      <td className="px-3 py-2 text-right">
                        <PinTargetButton
                          compact
                          targetId={findPlayerTargetId(p.athleteId, "first_td")}
                          onPinned={onTargetAdded}
                          onUnpinned={onTargetRemoved}
                          payload={{
                            sport: "nfl",
                            kind: "player",
                            strategy: "first_td",
                            athleteId: p.athleteId,
                            playerName: p.name,
                            team: p.team,
                            opponent: p.opponent,
                            gameLabel: p.gameLabel,
                            market: "first_touchdown",
                            direction: "over",
                            note: `${p.firstTds} first TDs this season vs ${p.opponent}`,
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <BackupFirstTds report={data.firstTdRadar.backups} position="RB" />
            <BackupFirstTds report={data.firstTdRadar.backups} position="TE" />
          </div>
        )}
      </section>

      {/* 2. Hot NFL Players */}
      <section aria-labelledby="nfl-hot-heading">
        <h2 id="nfl-hot-heading" className="font-heading type-tagline font-semibold">
          Hot players (last 4 weeks)
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Skill players playing Week {data.week} trending well above their season averages.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.hotPlayers.map((p) => (
            <article key={`${p.athleteId}-${p.metric}`} className="flex flex-col rounded-xl border bg-card p-4">
              <div className="flex items-center gap-2.5">
                <Avatar size="sm" className="bg-muted">
                  {p.headshot && <AvatarImage src={p.headshot} alt="" />}
                  <AvatarFallback className="font-semibold">{initials(p.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate type-caption font-semibold">
                    <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
                  </p>
                  <p className="type-fine text-muted-foreground">
                    {p.position} · {p.team} vs {p.opponent}
                  </p>
                </div>
                <Badge variant="secondary" className="shrink-0 type-fine">
                  {p.metric}
                </Badge>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2 tabular-nums">
                <p className="font-heading type-tagline font-semibold">
                  {p.l4Avg} <span className="font-sans type-fine font-normal text-muted-foreground">L4 avg</span>
                </p>
                <p className="type-fine font-medium text-hit">
                  +{p.delta} vs {p.seasonAvg}
                </p>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 type-fine text-muted-foreground tabular-nums">
                <span>L4: {p.l4Values.join(" · ")}</span>
                {p.oppPosRank && <span className={cn("font-medium", rankTone(p.oppPosRank))}>#{p.oppPosRank} opp</span>}
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                <div className="flex flex-wrap items-center gap-1">
                  {injuryBadge(p.injury?.status)}
                  <PersonalRecordBadge record={edges[`nfl:${p.athleteId}`]} />
                </div>
                <PinTargetButton
                  compact
                  label="Pin"
                  targetId={findPlayerTargetId(p.athleteId)}
                  onPinned={onTargetAdded}
                  onUnpinned={onTargetRemoved}
                  payload={{
                    sport: "nfl",
                    kind: "player",
                    strategy: p.metric === "TDs" ? "multi_td" : "prop",
                    athleteId: p.athleteId,
                    playerName: p.name,
                    team: p.team,
                    opponent: p.opponent,
                    gameLabel: p.gameLabel,
                    market:
                      p.metric === "TDs"
                        ? "touchdowns"
                        : p.metric === "Rush yds"
                          ? "rushing_yards"
                          : p.metric === "Rec yds"
                            ? "receiving_yards"
                            : "receptions",
                    direction: "over",
                    note: `${p.metric} L4 avg ${p.l4Avg} (+${p.delta} vs season) vs ${p.opponent}`,
                  }}
                />
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 3. This Week's Game Environments */}
      <section aria-labelledby="nfl-matchups-heading">
        <h2 id="nfl-matchups-heading" className="font-heading type-tagline font-semibold">
          Week {data.week} matchups &amp; soft spots
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Sorted by DraftKings over/under. Green tags call out top-6 softest positional matchups.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {data.weekMatchups.map((g) => (
            <article key={g.eventId} className="rounded-xl border bg-card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-heading type-tagline font-semibold">{g.label}</h3>
                <span className="type-caption font-semibold tabular-nums">
                  {g.overUnder !== null ? `O/U ${g.overUnder}` : "No line"}
                </span>
              </div>
              <p className="mt-0.5 flex items-center justify-between gap-2 type-fine text-muted-foreground tabular-nums">
                <span>{g.detail}</span>
                {g.awayImplied !== null && g.homeImplied !== null && (
                  <span>
                    {g.away} {g.awayImplied} · {g.home} {g.homeImplied}
                  </span>
                )}
              </p>
              {g.angles.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {g.angles.map((a) => (
                    <li key={a} className="rounded-md bg-hit/10 px-2 py-0.5 type-fine text-hit">
                      {a}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 type-fine text-muted-foreground">Balanced defenses—no top-6 positional leaks.</p>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* 4. Full Defense vs Position Table */}
      <DefenseTable />
    </div>
  );
}

function StackCandidateRow({
  c,
  opponent,
  eventId,
  gameLabel,
  strategy,
  record,
  targetId,
  onTargetAdded,
  onTargetRemoved,
  onWatchlist,
  onBlacklist,
}: {
  c: TdStackCandidate;
  opponent: string;
  eventId: string;
  gameLabel: string;
  strategy: "same_team_3_td" | "same_game_2x2_td";
  record?: { hits: number; losses: number; legs: number; hitRate: number };
  targetId: string | null;
  onTargetAdded?: (target: TargetRow) => void;
  onTargetRemoved?: (id: string | null) => void;
  onWatchlist: boolean;
  onBlacklist: boolean;
}) {
  return (
    <li className="flex items-center justify-between gap-2 py-2 type-fine tabular-nums">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar size="sm" className="bg-muted">
          {c.headshot && <AvatarImage src={c.headshot} alt="" />}
          <AvatarFallback className="font-semibold">{initials(c.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <PlayerLink href={c.espnUrl} className="truncate font-semibold text-foreground">
              {c.name}
            </PlayerLink>
            <span className="text-muted-foreground">{c.position}</span>
            {injuryBadge(c.injury?.status)}
            <PersonalRecordBadge record={record} />
          </div>
          <p className="text-muted-foreground">
            {c.totalTds} TD ({pct(c.tdRate)} gms) · L4: {c.l4Tds}
            {c.oppPosTdRank && (
              <span className={cn("ml-1.5 font-medium", rankTone(c.oppPosTdRank))}>
                #{c.oppPosTdRank} vs {c.position}
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <PlayerListButtons
          player={{
            sport: "nfl",
            athleteId: c.athleteId,
            playerName: c.name,
            team: c.team,
            position: c.position,
          }}
          onWatchlist={onWatchlist}
          onBlacklist={onBlacklist}
        />
        <PinTargetButton
          compact
          targetId={targetId}
          onPinned={onTargetAdded}
          onUnpinned={onTargetRemoved}
          payload={{
            sport: "nfl",
            kind: "player",
            strategy,
            athleteId: c.athleteId,
            playerName: c.name,
            team: c.team,
            opponent,
            eventId,
            gameLabel,
            market: "touchdowns",
            direction: "over",
            note: `${c.totalTds} TDs (${pct(c.tdRate)} gms), L4: ${c.l4Tds} vs ${opponent}`,
          }}
        />
      </div>
    </li>
  );
}
