"use client";

import { AlertTriangle, Circle, CircleCheck, CircleX, Sparkles } from "lucide-react";
import { useState } from "react";
import { PlayerLink } from "@/components/player-link";
import { PinTargetButton } from "@/components/quick-actions";
import { Badge } from "@/components/ui/badge";
import type { TargetRow } from "@/lib/db";
import type { ObviousScorer, ObviousScorersReport } from "@/lib/obvious";
import { cn } from "@/lib/utils";

type WindowFilter = "all" | "sun1" | "sun4" | "daytime";
type PosFilter = "all" | "RB" | "WR" | "TE";

const WINDOW_OPTIONS: { key: WindowFilter; label: string; title: string }[] = [
  { key: "all", label: "All", title: "Show every kickoff time" },
  { key: "sun1", label: "1 PM", title: "Show only Sunday 1 PM games" },
  { key: "sun4", label: "4 PM", title: "Show only Sunday 4 PM games" },
  { key: "daytime", label: "Daytime", title: "Show Sunday 1 PM and 4 PM games" },
];

const POS_OPTIONS: { key: PosFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "RB", label: "RB" },
  { key: "WR", label: "WR" },
  { key: "TE", label: "TE" },
];

function formatKickoff(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
}

function summarize(players: ObviousScorer[]) {
  const hits = players.filter((p) => p.status === "hit").length;
  const decided = players.filter((p) => p.status === "hit" || p.status === "missed").length;
  const started = players.filter((p) => p.status !== "pending").length;
  return { total: players.length, hits, decided, started };
}

function injuryTone(status: string) {
  const s = status.toLowerCase();
  return s.includes("out") || s.includes("doubt") || s.includes("ir")
    ? "border-miss/40 text-miss"
    : "border-amber-500/40 text-amber-400";
}

