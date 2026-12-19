"use client";

import { PlayerLink } from "@/components/player-link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/odds";
import type { BucketStat, MyParlaysReport, PlayerEdge, SportFilter } from "@/lib/parlay-stats";
import { cn } from "@/lib/utils";

const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const signedMoney = (n: number) => (n > 0 ? `+${formatMoney(n)}` : n < 0 ? `−${formatMoney(Math.abs(n))}` : "$0");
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

export function MyParlaysView({
  data,
  sport,
  includeMocks,
  onSportChange,
  onMocksChange,
}: {
  data: MyParlaysReport;
  sport: SportFilter;
  includeMocks: boolean;
  onSportChange: (s: SportFilter) => void;
  onMocksChange: (v: boolean) => void;
}) {
  const { overview } = data;
  const overRate = overview.overLegs > 0 ? overview.overHits / overview.overLegs : null;
  const underRate = overview.underLegs > 0 ? overview.underHits / overview.underLegs : null;

  return (
    <div className="space-y-10">
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <div role="group" aria-label="Sport filter" className="flex items-center gap-1 type-caption">
          {(
            [
              ["all", "All sports"],
              ["nba", "NBA"],
              ["nfl", "NFL"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sport === key}
              onClick={() => onSportChange(key)}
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
          label="Volume"
          value={formatMoney(overview.wagered)}
          sub={`Returned ${formatMoney(overview.returned)} across ${overview.settledSlips} slips`}
        />
      </div>

      {/* Hit Rate by Market */}
      <section aria-labelledby="my-markets-heading">
        <h2 id="my-markets-heading" className="font-heading type-tagline font-semibold">
          Hit rate by market
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Which props you actually cash on (settled non-voided legs).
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
                  <th className="hidden px-3 py-2 text-left font-normal sm:table-cell">Bar</th>
                  <th className="px-3 py-2 text-right font-normal">Over</th>
                  <th className="px-3 py-2 text-right font-normal">Under</th>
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
                    <td className="hidden w-36 px-3 py-2 sm:table-cell">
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MVPs & Traps */}
      <section aria-labelledby="my-players-heading">
        <h2 id="my-players-heading" className="font-heading type-tagline font-semibold">
          Your MVPs &amp; slip killers
        </h2>
        <p className="mt-1 type-caption text-muted-foreground">
          Players with at least 2 settled legs—good candidates for your watchlist or blacklist.
        </p>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <PlayerEdgeCard title="Cash cows" empty="No players with 2+ hits at ≥50% yet." players={data.mvps} positive />
          <PlayerEdgeCard title="Traps" empty="No repeat slip killers yet." players={data.traps} positive={false} />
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
}: {
  title: string;
  empty: string;
  players: PlayerEdge[];
  positive: boolean;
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
          {players.map((p) => (
            <li key={`${p.sport}:${p.athleteId}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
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
              <div className="shrink-0 text-right tabular-nums">
                <Badge
                  variant="outline"
                  className={cn(
                    "font-semibold",
                    positive ? "border-hit/40 text-hit" : "border-miss/40 text-miss",
                  )}
                >
                  {p.hits}/{p.legs} ({pct(p.hitRate)})
                </Badge>
              </div>
            </li>
          ))}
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
