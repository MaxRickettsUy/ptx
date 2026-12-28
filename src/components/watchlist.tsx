"use client";

import { Check, Copy, Pin, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SportsBanner } from "@/components/board-banner";
import { useDesign } from "@/components/design";
import { PlayerLink } from "@/components/player-link";
import { strategyLabel } from "@/components/quick-actions";
import { PageHeader, PanelHeader, SectionNav } from "@/components/section-nav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Sidebar, SidebarContent, SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useStoredFlag } from "@/hooks/use-stored-flag";
import type { TargetRow } from "@/lib/db";
import type { Sport } from "@/lib/stats";
import { cn } from "@/lib/utils";
import type { ListedPlayer, WatchLine, WatchPlayer, Watchlist as WatchlistData } from "@/lib/watchlist";

const LIVE_POLL_MS = 15_000;
const IDLE_POLL_MS = 60_000;

const COLUMNS: { key: keyof WatchLine; label: string }[] = [
  { key: "pts", label: "PTS" },
  { key: "reb", label: "REB" },
  { key: "ast", label: "AST" },
  { key: "threes", label: "3PM" },
  { key: "stl", label: "STL" },
  { key: "blk", label: "BLK" },
];

const formatAverage = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const formatTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const formatDay = (iso: string) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });

export function Watchlist() {
  const classic = useDesign() === "classic";
  const [data, setData] = useState<WatchlistData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedBrief, setCopiedBrief] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/watchlist", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setData(body);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const anyLive = data?.anyLive ?? false;
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, anyLive ? LIVE_POLL_MS : IDLE_POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, anyLive]);

  async function archiveTarget(id: string) {
    const res = await fetch(`/api/targets?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) void refresh();
  }

  async function removePlayer(list: "watchlist" | "blacklist", sport: Sport, athleteId: string) {
    const res = await fetch("/api/watchlist", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ list, sport, athleteId }),
    });
    if (res.ok) void refresh();
  }

  async function copyGameDayBrief() {
    if (!data || data.targets.length === 0) return;
    const lines = data.targets.map((t) => {
      const tag = strategyLabel(t.strategy);
      const who =
        t.kind === "player"
          ? `${t.player_name ?? "Player"}${t.team_abbr ? ` (${t.team_abbr})` : ""}`
          : t.kind === "team"
            ? `${t.team_abbr} team stack${t.opponent_abbr ? ` vs ${t.opponent_abbr}` : ""}`
            : t.game_label ?? `${t.team_abbr ?? ""} @ ${t.opponent_abbr ?? ""}`;
      return `- [${t.sport.toUpperCase()}${tag ? ` · ${tag}` : ""}] ${who}${t.market ? ` (${t.direction ?? "over"} ${t.market})` : ""}${t.note ? ` — ${t.note}` : ""}`;
    });
    const brief = `/parlay — build game-day candidate slips from my pinned targets (check get_targets, get_my_parlay_stats, and latest injuries first):\n${lines.join("\n")}`;
    await navigator.clipboard.writeText(brief).catch(() => {});
    setCopiedBrief(true);
    setTimeout(() => setCopiedBrief(false), 2000);
  }

  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);
  const playing = data?.players.filter((p) => p.game).length ?? 0;
  const targets = data?.targets ?? [];
  const nflPlayers = data?.nflPlayers ?? [];

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <Sidebar>
        <PanelHeader live={anyLive} fetchedAt={data?.fetchedAt ?? null} />
        <SidebarContent>
          <SectionNav />
        </SidebarContent>
      </Sidebar>
      <SidebarInset className={classic ? undefined : "arena"}>
        {!classic && (
          <SportsBanner label="Targets & watchlist" title="Watchlist" football={targets.some((t) => t.sport === "nfl")} navigation={null}>
            {data && (
              <dl className="day-totals">
                <div><dt>Targets</dt><dd>{targets.length}</dd></div>
                <div><dt>NBA today</dt><dd>{playing}<span>/{data.players.length}</span></dd></div>
                <div><dt>NFL watch</dt><dd>{nflPlayers.length}</dd></div>
              </dl>
            )}
          </SportsBanner>
        )}

        <section className={classic ? "px-5 pt-16 pb-20 md:pt-8 xl:pt-2" : "min-h-0 flex-1 overflow-y-auto px-1 -mx-1"}>
          <div className={classic ? "mx-auto w-full max-w-[1320px] space-y-10" : "mx-auto w-full max-w-[1550px] space-y-8 pt-1 pb-12"}>
            {classic && (
              <PageHeader>
                <div className="flex items-center gap-3">
                  <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
                  <h1 className="min-w-0 font-heading type-display sm:type-hero">Watchlist.</h1>
                </div>
                {data && (
                  <p className="mt-3 type-caption text-muted-foreground">
                    {targets.length} pinned targets · NBA {playing}/{data.players.length} playing · NFL {nflPlayers.length} watched
                  </p>
                )}
              </PageHeader>
            )}

            {error && (
              <p className="mb-4 max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                {data ? error : `Couldn't load the watchlist: ${error}`}
              </p>
            )}

            {data && data.problems.length > 0 && (
              <ul className="mb-4 grid max-w-xl gap-1 rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                {data.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            )}

            {!data && !error && <p className="py-32 text-center type-caption text-muted-foreground">Loading watchlist…</p>}

            {/* Game-Day Targets Queue */}
            {data && (
              <section aria-labelledby="targets-heading">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 id="targets-heading" className="flex items-center gap-2 font-heading type-tagline font-semibold">
                      <Pin className="size-4 text-primary" />
                      Game-day targets
                    </h2>
                    <p className="mt-1 type-caption text-muted-foreground">
                      Players, 3-TD team stacks, and 2+2 shootouts pinned from Stats &amp; Lab. <code className="font-mono">/parlay</code> reads these automatically.
                    </p>
                  </div>
                  {targets.length > 0 && (
                    <button
                      type="button"
                      onClick={copyGameDayBrief}
                      title="Copy a /parlay prompt built from these targets"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-1.5 type-caption font-medium text-primary transition-colors hover:bg-primary/20"
                    >
                      {copiedBrief ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      {copiedBrief ? "Copied /parlay brief" : "Copy /parlay brief"}
                    </button>
                  )}
                </div>

                {targets.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed bg-card/60 px-4 py-3 type-caption text-muted-foreground">
                    No pinned targets yet. Click <span className="font-medium text-foreground">Pin</span> on any player, 3-TD team, or 2+2 shootout game in{" "}
                    <span className="font-medium text-foreground">Stats</span> to queue ideas for game day.
                  </p>
                ) : (
                  <ul className="mt-4 grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                    {targets.map((t) => (
                      <TargetCard key={t.id} target={t} onArchive={() => archiveTarget(t.id)} />
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* NBA Watchlist */}
            {data && (
              <section aria-labelledby="nba-watch-heading">
                <h2 id="nba-watch-heading" className="font-heading type-tagline font-semibold">
                  NBA watchlist
                </h2>
                <p className="mt-1 mb-4 type-caption text-muted-foreground">
                  {data.date
                    ? new Date(`${data.date}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
                    : "Today"}{" "}
                  · <span className="tabular-nums">{playing} of {data.players.length}</span> playing today
                </p>
                {data.players.length === 0 ? (
                  <p className="rounded-xl border bg-card px-5 py-8 text-center type-caption text-muted-foreground">
                    No NBA players watched yet. Add them from <span className="font-medium text-foreground">Stats</span> or <code className="font-mono">/parlay</code>.
                  </p>
                ) : (
                  <ul className="grid gap-2">
                    {data.players.map((player) => (
                      <PlayerRow
                        key={player.athleteId}
                        player={player}
                        onRemove={() => removePlayer("watchlist", "nba", player.athleteId)}
                      />
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* NFL Watchlist */}
            {data && nflPlayers.length > 0 && (
              <section aria-labelledby="nfl-watch-heading">
                <h2 id="nfl-watch-heading" className="font-heading type-tagline font-semibold">
                  NFL watchlist
                </h2>
                <p className="mt-1 mb-4 type-caption text-muted-foreground">Followed for weekly NFL slips and TD stacks.</p>
                <SimplePlayerList
                  players={nflPlayers}
                  onRemove={(p) => removePlayer("watchlist", p.sport, p.athleteId)}
                />
              </section>
            )}

            {/* Blacklist (NFL + NBA) */}
            {data && data.blacklist.length > 0 && (
              <section aria-labelledby="blacklist-heading">
                <h2 id="blacklist-heading" className="font-heading type-tagline font-semibold">
                  Blacklist
                </h2>
                <p className="mt-1 mb-4 type-caption text-muted-foreground">Never proposed in a parlay.</p>
                <SimplePlayerList
                  players={data.blacklist}
                  onRemove={(p) => removePlayer("blacklist", p.sport, p.athleteId)}
                />
              </section>
            )}
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}

function TargetCard({ target: t, onArchive }: { target: TargetRow; onArchive: () => void }) {
  const tag = strategyLabel(t.strategy);
  const title =
    t.kind === "player"
      ? t.player_name ?? "Player target"
      : t.kind === "team"
        ? `${t.team_abbr} · 3-TD Stack`
        : t.game_label ?? `${t.team_abbr ?? ""} @ ${t.opponent_abbr ?? ""}`;

  return (
    <li className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="uppercase type-fine">
            {t.sport}
          </Badge>
          {tag && (
            <Badge variant="outline" className="border-primary/40 type-fine text-primary">
              {tag}
            </Badge>
          )}
        </div>
        <button
          type="button"
          onClick={onArchive}
          title="Remove target"
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div>
        <p className="type-caption font-semibold text-foreground">{title}</p>
        {(t.team_abbr || t.game_label || t.market) && (
          <p className="mt-0.5 type-fine text-muted-foreground">
            {[
              t.kind === "player" && t.team_abbr,
              t.kind !== "game" && t.game_label,
              t.market && `${t.direction ?? "over"} ${t.market.replaceAll("_", " ")}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
      {t.note && <p className="mt-auto type-fine text-muted-foreground">{t.note}</p>}
    </li>
  );
}

function SimplePlayerList({ players, onRemove }: { players: ListedPlayer[]; onRemove: (p: ListedPlayer) => void }) {
  return (
    <ul className="grid gap-2 md:grid-cols-2">
      {players.map((player) => (
        <li key={`${player.sport}:${player.athleteId}`} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card px-4 py-3">
          <Avatar className="size-9 bg-muted">
            <AvatarImage src={player.headshot ?? player.teamLogo} alt="" />
            <AvatarFallback className="type-fine font-semibold">{initials(player.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate type-caption font-semibold">
              <PlayerLink href={player.espnUrl}>{player.name}</PlayerLink>
              <Badge variant="secondary" className="px-1.5 py-0 uppercase type-fine font-normal">
                {player.sport}
              </Badge>
            </p>
            <p className="flex min-w-0 items-center gap-1.5 type-fine text-muted-foreground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={player.teamLogo} alt="" className="size-4 shrink-0 object-contain" />
              <span className="truncate">{[player.position, player.team, player.notes].filter(Boolean).join(" · ")}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRemove(player)}
            title="Remove"
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function GameBadge({ player }: { player: WatchPlayer }) {
  const { game } = player;
  if (!game) return <Badge variant="outline" className="text-muted-foreground">No game</Badge>;
  if (game.state === "in")
    return (
      <Badge>
        <span className="size-1.5 animate-pulse-soft rounded-full bg-current" />
        Live
      </Badge>
    );
  if (game.state === "post") return <Badge variant="secondary" className="text-muted-foreground">Final</Badge>;
  return <Badge variant="outline">{formatTime(game.date)}</Badge>;
}

function PlayerRow({ player, onRemove }: { player: WatchPlayer; onRemove: () => void }) {
  const { game, line, injury, averages } = player;
  const out = injury?.status === "Out";
  const started = game && game.state !== "pre";
  const hasMore = player.recent.length > 0 || !!player.notes;

  return (
    <li className="rounded-xl border bg-card">
      <details className="group">
        <summary
          title={hasMore ? "Show or hide recent games and notes" : undefined}
          className={cn(
            "grid list-none items-center gap-x-8 gap-y-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_auto_auto] [&::-webkit-details-marker]:hidden",
            hasMore && "cursor-pointer",
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="size-11 bg-muted">
              <AvatarImage src={player.headshot ?? player.teamLogo} alt="" />
              <AvatarFallback className="font-semibold">{initials(player.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <h3 className="truncate type-caption font-semibold">
                <PlayerLink href={player.espnUrl}>{player.name}</PlayerLink>
              </h3>
              <p className="flex min-w-0 items-center gap-1.5 type-fine text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={player.teamLogo} alt="" className="size-4 shrink-0 object-contain" />
                <span className="truncate">
                  {[player.position, player.team, game?.matchup, started ? [game.score, game.detail].filter(Boolean).join(" ") : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              {injury && (
                <Badge variant="outline" className={cn(out ? "border-destructive/40 text-destructive" : "text-muted-foreground")}>
                  {injury.status}
                </Badge>
              )}
              <GameBadge player={player} />
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onRemove();
                }}
                title="Remove from watchlist"
                className="ml-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          <StatBlock label="Today">
            {line ? (
              <StatRow values={line} highlight={game?.state === "in"} />
            ) : (
              <p className="type-fine text-muted-foreground">{started ? "Hasn\u2019t played" : "\u2014"}</p>
            )}
          </StatBlock>

          <StatBlock
            label={
              averages ? (
                <>
                  Last {averages.games} avg · <span className="tabular-nums">{formatAverage(averages.minutes)}</span> min
                </>
              ) : (
                "Recent avg"
              )
            }
          >
            {averages ? <StatRow values={averages} format={formatAverage} /> : <p className="type-fine text-muted-foreground">&mdash;</p>}
          </StatBlock>
        </summary>

        {hasMore && (
          <div className="border-t px-5 py-3">
            {injury?.detail && <p className="mb-2 type-fine text-muted-foreground">{injury.detail}</p>}
            {player.notes && <p className="mb-3 type-fine text-muted-foreground">{player.notes}</p>}
            {player.recent.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full type-fine tabular-nums">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 pr-3 font-normal">Recent</th>
                      <th className="py-1 pr-3 font-normal">Min</th>
                      {COLUMNS.map((c) => (
                        <th key={c.key} className="px-2 py-1 text-right font-normal">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {player.recent.map((g, i) => (
                      <tr key={`${g.date}-${g.opponent}-${i}`} className="border-t border-border/50">
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          {g.date && <span className="mr-1.5 text-muted-foreground">{formatDay(g.date)}</span>}
                          {g.opponent}
                          {g.result && <span className="ml-1.5 text-muted-foreground">{g.result}</span>}
                        </td>
                        <td className="py-1.5 pr-3 text-muted-foreground">{g.minutes}</td>
                        {COLUMNS.map((c) => (
                          <td key={c.key} className="px-2 py-1.5 text-right">
                            {g.line[c.key]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </details>
    </li>
  );
}

function StatBlock({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-[260px]">
      <p className="mb-1.5 type-fine text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function StatRow({
  values,
  format = (n: number) => String(n),
  highlight = false,
}: {
  values: WatchLine;
  format?: (n: number) => string;
  highlight?: boolean;
}) {
  return (
    <dl className="grid grid-cols-6 gap-2 text-center tabular-nums">
      {COLUMNS.map((c) => (
        <div key={c.key}>
          <dt className="type-fine text-muted-foreground">{c.label}</dt>
          <dd className={cn("type-caption font-semibold", highlight && "text-primary")}>{format(values[c.key])}</dd>
        </div>
      ))}
    </dl>
  );
}
