"use client";

import { useState } from "react";
import { PlayerLink } from "@/components/player-link";
import { PersonalRecordBadge, PinTargetButton, PlayerListButtons } from "@/components/quick-actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { TargetRow } from "@/lib/db";
import type {
  NbaAnglesReport,
  NbaDdTdCandidate,
  NbaHotCategory,
  NbaTeamDefenseProfile,
} from "@/lib/nba-angles";
import type { PersonalEdgeLookup } from "@/lib/parlay-stats";
import { cn } from "@/lib/utils";

export type NbaAnglesViewData = NbaAnglesReport & {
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

function rankTone(rank: number | null, total = 30) {
  if (!rank) return "text-muted-foreground";
  if (rank <= 8) return "text-hit";
  if (rank > total - 8) return "text-miss";
  return "text-muted-foreground";
}

function injuryBadge(status: string | undefined) {
  if (!status) return null;
  const s = status.trim().toLowerCase();
  if (!s || s === "active" || s === "healthy") return null;
  const severe = s.includes("out") || s.includes("doubt");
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

const HOT_LABELS: Record<"all" | NbaHotCategory, string> = {
  all: "All",
  threes: "Threes",
  points: "Points",
  assists: "Assists",
  rebounds: "Rebounds",
};

type DefSort = "ptsAllowed" | "threesAllowed" | "rebAllowed" | "astAllowed" | "combinedPpg";

export function NbaStatsView({
  data,
  onTargetAdded,
  onTargetRemoved,
}: {
  data: NbaAnglesViewData;
  onTargetAdded?: (target: TargetRow) => void;
  onTargetRemoved?: (id: string | null) => void;
}) {
  const [radarMode, setRadarMode] = useState<"td" | "dd">("td");
  const [tonightOnly, setTonightOnly] = useState(data.tonightGamesCount > 0);
  const [hideBlacklisted, setHideBlacklisted] = useState(true);
  const [hotCategory, setHotCategory] = useState<"all" | NbaHotCategory>("all");
  const [defSort, setDefSort] = useState<DefSort>("threesAllowed");
  const edges = data.personalEdges?.players ?? {};
  const targets = data.targets ?? [];
  const findTargetId = (athleteId: string) =>
    targets.find((t) => t.kind === "player" && t.athlete_id === athleteId)?.id ?? null;

  const filterPlayer = <T extends { playingTonight: boolean; onBlacklist: boolean }>(list: T[]) =>
    list.filter((p) => (!tonightOnly || p.playingTonight) && (!hideBlacklisted || !p.onBlacklist));

  const radarList = filterPlayer(radarMode === "td" ? data.tripleDoubleRadar : data.doubleDoubleRadar).slice(0, 18);
  const hotList = filterPlayer(data.hotPlayers)
    .filter((p) => hotCategory === "all" || p.category === hotCategory)
    .slice(0, 16);

  const sortedDefs = [...data.defenseProfiles].sort((a, b) => b[defSort] - a[defSort]);

  return (
    <div className="space-y-12">
      {/* Shared NBA scope toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <p className="type-caption text-muted-foreground">
          Slate <span className="font-medium text-foreground">{data.slateDate}</span> ·{" "}
          <span className="tabular-nums">{data.tonightGamesCount}</span> games tonight ·{" "}
          <span className="tabular-nums">{data.gamesCached}</span> finished games cached (last {data.windowDays}d)
        </p>
        <div className="flex flex-wrap items-center gap-2 type-fine">
          <button
            type="button"
            onClick={() => setTonightOnly((v) => !v)}
            aria-pressed={tonightOnly}
            title={tonightOnly ? "Show players from every team" : "Show only players with a game tonight"}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-1 transition-colors",
              tonightOnly ? "border-primary/40 bg-secondary text-foreground" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {tonightOnly ? "Playing tonight only" : "All NBA teams"}
          </button>
          <button
            type="button"
            onClick={() => setHideBlacklisted((v) => !v)}
            aria-pressed={hideBlacklisted}
            title={hideBlacklisted ? "Show players on your blacklist" : "Hide players on your blacklist"}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-1 transition-colors",
              hideBlacklisted ? "border-border bg-secondary text-foreground" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {hideBlacklisted ? "Hiding blacklist" : "Showing blacklist"}
          </button>
        </div>
      </div>

      {/* 1. Double-Double & Triple-Double Radar */}
      <section aria-labelledby="nba-ddtd-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="nba-ddtd-heading" className="font-heading type-tagline font-semibold">
              Double-double &amp; triple-double radar
            </h2>
            <p className="mt-1 max-w-2xl type-caption text-muted-foreground">
              {radarMode === "td"
                ? "Most likely triple-double players by recent TDs and near-misses (10+ in two stats, 7+ in a third)."
                : "Most consistent double-double threats by hit rate, L10 form, and active streak."}
            </p>
          </div>
          <div role="group" aria-label="Radar mode" className="flex items-center gap-1 rounded-full bg-card p-1 border type-caption">
            {(
              [
                ["td", "Triple-double"],
                ["dd", "Double-double"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={radarMode === key}
                onClick={() => setRadarMode(key)}
                title={`Show ${label.toLowerCase()} threats`}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 transition-colors",
                  radarMode === key ? "bg-secondary text-foreground font-medium" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {radarList.length === 0 ? (
          <p className="mt-4 rounded-xl border bg-card px-5 py-8 text-center type-caption text-muted-foreground">
            No matching candidates{tonightOnly ? " playing tonight—switch to All NBA teams to browse the league" : ""}.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border">
            <table className="w-full type-caption tabular-nums">
              <thead className="border-b bg-card text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-normal">Player</th>
                  <th className="px-3 py-2 text-left font-normal">Tonight</th>
                  {radarMode === "td" ? (
                    <>
                      <th className="px-3 py-2 text-right font-normal">TDs</th>
                      <th className="px-3 py-2 text-right font-normal">Near-TD</th>
                      <th className="px-3 py-2 text-right font-normal">DDs</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-2 text-right font-normal">DD Rate</th>
                      <th className="px-3 py-2 text-right font-normal">L10 DD</th>
                      <th className="px-3 py-2 text-right font-normal">Streak</th>
                    </>
                  )}
                  <th className="px-3 py-2 text-right font-normal">L10 P/R/A</th>
                  <th className="px-3 py-2 text-right font-normal">Opp REB / AST</th>
                  <th className="hidden px-3 py-2 text-left font-normal lg:table-cell">Last 5</th>
                  <th className="px-3 py-2 text-right font-normal">Action</th>
                </tr>
              </thead>
              <tbody>
                {radarList.map((p) => (
                  <DdTdRow
                    key={p.athleteId}
                    p={p}
                    mode={radarMode}
                    record={edges[`nba:${p.athleteId}`]}
                    targetId={findTargetId(p.athleteId)}
                    onTargetAdded={onTargetAdded}
                    onTargetRemoved={onTargetRemoved}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Hot Players */}
      <section aria-labelledby="nba-hot-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="nba-hot-heading" className="font-heading type-tagline font-semibold">
              Hot players
            </h2>
            <p className="mt-1 type-caption text-muted-foreground">
              Last 5 games surging above their 35-day baseline, or riding an active streak.
            </p>
          </div>
          <div role="group" aria-label="Hot category" className="flex flex-wrap items-center gap-1 type-caption">
            {(["all", "threes", "points", "assists", "rebounds"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={hotCategory === cat}
                onClick={() => setHotCategory(cat)}
                title={cat === "all" ? "Show every category" : `Show players hot in ${HOT_LABELS[cat].toLowerCase()}`}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 transition-colors",
                  hotCategory === cat ? "bg-secondary text-foreground font-medium" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {HOT_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {hotList.length === 0 ? (
          <p className="mt-4 rounded-xl border bg-card px-5 py-8 text-center type-caption text-muted-foreground">
            No hot players in this filter right now.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {hotList.map((p) => (
              <article key={`${p.athleteId}-${p.category}`} className="rounded-xl border bg-card p-4">
                <div className="flex items-center gap-2.5">
                  <Avatar size="sm" className="bg-muted">
                    {p.headshot && <AvatarImage src={p.headshot} alt="" />}
                    <AvatarFallback className="font-semibold">{initials(p.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate type-caption font-semibold">
                      <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
                    </p>
                    <p className="flex items-center gap-1.5 type-fine text-muted-foreground">
                      <span>{p.team}</span>
                      {p.opponent && (
                        <>
                          <span>·</span>
                          <span>vs {p.opponent}</span>
                        </>
                      )}
                      {p.onWatchlist && <span className="text-primary">★</span>}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0 type-fine">
                    {HOT_LABELS[p.category]}
                  </Badge>
                </div>

                <div className="mt-3 flex items-baseline justify-between gap-2 tabular-nums">
                  <p className="font-heading type-tagline font-semibold text-foreground">
                    {p.l5Avg} <span className="font-sans type-fine font-normal text-muted-foreground">L5 avg</span>
                  </p>
                  <p className={cn("type-fine font-medium", p.delta > 0 ? "text-hit" : "text-muted-foreground")}>
                    {p.delta > 0 ? `+${p.delta}` : p.delta} vs {p.windowAvg}
                  </p>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 type-fine text-muted-foreground tabular-nums">
                  <span>L5: {p.l5Values.join(" · ")}</span>
                  {p.oppStatRank && (
                    <span className={cn("font-medium", rankTone(p.oppStatRank))}>#{p.oppStatRank} opp</span>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {p.streak && (
                      <Badge variant="outline" className="border-hit/40 px-1.5 py-0 type-fine font-normal text-hit">
                        {p.streak}
                      </Badge>
                    )}
                    {injuryBadge(p.injury?.status)}
                    <PersonalRecordBadge record={edges[`nba:${p.athleteId}`]} />
                  </div>
                  <div className="flex items-center gap-1">
                    <PlayerListButtons
                      player={{ sport: "nba", athleteId: p.athleteId, playerName: p.name, team: p.team }}
                      onWatchlist={p.onWatchlist}
                      onBlacklist={p.onBlacklist}
                    />
                    <PinTargetButton
                      compact
                      targetId={findTargetId(p.athleteId)}
                      onPinned={onTargetAdded}
                      onUnpinned={onTargetRemoved}
                      payload={{
                        sport: "nba",
                        kind: "player",
                        strategy: "prop",
                        athleteId: p.athleteId,
                        playerName: p.name,
                        team: p.team,
                        opponent: p.opponent ?? undefined,
                        market: p.category === "threes" ? "threes_made" : p.category,
                        direction: "over",
                        note: `${HOT_LABELS[p.category]} L5 avg ${p.l5Avg} (${p.delta > 0 ? `+${p.delta}` : p.delta} vs baseline)`,
                      }}
                    />
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 3. Tonight's Matchup & Defense Leak Board */}
      <section aria-labelledby="nba-matchups-heading">
        <h2 id="nba-matchups-heading" className="font-heading type-tagline font-semibold">
          Tonight&apos;s matchups &amp; defense leaks
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Sorted by projected combined pace/scoring. Highlighted leaks are defenses ranking top-7 softest over the last {data.windowDays} days.
        </p>

        {data.tonightMatchups.length === 0 ? (
          <p className="mt-4 rounded-xl border bg-card px-5 py-8 text-center type-caption text-muted-foreground">
            No NBA games scheduled on today&apos;s slate.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {data.tonightMatchups.map((g) => (
              <article key={g.eventId} className="rounded-xl border bg-card p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-heading type-tagline font-semibold">{g.label}</h3>
                  <span className="type-fine text-muted-foreground tabular-nums">
                    {g.projectedTotal ? `~${g.projectedTotal} pace` : g.detail}
                  </span>
                </div>
                <p className="mt-0.5 type-fine text-muted-foreground">{g.detail}</p>

                {g.awayDef && g.homeDef && (
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-background/60 p-2.5 type-fine tabular-nums">
                    <TeamMiniDef label={`${g.away} def`} def={g.awayDef} />
                    <TeamMiniDef label={`${g.home} def`} def={g.homeDef} />
                  </div>
                )}

                {g.leaks.length > 0 ? (
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {g.leaks.map((leak) => (
                      <li key={leak} className="rounded-md bg-hit/10 px-2 py-0.5 type-fine text-hit">
                        {leak}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 type-fine text-muted-foreground">No top-7 defensive leaks in this matchup.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 4. Full NBA Defense Allowed Table */}
      <section aria-labelledby="nba-def-table-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="nba-def-table-heading" className="font-heading type-tagline font-semibold">
              NBA defenses allowed (last {data.windowDays}d)
            </h2>
            <p className="mt-1 type-caption text-muted-foreground">
              What each defense gives up per game—click any column to find the softest spots for threes, rebounds, assists, or points.
            </p>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full type-caption tabular-nums">
            <thead className="border-b bg-card text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-normal">#</th>
                <th className="px-3 py-2 text-left font-normal">Defense</th>
                <th className="px-3 py-2 text-right font-normal">GP</th>
                {(
                  [
                    ["threesAllowed", "3PM/g", "threes allowed"],
                    ["ptsAllowed", "PTS/g", "points allowed"],
                    ["rebAllowed", "REB/g", "rebounds allowed"],
                    ["astAllowed", "AST/g", "assists allowed"],
                    ["combinedPpg", "Pace (Tot/g)", "combined points per game"],
                  ] as const
                ).map(([key, label, name]) => (
                  <th key={key} className="px-3 py-2 text-right font-normal">
                    <button
                      type="button"
                      onClick={() => setDefSort(key)}
                      title={`Sort by ${name}`}
                      className={cn("cursor-pointer hover:text-foreground", defSort === key && "font-semibold text-foreground")}
                    >
                      {label}
                      {defSort === key && " ↓"}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedDefs.map((d, i) => (
                <tr key={d.team} className="even:bg-card hover:bg-muted/40">
                  <td className={cn("px-3 py-2", rankTone(i + 1, sortedDefs.length))}>{i + 1}</td>
                  <td className="px-3 py-2 font-semibold">{d.team}</td>
                  <td className="px-3 py-2 text-right text-muted-foreground">{d.games}</td>
                  <td className={cn("px-3 py-2 text-right", defSort === "threesAllowed" && "font-semibold", rankTone(d.threesRank))}>
                    {d.threesAllowed.toFixed(1)}
                  </td>
                  <td className={cn("px-3 py-2 text-right", defSort === "ptsAllowed" && "font-semibold", rankTone(d.ptsRank))}>
                    {d.ptsAllowed.toFixed(1)}
                  </td>
                  <td className={cn("px-3 py-2 text-right", defSort === "rebAllowed" && "font-semibold", rankTone(d.rebRank))}>
                    {d.rebAllowed.toFixed(1)}
                  </td>
                  <td className={cn("px-3 py-2 text-right", defSort === "astAllowed" && "font-semibold", rankTone(d.astRank))}>
                    {d.astAllowed.toFixed(1)}
                  </td>
                  <td className={cn("px-3 py-2 text-right", defSort === "combinedPpg" && "font-semibold")}>{d.combinedPpg.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function DdTdRow({
  p,
  mode,
  record,
  targetId,
  onTargetAdded,
  onTargetRemoved,
}: {
  p: NbaDdTdCandidate;
  mode: "td" | "dd";
  record?: { hits: number; losses: number; legs: number; hitRate: number };
  targetId: string | null;
  onTargetAdded?: (target: TargetRow) => void;
  onTargetRemoved?: (id: string | null) => void;
}) {
  return (
    <tr className="even:bg-card hover:bg-muted/40">
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Avatar size="sm" className="bg-muted">
            {p.headshot && <AvatarImage src={p.headshot} alt="" />}
            <AvatarFallback className="font-semibold">{initials(p.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold">
                <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
              </span>
              <span className="type-fine text-muted-foreground">{p.team}</span>
              {p.onWatchlist && <span className="type-fine text-primary" title="On watchlist">★</span>}
              {injuryBadge(p.injury?.status)}
              <PersonalRecordBadge record={record} />
            </div>
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap">
        {p.playingTonight ? (
          <span className="font-medium">{p.gameLabel}</span>
        ) : (
          <span className="text-muted-foreground">Off</span>
        )}
      </td>
      {mode === "td" ? (
        <>
          <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
            {p.tdCount}/{p.games} <span className="font-normal text-muted-foreground">({pct(p.tdRate)})</span>
          </td>
          <td className={cn("px-3 py-2.5 text-right font-medium whitespace-nowrap", p.nearTdCount >= 2 ? "text-hit" : "text-muted-foreground")}>
            {p.nearTdCount}
          </td>
          <td className="px-3 py-2.5 text-right text-muted-foreground whitespace-nowrap">
            {p.ddCount}/{p.games}
          </td>
        </>
      ) : (
        <>
          <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
            {pct(p.ddRate)} <span className="font-normal text-muted-foreground">({p.ddCount}/{p.games})</span>
          </td>
          <td className="px-3 py-2.5 text-right whitespace-nowrap">
            {p.l10DdCount}/{p.l10Games}
          </td>
          <td className={cn("px-3 py-2.5 text-right font-medium whitespace-nowrap", p.ddStreak >= 3 ? "text-hit" : "text-muted-foreground")}>
            {p.ddStreak > 0 ? `${p.ddStreak} straight` : "–"}
          </td>
        </>
      )}
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {p.avgPts} / {p.avgReb} / {p.avgAst}
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {p.playingTonight && p.oppRebRank && p.oppAstRank ? (
          <>
            <span className={rankTone(p.oppRebRank)}>#{p.oppRebRank}</span>
            <span className="mx-1 text-muted-foreground">/</span>
            <span className={rankTone(p.oppAstRank)}>#{p.oppAstRank}</span>
          </>
        ) : (
          <span className="text-muted-foreground">–</span>
        )}
      </td>
      <td className="hidden px-3 py-2.5 type-fine text-muted-foreground lg:table-cell">
        {p.recentLines.slice(0, 3).join(" · ")}
      </td>
      <td className="px-3 py-2.5 text-right">
        <div className="inline-flex items-center gap-1">
          <PlayerListButtons
            player={{ sport: "nba", athleteId: p.athleteId, playerName: p.name, team: p.team }}
            onWatchlist={p.onWatchlist}
            onBlacklist={p.onBlacklist}
          />
          <PinTargetButton
            compact
            targetId={targetId}
            onPinned={onTargetAdded}
            onUnpinned={onTargetRemoved}
            payload={{
              sport: "nba",
              kind: "player",
              strategy: "dd_td",
              athleteId: p.athleteId,
              playerName: p.name,
              team: p.team,
              opponent: p.opponent ?? undefined,
              gameLabel: p.gameLabel ?? undefined,
              market: mode === "td" ? "triple_double" : "double_double",
              direction: "over",
              note:
                mode === "td"
                  ? `${p.tdCount} TDs, ${p.nearTdCount} near-TDs (L10 ${p.avgPts}/${p.avgReb}/${p.avgAst})`
                  : `${pct(p.ddRate)} DD rate, ${p.l10DdCount}/${p.l10Games} L10`,
            }}
          />
        </div>
      </td>
    </tr>
  );
}

function TeamMiniDef({ label, def }: { label: string; def: NbaTeamDefenseProfile }) {
  return (
    <div>
      <p className="font-medium text-foreground">{label}</p>
      <p className="mt-0.5 text-muted-foreground">
        3PM <span className={rankTone(def.threesRank)}>#{def.threesRank}</span> · REB{" "}
        <span className={rankTone(def.rebRank)}>#{def.rebRank}</span> · AST{" "}
        <span className={rankTone(def.astRank)}>#{def.astRank}</span>
      </p>
    </div>
  );
}