export function ObviousScorersView({
  report,
  targets,
  onTargetAdded,
  onTargetRemoved,
}: {
  report: ObviousScorersReport;
  targets: TargetRow[];
  onTargetAdded?: (target: TargetRow) => void;
  onTargetRemoved?: (id: string | null) => void;
}) {
  const [windowFilter, setWindowFilter] = useState<WindowFilter>("all");
  const [posFilter, setPosFilter] = useState<PosFilter>("all");
  const [healthyOnly, setHealthyOnly] = useState(false);
  const [zeroLastWeek, setZeroLastWeek] = useState(false);
  const [indoorOnly, setIndoorOnly] = useState(false);

  const filtered = report.players.filter((p) => {
    if (windowFilter === "sun1" && p.window !== "sun1") return false;
    if (windowFilter === "sun4" && p.window !== "sun4") return false;
    if (windowFilter === "daytime" && p.window !== "sun1" && p.window !== "sun4") return false;
    if (posFilter !== "all" && p.position !== posFilter) return false;
    if (healthyOnly && (p.injuryStatus !== null || p.missedLastWeek)) return false;
    if (zeroLastWeek && (p.scoredLastWeek || p.missedLastWeek)) return false;
    if (indoorOnly && !p.indoor) return false;
    return true;
  });

  const green = filtered.filter((p) => p.tier === "green");
  const trap = filtered.filter((p) => p.tier === "trap");

  const allStats = summarize(filtered);
  const greenStats = summarize(green);
  const trapStats = summarize(trap);

  const findTargetId = (athleteId: string) =>
    targets.find((t) => t.kind === "player" && t.athlete_id === athleteId && t.market === "touchdowns")?.id ?? null;

  if (report.players.length === 0) {
    return (
      <section aria-labelledby="obvious-heading">
        <h2 id="obvious-heading" className="score-heading">
          Obvious scorers
        </h2>
        <p className="mt-4 type-caption text-muted-foreground">
          Not enough prior-week data yet for Week {report.week} (available starting Week 4 once earlier box scores are cached).
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="obvious-heading" className="space-y-6">
      {/* Header + live accountability summary */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="obvious-heading" className="score-heading">
            Obvious scorers
            <span className="type-caption font-normal text-muted-foreground tabular-nums">
              {filtered.length} of {report.players.length}
            </span>
          </h2>
          <p className="mt-1 max-w-2xl type-caption text-muted-foreground">
            Ranked strictly from games before Week {report.week} (through Week {report.throughPriorWeek})—split into
            favorable environments vs. tough matchups and graded live so hindsight doesn&apos;t lie.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 type-fine tabular-nums">
          <SummaryPill
            label="Overall"
            stats={allStats}
            tone="neutral"
          />
          <SummaryPill
            label="Green light"
            stats={greenStats}
            tone="good"
          />
          <SummaryPill
            label="Trap"
            stats={trapStats}
            tone="bad"
          />
        </div>
      </div>

      {/* Quick filter bar */}
      <div className="flex flex-wrap items-center gap-2 type-fine">
        <div role="group" aria-label="Kickoff window" className="inline-flex rounded-full border bg-card p-0.5">
          {WINDOW_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={windowFilter === opt.key}
              onClick={() => setWindowFilter(opt.key)}
              title={opt.title}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-1 transition-colors",
                windowFilter === opt.key
                  ? "bg-secondary font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Position" className="inline-flex rounded-full border bg-card p-0.5">
          {POS_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={posFilter === opt.key}
              onClick={() => setPosFilter(opt.key)}
              title={opt.key === "all" ? "Show every position" : `Show only ${opt.label}s`}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-1 transition-colors",
                posFilter === opt.key
                  ? "bg-secondary font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <TogglePill active={healthyOnly} onClick={() => setHealthyOnly((v) => !v)} title="Only players with no injury listed who played last week">
          Healthy
        </TogglePill>
        <TogglePill active={zeroLastWeek} onClick={() => setZeroLastWeek((v) => !v)} title="Only players who played last week and didn't score">
          0 TD last wk
        </TogglePill>
        <TogglePill active={indoorOnly} onClick={() => setIndoorOnly((v) => !v)} title="Only players in indoor games">
          Indoor
        </TogglePill>
      </div>

      {filtered.length === 0 ? (
        <p className="py-12 text-center type-caption text-muted-foreground">
          No obvious scorers match those filters.
        </p>
      ) : (
        <div className="space-y-8">
          {/* Green Light bucket */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="flex items-center gap-2 font-heading type-tagline font-semibold text-hit">
                <Sparkles className="size-4" />
                Green light
                <span className="font-sans type-caption font-normal text-muted-foreground tabular-nums">
                  {green.length} {green.length === 1 ? "player" : "players"}
                  {greenStats.started > 0 && ` · ${greenStats.hits}/${greenStats.started} hit`}
                </span>
              </h3>
              <span className="type-fine text-muted-foreground">
                Elite prior TD rate + friendly implied total, indoor WR boost, or soft L5 defense
              </span>
            </div>
            {green.length === 0 ? (
              <p className="mt-3 type-caption text-muted-foreground">No green-light players match the active filters.</p>
            ) : (
              <ul className="scores-grid mt-3">
                {green.map((p) => (
                  <ObviousCard
                    key={p.athleteId}
                    player={p}
                    targetId={findTargetId(p.athleteId)}
                    onTargetAdded={onTargetAdded}
                    onTargetRemoved={onTargetRemoved}
                  />
                ))}
              </ul>
            )}
          </div>

          {/* Trap Matchup bucket */}
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="flex items-center gap-2 font-heading type-tagline font-semibold text-miss">
                <AlertTriangle className="size-4" />
                Trap matchups
                <span className="font-sans type-caption font-normal text-muted-foreground tabular-nums">
                  {trap.length} {trap.length === 1 ? "player" : "players"}
                  {trapStats.started > 0 && ` · ${trapStats.hits}/${trapStats.started} hit`}
                </span>
              </h3>
              <span className="type-fine text-muted-foreground">
                Big-name scorers facing stingy L5 defenses, low implied totals, or big-dog RB scripts
              </span>
            </div>
            {trap.length === 0 ? (
              <p className="mt-3 type-caption text-muted-foreground">No trap-matchup players match the active filters.</p>
            ) : (
              <ul className="scores-grid mt-3">
                {trap.map((p) => (
                  <ObviousCard
                    key={p.athleteId}
                    player={p}
                    targetId={findTargetId(p.athleteId)}
                    onTargetAdded={onTargetAdded}
                    onTargetRemoved={onTargetRemoved}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function SummaryPill({
  label,
  stats,
  tone,
}: {
  label: string;
  stats: ReturnType<typeof summarize>;
  tone: "good" | "bad" | "neutral";
}) {
  const pct = stats.started > 0 ? Math.round((stats.hits / stats.started) * 100) : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1",
        tone === "good"
          ? "border-hit/30 bg-hit/10 text-hit"
          : tone === "bad"
            ? "border-miss/30 bg-miss/10 text-miss"
            : "border-border bg-card text-foreground",
      )}
    >
      <span className="opacity-80">{label}</span>
      <span className="font-semibold">
        {stats.started > 0 ? `${stats.hits}/${stats.started} (${pct}%)` : stats.total}
      </span>
    </span>
  );
}

function TogglePill({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      title={title}
      className={cn(
        "cursor-pointer rounded-full border px-3 py-1 font-medium transition-colors",
        active
          ? "border-primary/50 bg-primary/15 text-primary"
          : "border-border bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function StatusMark({ player }: { player: ObviousScorer }) {
  if (player.status === "hit") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hit/15 px-2 py-0.5 type-fine font-semibold text-hit tabular-nums">
        <CircleCheck className="size-3.5" />
        {player.touchdowns} TD
      </span>
    );
  }
  if (player.status === "missed") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-miss/15 px-2 py-0.5 type-fine font-semibold text-miss tabular-nums">
        <CircleX className="size-3.5" />0 TD
      </span>
    );
  }
  if (player.status === "live") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 type-fine font-semibold text-primary">
        <Circle className="size-3 animate-pulse" />
        Live
      </span>
    );
  }
  return (
    <span className="shrink-0 type-fine text-muted-foreground tabular-nums">{formatKickoff(player.kickoff)}</span>
  );
}

function ObviousCard({
  player: p,
  targetId,
  onTargetAdded,
  onTargetRemoved,
}: {
  player: ObviousScorer;
  targetId: string | null;
  onTargetAdded?: (target: TargetRow) => void;
  onTargetRemoved?: (id: string | null) => void;
}) {
  const volText =
    p.position === "RB"
      ? `${p.l5RushAttPerGame}a / ${p.l5TargetsPerGame}t`
      : `${p.l5TargetsPerGame} tgt/g`;

  return (
    <li
      className={cn(
        "score-tile flex flex-col gap-2.5 border-l-2",
        p.status === "hit"
          ? "border-l-hit"
          : p.status === "missed"
            ? "border-l-miss/70"
            : p.tier === "green"
              ? "border-l-hit/40"
              : "border-l-miss/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={p.headshot ?? ""}
            alt=""
            width={40}
            height={40}
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            className="size-10 shrink-0 rounded-full bg-secondary object-cover"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="type-fine font-semibold text-muted-foreground tabular-nums">#{p.rank}</span>
              <span className="truncate font-semibold text-foreground">
                <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
              </span>
              {p.injuryStatus && (
                <Badge variant="outline" className={cn("px-1.5 py-0 type-fine font-normal", injuryTone(p.injuryStatus))}>
                  {p.injuryStatus}
                </Badge>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 type-fine text-muted-foreground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/team-logos/nfl/${p.team.toLowerCase()}.png`}
                alt=""
                width={14}
                height={14}
                onError={(e) => (e.currentTarget.hidden = true)}
                className="size-3.5 shrink-0 object-contain"
              />
              <span>
                {p.position} · {p.team} vs {p.opponent}
              </span>
              {p.indoor && <span className="rounded bg-secondary px-1 py-0 text-[10px] uppercase">Indoor</span>}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <StatusMark player={p} />
          <PinTargetButton
            compact
            targetId={targetId}
            onPinned={onTargetAdded}
            onUnpinned={onTargetRemoved}
            payload={{
              sport: "nfl",
              kind: "player",
              strategy: "obvious_td",
              athleteId: p.athleteId,
              playerName: p.name,
              team: p.team,
              opponent: p.opponent,
              eventId: p.eventId,
              gameLabel: p.gameLabel,
              market: "touchdowns",
              direction: "over",
              note: `Obvious #${p.rank} (${p.tier === "green" ? "Green light" : "Trap"}): ${p.priorTdGames}/${p.priorGames} gms (${p.priorTds} TD) vs ${p.opponent}`,
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 type-fine text-muted-foreground tabular-nums">
        <span>
          Prior <span className="font-semibold text-foreground">{p.priorTdGames}/{p.priorGames}</span> ({Math.round(p.priorTdRate * 100)}%, {p.priorTds} TD)
        </span>
        <span>
          L5 <span className="font-medium text-foreground">{p.l5TdGames}/{p.l5Games}</span> · {volText}
        </span>
      </div>

      {p.signals.length > 0 && (
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-0.5">
          {p.signals.map((sig) => (
            <span
              key={sig.text}
              className={cn(
                "inline-flex items-center rounded-md border px-1.5 py-0 type-fine tabular-nums",
                sig.tone === "good"
                  ? "border-hit/30 bg-hit/10 text-hit"
                  : sig.tone === "bad"
                    ? "border-miss/30 bg-miss/10 text-miss"
                    : "border-border bg-secondary/60 text-muted-foreground",
              )}
            >
              {sig.text}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}
