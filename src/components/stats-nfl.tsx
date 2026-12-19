"use client";

import { useState } from "react";
import { DefenseTable } from "@/components/defense-table";
import { PlayerLink } from "@/components/player-link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { NflAnglesReport } from "@/lib/nfl-angles";
import { cn } from "@/lib/utils";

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
  const s = status.toLowerCase();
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

type TdMode = "te" | "multi" | "first";

export function NflStatsView({ data }: { data: NflAnglesReport }) {
  const [tdMode, setTdMode] = useState<TdMode>("te");

  return (
    <div className="space-y-12">
      <div className="rounded-xl border bg-card px-4 py-3 type-caption text-muted-foreground">
        NFL <span className="font-medium text-foreground">Week {data.week}</span> angles · built from{" "}
        <span className="tabular-nums">{data.gamesCached}</span> final games through Week {data.throughWeek}
      </div>

      {/* 1. TD Central (All-TE TDs / Multi-TDs / First TD) */}
      <section aria-labelledby="nfl-td-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="nfl-td-heading" className="font-heading type-tagline font-semibold">
              TD central
            </h2>
            <p className="mt-1 max-w-2xl type-caption text-muted-foreground">
              {tdMode === "te" && "This week's best tight end touchdown matchups—combining defenses bleeding TE TDs with each TE's scoring rate and L4 targets."}
              {tdMode === "multi" && "Players playing this week with proven 2+ TD ceilings, recent TD streaks, and soft red-zone matchups."}
              {tdMode === "first" && "Fast-starting teams that score the game's first TD most often and players who already have multiple first-TD cashes."}
            </p>
          </div>
          <div role="group" aria-label="TD angle" className="flex flex-wrap items-center gap-1 rounded-full border bg-card p-1 type-caption">
            {(
              [
                ["te", "All-TE TDs"],
                ["multi", "2+ / Multi-TD"],
                ["first", "First TD"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tdMode === key}
                onClick={() => setTdMode(key)}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 transition-colors",
                  tdMode === key ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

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
                    <th className="px-3 py-2 text-right font-normal">Imp</th>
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
                          </div>
                        </div>
                      </td>
                      <td className={cn("px-3 py-2 text-right font-semibold", p.firstTds >= 2 && "text-hit")}>{p.firstTds}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">{p.totalTds}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">vs {p.opponent}</td>
                      <td className="px-3 py-2 text-right">{p.impliedPts ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
            <article key={`${p.athleteId}-${p.metric}`} className="rounded-xl border bg-card p-4">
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
              {p.injury && <div className="mt-2">{injuryBadge(p.injury.status)}</div>}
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
