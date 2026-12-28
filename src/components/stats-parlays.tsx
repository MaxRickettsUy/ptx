"use client";

import { useState } from "react";
import { PlayerLink } from "@/components/player-link";
import { PlayerListButtons } from "@/components/quick-actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/odds";
import type {
  BucketStat,
  MyParlaysReport,
  PlayerEdge,
  SportFilter,
  TdStackStrategyReport,
  TimelinePoint,
} from "@/lib/parlay-stats";
import { cn } from "@/lib/utils";

const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const signedMoney = (n: number) => (n > 0 ? `+${formatMoney(n)}` : n < 0 ? `−${formatMoney(Math.abs(n))}` : "$0");
const signedNum = (n: number | null) => (n === null ? "–" : n > 0 ? `+${n}` : `${n}`);
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

function rateTone(rate: number | null) {
  if (rate === null) return "text-muted-foreground";
  if (rate >= 0.6) return "text-hit";
  if (rate < 0.45) return "text-miss";
  return "text-foreground";
}

export type MyParlaysViewData = MyParlaysReport & {
  watchlistKeys?: string[];
  blacklistKeys?: string[];
};

export function MyParlaysView({
  data,
  sport,
  includeMocks,
  onSportChange,
  onMocksChange,
}: {
  data: MyParlaysViewData;
  sport: SportFilter;
  includeMocks: boolean;
  onSportChange: (s: SportFilter) => void;
  onMocksChange: (v: boolean) => void;
}) {
  const { overview, realVsMock, oneLegKillers, marginSummary, timeline, tdStacks } = data;
  const [prevKeys, setPrevKeys] = useState({ w: data.watchlistKeys, b: data.blacklistKeys });
  const [watchSet, setWatchSet] = useState<Set<string>>(() => new Set(data.watchlistKeys ?? []));
  const [blockSet, setBlockSet] = useState<Set<string>>(() => new Set(data.blacklistKeys ?? []));

  if (data.watchlistKeys !== prevKeys.w || data.blacklistKeys !== prevKeys.b) {
    setPrevKeys({ w: data.watchlistKeys, b: data.blacklistKeys });
    setWatchSet(new Set(data.watchlistKeys ?? []));
    setBlockSet(new Set(data.blacklistKeys ?? []));
  }

  function handleListChange(key: string, list: "watchlist" | "blacklist", active: boolean) {
    if (list === "watchlist") {
      setWatchSet((prev) => {
        const next = new Set(prev);
        if (active) next.add(key);
        else next.delete(key);
        return next;
      });
      if (active) {
        setBlockSet((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    } else {
      setBlockSet((prev) => {
        const next = new Set(prev);
        if (active) next.add(key);
        else next.delete(key);
        return next;
      });
      if (active) {
        setWatchSet((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    }
  }

  const overRate = overview.overLegs > 0 ? overview.overHits / overview.overLegs : null;
  const underRate = overview.underLegs > 0 ? overview.underHits / overview.underLegs : null;
  const showTdStacks = sport !== "nba" && tdStacks.some((s) => s.slips > 0);

  return (
    <div className="space-y-10">
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <div role="group" aria-label="Sport filter" className="flex items-center gap-1 type-caption">
          {(
            [
              ["all", "All sports"],
              ["nfl", "NFL"],
              ["nba", "NBA"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sport === key}
              onClick={() => onSportChange(key)}
              title={key === "all" ? "Show slips from every sport" : `Show only ${label} slips`}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 transition-colors",
                sport === key ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={includeMocks}
          onClick={() => onMocksChange(!includeMocks)}
          title={includeMocks ? "Leave out mock slips" : "Include mock slips"}
          className={cn(
            "cursor-pointer rounded-full border px-3 py-1 type-fine transition-colors",
            includeMocks ? "border-primary/40 bg-secondary text-foreground" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {includeMocks ? "Including mock slips" : "Real slips only"}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Slip record"
          value={`${overview.wonSlips}-${overview.lostSlips}${overview.pushSlips ? `-${overview.pushSlips}` : ""}`}
          sub={`${pct(overview.slipWinRate)} win rate · ${overview.openSlips} open`}
        />
        <KpiCard
          label="Leg hit rate"
          value={pct(overview.legHitRate)}
          tone={rateTone(overview.legHitRate)}
          sub={`${overview.hitLegs}/${overview.settledLegs} legs · Over ${pct(overRate)} · Under ${pct(underRate)}`}
        />
        <KpiCard
          label="Net P/L"
          value={signedMoney(overview.netProfit)}
          tone={overview.netProfit > 0 ? "text-hit" : overview.netProfit < 0 ? "text-miss" : "text-foreground"}
          sub={overview.roi !== null ? `${overview.roi >= 0 ? "+" : ""}${Math.round(overview.roi * 100)}% ROI` : "No stakes recorded"}
        />
        <KpiCard
          label="Near-miss rate"
          value={pct(marginSummary.nearMissRate)}
          sub={
            marginSummary.numericLosses > 0
              ? `${marginSummary.nearMisses}/${marginSummary.numericLosses} numeric prop losses barely missed`
              : `${formatMoney(overview.wagered)} wagered across ${overview.settledSlips} slips`
          }
        />
      </div>

      {/* Real vs. Mock Sandbox Comparison */}
      {(realVsMock.real.slips > 0 || realVsMock.mock.slips > 0) && (
        <section aria-labelledby="real-vs-mock-heading">
          <h2 id="real-vs-mock-heading" className="font-heading type-tagline font-semibold">
            Real vs. mock sandbox
          </h2>
          <p className="mt-1 type-caption text-muted-foreground">
            Compare locked/placed slips against your what-if mock drafts to see if your filter is helping or leaving winners on the table.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {[realVsMock.real, realVsMock.mock].map((b) => (
              <div key={b.label} className="rounded-xl border bg-card p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="type-caption font-semibold">{b.label}</h3>
                  <span className="type-fine text-muted-foreground tabular-nums">{b.slips} settled slips</span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-3 tabular-nums">
                  <div>
                    <dt className="type-fine text-muted-foreground">Slip win %</dt>
                    <dd className="mt-0.5 font-heading type-tagline font-semibold">
                      {pct(b.winRate)}{" "}
                      <span className="font-sans type-fine font-normal text-muted-foreground">
                        ({b.won}-{b.lost})
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="type-fine text-muted-foreground">Leg hit %</dt>
                    <dd className={cn("mt-0.5 font-heading type-tagline font-semibold", rateTone(b.legHitRate))}>
                      {pct(b.legHitRate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="type-fine text-muted-foreground">Net P/L</dt>
                    <dd
                      className={cn(
                        "mt-0.5 font-heading type-tagline font-semibold",
                        b.netProfit > 0 ? "text-hit" : b.netProfit < 0 ? "text-miss" : "text-muted-foreground",
                      )}
                    >
                      {signedMoney(b.netProfit)}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* NFL TD Stack Diagnostics */}
      {showTdStacks && (
        <section aria-labelledby="td-stacks-heading">
          <h2 id="td-stacks-heading" className="font-heading type-tagline font-semibold">
            TD stack diagnostics
          </h2>
          <p className="mt-1 type-caption text-muted-foreground">
            Cross-references your settled &ldquo;same team, 3 anytime TDs&rdquo; and &ldquo;same game, 2 TDs each team&rdquo; slips against final box scores to separate game-read misses from player-selection misses.
          </p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {tdStacks.map((s) => (
              <TdStackCard key={s.key} report={s} />
            ))}
          </div>
        </section>
      )}

      {/* Cumulative P/L & Rolling Hit Rate Chart */}
      {timeline.length >= 2 && <PerformanceChart timeline={timeline} />}

      {/* Hit Rate by Market (with Margins & Near-Misses) */}
      <section aria-labelledby="my-markets-heading">
        <h2 id="my-markets-heading" className="font-heading type-tagline font-semibold">
          Hit rate &amp; margins by market
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Which props you actually cash on—plus how close your losses land on numeric lines.
        </p>

        {data.markets.length === 0 ? (
          <p className="mt-4 rounded-xl border bg-card px-5 py-8 text-center type-caption text-muted-foreground">
            No settled legs yet for this filter.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border">
            <table className="w-full type-caption tabular-nums">
              <thead className="border-b bg-card text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-normal">Market</th>
                  <th className="px-3 py-2 text-left font-normal">Sport</th>
                  <th className="px-3 py-2 text-right font-normal">Record</th>
                  <th className="px-3 py-2 text-right font-normal">Hit %</th>
                  <th className="hidden px-3 py-2 text-left font-normal md:table-cell">Bar</th>
                  <th className="px-3 py-2 text-right font-normal">Over</th>
                  <th className="px-3 py-2 text-right font-normal">Under</th>
                  <th className="px-3 py-2 text-right font-normal" title="Signed average margin vs. line on numeric props">
                    Avg margin
                  </th>
                  <th className="px-3 py-2 text-right font-normal" title="Lost numeric legs that barely missed the line">
                    Near misses
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.markets.map((m) => (
                  <tr key={`${m.sport}:${m.stat}`} className="even:bg-card hover:bg-muted/40">
                    <td className="px-3 py-2 font-semibold">{m.label}</td>
                    <td className="px-3 py-2 uppercase type-fine text-muted-foreground">{m.sport}</td>
                    <td className="px-3 py-2 text-right">
                      {m.hits}-{m.losses}
                    </td>
                    <td className={cn("px-3 py-2 text-right font-semibold", rateTone(m.hitRate))}>{pct(m.hitRate)}</td>
                    <td className="hidden w-32 px-3 py-2 md:table-cell">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            (m.hitRate ?? 0) >= 0.6 ? "bg-hit" : (m.hitRate ?? 0) < 0.45 ? "bg-miss" : "bg-primary",
                          )}
                          style={{ width: `${Math.round((m.hitRate ?? 0) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {m.overLegs > 0 ? `${m.overHits}/${m.overLegs}` : "–"}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {m.underLegs > 0 ? `${m.underHits}/${m.underLegs}` : "–"}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-2 text-right",
                        m.avgMargin === null
                          ? "text-muted-foreground"
                          : m.avgMargin > 0
                            ? "text-hit"
                            : "text-miss",
                      )}
                    >
                      {signedNum(m.avgMargin)}
                    </td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {m.numericLosses > 0 ? `${m.nearMisses}/${m.numericLosses}` : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 1-Leg-Away Killers */}
      {oneLegKillers.lostMultiLegSlips > 0 && (
        <section aria-labelledby="one-leg-killers-heading">
          <h2 id="one-leg-killers-heading" className="font-heading type-tagline font-semibold">
            1-leg-away slip killers
          </h2>
          <p className="mt-1 type-caption text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{oneLegKillers.oneLegAwaySlips}</span> of{" "}
            <span className="tabular-nums">{oneLegKillers.lostMultiLegSlips}</span> lost multi-leg slips (
            <span className="tabular-nums">
              {pct(oneLegKillers.oneLegAwaySlips / oneLegKillers.lostMultiLegSlips)}
            </span>
            ) missed by a single leg.
          </p>
          {oneLegKillers.oneLegAwaySlips > 0 && (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border bg-card p-4">
                <h3 className="type-caption font-semibold">Most common killer markets</h3>
                <ul className="mt-3 space-y-2 type-caption tabular-nums">
                  {oneLegKillers.byMarket.map((k) => (
                    <li key={k.key} className="flex items-center justify-between gap-2">
                      <span>
                        <span className="font-medium">{k.label}</span>{" "}
                        <span className="uppercase type-fine text-muted-foreground">{k.sport}</span>
                      </span>
                      <Badge variant="outline" className="border-miss/40 text-miss">
                        {k.count} {k.count === 1 ? "slip" : "slips"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h3 className="type-caption font-semibold">Most common spoiler players</h3>
                <ul className="mt-3 space-y-2 type-caption tabular-nums">
                  {oneLegKillers.byPlayer.map((k) => (
                    <li key={k.key} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{k.label}</span>{" "}
                        <span className="uppercase type-fine text-muted-foreground">
                          {k.sport}
                          {k.team ? ` · ${k.team}` : ""}
                        </span>
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="outline" className="border-miss/40 text-miss">
                          {k.count} {k.count === 1 ? "slip" : "slips"}
                        </Badge>
                        {k.athleteId && (
                          <PlayerListButtons
                            player={{
                              sport: k.sport,
                              athleteId: k.athleteId,
                              playerName: k.label,
                              team: k.team ?? "FA",
                              notes: `Killed ${k.count} ${k.count === 1 ? "slip" : "slips"} by 1 leg`,
                            }}
                            onWatchlist={watchSet.has(k.key)}
                            onBlacklist={blockSet.has(k.key)}
                            onChange={(list, active) => handleListChange(k.key, list, active)}
                          />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}

      {/* MVPs & Traps */}
      <section aria-labelledby="my-players-heading">
        <h2 id="my-players-heading" className="font-heading type-tagline font-semibold">
          Your MVPs &amp; slip killers
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Players with at least 2 settled legs—use the icons on the right to add them straight to your watchlist or blacklist.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <PlayerEdgeCard
            title="Cash cows"
            empty="No players with 2+ hits at ≥50% yet."
            players={data.mvps}
            positive
            watchSet={watchSet}
            blockSet={blockSet}
            onListChange={handleListChange}
          />
          <PlayerEdgeCard
            title="Traps"
            empty="No repeat slip killers yet."
            players={data.traps}
            positive={false}
            watchSet={watchSet}
            blockSet={blockSet}
            onListChange={handleListChange}
          />
        </div>
      </section>

      {/* Slip Size & Builder Breakdown */}
      <section aria-labelledby="my-profile-heading">
        <h2 id="my-profile-heading" className="font-heading type-tagline font-semibold">
          Slip profile
        </h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <BucketTable title="By leg count" rows={data.bySize} />
          <BucketTable title="By builder" rows={data.byBuilder} />
        </div>
      </section>

      {/* Recent Wins */}
      {data.recentWins.length > 0 && (
        <section aria-labelledby="my-wins-heading">
          <h2 id="my-wins-heading" className="font-heading type-tagline font-semibold">
            Recent winning slips
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.recentWins.map((w) => (
              <div key={w.id} className="rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="type-caption font-semibold">{w.name}</p>
                  {w.payout !== null && (
                    <span className="shrink-0 type-caption font-semibold text-hit tabular-nums">{formatMoney(w.payout)}</span>
                  )}
                </div>
                <p className="mt-1 type-fine text-muted-foreground tabular-nums">
                  {w.legs} legs · {w.sports.map((s) => s.toUpperCase()).join("/")}
                  {w.wager !== null ? ` · ${formatMoney(w.wager)} staked` : ""}
                </p>
                <p className="mt-0.5 type-fine text-muted-foreground">
                  {new Date(w.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function TdStackCard({ report }: { report: TdStackStrategyReport }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading type-tagline font-semibold">{report.label}</h3>
        <span className="type-fine text-muted-foreground tabular-nums">
          {report.won}-{report.lost} slips · {report.nearMissSlips} one leg shy
        </span>
      </div>

      {report.slips === 0 ? (
        <p className="mt-3 type-caption text-muted-foreground">No settled slips matching this shape yet.</p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-background/60 p-2.5 type-fine tabular-nums">
            <div>
              <dt className="text-muted-foreground">Leg hit %</dt>
              <dd className={cn("mt-0.5 font-semibold", rateTone(report.legHitRate))}>
                {pct(report.legHitRate)} ({report.hitLegs}/{report.legs})
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Right game, wrong guy</dt>
              <dd className="mt-0.5 font-semibold text-amber-400">{report.playerSelectionMisses} misses</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Low-TD game read</dt>
              <dd className="mt-0.5 font-semibold text-miss">{report.gameEnvironmentMisses} misses</dd>
            </div>
          </dl>

          {report.byPosition.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5 type-fine tabular-nums">
              {report.byPosition.map((pos) => (
                <span key={pos.position} className="rounded-md border bg-background/50 px-2 py-0.5">
                  <span className="font-semibold">{pos.position}</span>{" "}
                  <span className={rateTone(pos.hitRate)}>
                    {pos.hits}/{pos.hits + pos.losses} ({pct(pos.hitRate)})
                  </span>
                </span>
              ))}
            </div>
          )}

          {report.recent.length > 0 && (
            <ul className="mt-3 divide-y border-t type-fine tabular-nums">
              {report.recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {r.name} {r.isMock && <span className="font-normal text-muted-foreground">(mock)</span>}
                    </p>
                    <p className="text-muted-foreground">
                      {r.gameLabel} · {r.hits}/{r.legs} hit
                      {r.actualDistinctScorers &&
                        ` · actual distinct TDs: ${Object.entries(r.actualDistinctScorers)
                          .map(([t, n]) => `${t} ${n}`)
                          .join(" / ")}`}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "shrink-0",
                      r.diagnosis === "won"
                        ? "border-hit/40 text-hit"
                        : r.diagnosis === "player_selection"
                          ? "border-amber-500/40 text-amber-400"
                          : "border-miss/40 text-miss",
                    )}
                  >
                    {r.diagnosis === "won"
                      ? "Cashed"
                      : r.diagnosis === "player_selection"
                        ? "Player pick miss"
                        : r.diagnosis === "game_environment"
                          ? "Game env miss"
                          : "Missed"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function PerformanceChart({ timeline }: { timeline: TimelinePoint[] }) {
  const width = 640;
  const height = 160;
  const padX = 12;
  const padY = 16;
  const values = timeline.map((p) => p.cumProfit);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = Math.max(1, max - min);
  const xFor = (i: number) => padX + (i / Math.max(1, timeline.length - 1)) * (width - padX * 2);
  const yFor = (v: number) => height - padY - ((v - min) / range) * (height - padY * 2);
  const zeroY = yFor(0);
  const linePath = timeline.map((p, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(p.cumProfit).toFixed(1)}`).join(" ");
  const latest = timeline[timeline.length - 1];
  const positive = latest.cumProfit >= 0;

  return (
    <section aria-labelledby="pl-trend-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="pl-trend-heading" className="font-heading type-tagline font-semibold">
            Cumulative P/L trend
          </h2>
          <p className="mt-1 type-caption text-muted-foreground">
            {timeline[0].date} → {latest.date} ({timeline.length} active days)
          </p>
        </div>
        <span className={cn("font-heading type-tagline font-semibold tabular-nums", positive ? "text-hit" : "text-miss")}>
          {signedMoney(latest.cumProfit)}
        </span>
      </div>
      <div className="mt-3 rounded-xl border bg-card p-4">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full overflow-visible" role="img" aria-label="Cumulative profit and loss over time">
          <line x1={padX} x2={width - padX} y1={zeroY} y2={zeroY} stroke="var(--border)" strokeDasharray="4 4" />
          <path d={linePath} fill="none" stroke={positive ? "var(--hit)" : "var(--miss)"} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {timeline.map((p, i) => (
            <circle key={p.date} cx={xFor(i)} cy={yFor(p.cumProfit)} r="3" fill={p.cumProfit >= 0 ? "var(--hit)" : "var(--miss)"}>
              <title>
                {p.date}: {signedMoney(p.cumProfit)} cumulative ({signedMoney(p.dayProfit)} day · {p.won}-{p.lost} slips)
              </title>
            </circle>
          ))}
        </svg>
      </div>
    </section>
  );
}

function KpiCard({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3.5">
      <p className="type-fine text-muted-foreground">{label}</p>
      <p className={cn("mt-1 font-heading type-tagline font-semibold tabular-nums", tone)}>{value}</p>
      <p className="mt-1 type-fine text-muted-foreground tabular-nums">{sub}</p>
    </div>
  );
}

function PlayerEdgeCard({
  title,
  empty,
  players,
  positive,
  watchSet,
  blockSet,
  onListChange,
}: {
  title: string;
  empty: string;
  players: PlayerEdge[];
  positive: boolean;
  watchSet: Set<string>;
  blockSet: Set<string>;
  onListChange: (key: string, list: "watchlist" | "blacklist", active: boolean) => void;
}) {
  return (
    <div className="rounded-xl border bg-card">
      <div className="border-b px-4 py-2.5">
        <h3 className="type-caption font-semibold">{title}</h3>
      </div>
      {players.length === 0 ? (
        <p className="px-4 py-6 type-caption text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y">
          {players.map((p) => {
            const key = `${p.sport}:${p.athleteId}`;
            return (
              <li key={key} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar size="sm" className="bg-muted">
                    {p.headshot && <AvatarImage src={p.headshot} alt="" />}
                    <AvatarFallback className="font-semibold">{initials(p.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate type-caption font-semibold">
                      <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
                    </p>
                    <p className="truncate type-fine text-muted-foreground">
                      {p.sport.toUpperCase()}
                      {p.team ? ` · ${p.team}` : ""}
                      {p.topMarkets.length > 0 ? ` · ${p.topMarkets.join(", ")}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-semibold",
                      positive ? "border-hit/40 text-hit" : "border-miss/40 text-miss",
                    )}
                  >
                    {p.hits}/{p.legs} ({pct(p.hitRate)})
                  </Badge>
                  <PlayerListButtons
                    player={{
                      sport: p.sport,
                      athleteId: p.athleteId,
                      playerName: p.name,
                      team: p.team ?? "FA",
                      notes: `${p.hits}/${p.legs} (${pct(p.hitRate)}) from My Parlays`,
                    }}
                    onWatchlist={watchSet.has(key)}
                    onBlacklist={blockSet.has(key)}
                    onChange={(list, active) => onListChange(key, list, active)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function BucketTable({ title, rows }: { title: string; rows: BucketStat[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <div className="border-b bg-card px-4 py-2.5">
        <h3 className="type-caption font-semibold">{title}</h3>
      </div>
      <table className="w-full type-caption tabular-nums">
        <thead className="border-b bg-card/60 text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left font-normal">Group</th>
            <th className="px-3 py-2 text-right font-normal">Slips</th>
            <th className="px-3 py-2 text-right font-normal">Win %</th>
            <th className="px-3 py-2 text-right font-normal">Leg %</th>
            <th className="px-3 py-2 text-right font-normal">Net P/L</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="even:bg-card hover:bg-muted/40">
              <td className="px-3 py-2 font-semibold">{r.label}</td>
              <td className="px-3 py-2 text-right">
                {r.won}-{r.lost}
              </td>
              <td className="px-3 py-2 text-right">{pct(r.winRate)}</td>
              <td className={cn("px-3 py-2 text-right", rateTone(r.legHitRate))}>{pct(r.legHitRate)}</td>
              <td
                className={cn(
                  "px-3 py-2 text-right font-semibold",
                  r.netProfit > 0 ? "text-hit" : r.netProfit < 0 ? "text-miss" : "text-muted-foreground",
                )}
              >
                {signedMoney(r.netProfit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
