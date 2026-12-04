"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader, PanelHeader, SectionNav } from "@/components/section-nav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Sidebar, SidebarContent, SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { PlayerLink } from "@/components/player-link";
import { useStoredFlag } from "@/hooks/use-stored-flag";
import { cn } from "@/lib/utils";
import type { BlacklistedPlayer, WatchLine, WatchPlayer, Watchlist as WatchlistData } from "@/lib/watchlist";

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
  const [data, setData] = useState<WatchlistData | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  // Shares the board's setting, so the panel stays open or closed when switching sections.
  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);
  const playing = data?.players.filter((p) => p.game).length ?? 0;

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <Sidebar>
        <PanelHeader live={anyLive} fetchedAt={data?.fetchedAt ?? null} />
        <SidebarContent>
          <SectionNav />
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <section className="px-5 pt-16 pb-20 md:pt-8 xl:pt-2">
          <div className="mx-auto w-full max-w-[1320px]">
            <PageHeader>
              <div className="flex items-center gap-3">
                <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
                <h1 className="min-w-0 font-heading type-display sm:type-hero">Watchlist.</h1>
              </div>

              {data && data.players.length > 0 && (
                <p className="mt-3 type-caption text-muted-foreground">
                  NBA · {data.date ? new Date(`${data.date}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) : "Today"} ·{" "}
                  <span className="tabular-nums">
                    {playing} of {data.players.length}
                  </span>{" "}
                  playing today
                </p>
              )}
            </PageHeader>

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

            {data && data.players.length === 0 && (
              <p className="py-32 text-center type-caption text-muted-foreground">
                No players yet. Ask <code className="font-mono">/parlay</code> in Claude Code to add some to your watchlist.
              </p>
            )}

            {data && data.players.length > 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                {data.players.map((player) => (
                  <PlayerCard key={player.athleteId} player={player} />
                ))}
              </div>
            )}

            {data && data.blacklist.length > 0 && <Blacklist players={data.blacklist} />}
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}

// Players /parlay never proposes. Just who they are and why; no stats, since they're not being bet.
function Blacklist({ players }: { players: BlacklistedPlayer[] }) {
  return (
    <section aria-labelledby="blacklist-heading" className="mt-10">
      <h2 id="blacklist-heading" className="font-heading type-tagline font-semibold">
        Blacklist
      </h2>
      <p className="mt-1 mb-4 type-caption text-muted-foreground">Never proposed in a parlay.</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {players.map((player) => (
          <li key={player.athleteId} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card px-4 py-3">
            <Avatar className="size-9 bg-muted">
              <AvatarImage src={player.headshot ?? player.teamLogo} alt="" />
              <AvatarFallback className="type-fine font-semibold">{initials(player.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate type-caption font-semibold">
                <PlayerLink href={player.espnUrl}>{player.name}</PlayerLink>
              </p>
              <p className="flex min-w-0 items-center gap-1.5 type-fine text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={player.teamLogo} alt="" className="size-4 shrink-0 object-contain" />
                <span className="truncate">{[player.position, player.team, player.notes].filter(Boolean).join(" · ")}</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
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

function PlayerCard({ player }: { player: WatchPlayer }) {
  const { game, line, injury, averages } = player;
  const out = injury?.status === "Out";

  return (
    <article className="flex flex-col rounded-xl border bg-card">
      <header className="flex items-center gap-3 border-b px-5 py-4">
        <Avatar className="size-11 bg-muted">
          <AvatarImage src={player.headshot ?? player.teamLogo} alt="" />
          <AvatarFallback className="font-semibold">{initials(player.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="truncate type-caption font-semibold">
            <PlayerLink href={player.espnUrl}>{player.name}</PlayerLink>
          </h2>
          <p className="flex items-center gap-1.5 type-fine text-muted-foreground">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={player.teamLogo} alt="" className="size-4 object-contain" />
            {[player.position, player.team, game?.matchup].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <GameBadge player={player} />
          {injury && (
            <Badge variant="outline" className={cn(out ? "border-destructive/40 text-destructive" : "text-muted-foreground")}>
              {injury.status}
              {injury.detail ? ` · ${injury.detail}` : ""}
            </Badge>
          )}
        </div>
      </header>

      {game && game.state !== "pre" && (
        <div className="border-b px-5 py-4">
          <p className="mb-2 type-fine text-muted-foreground">
            Today · {[game.score, game.detail].filter(Boolean).join(" · ")}
          </p>
          {line ? (
            <StatRow values={line} highlight={game.state === "in"} />
          ) : (
            <p className="type-caption text-muted-foreground">Hasn&rsquo;t played</p>
          )}
        </div>
      )}

      {averages && (
        <div className="px-5 py-4">
          <p className="mb-2 type-fine text-muted-foreground">
            Last {averages.games} avg · <span className="tabular-nums">{formatAverage(averages.minutes)}</span> min
          </p>
          <StatRow values={averages} format={formatAverage} />
        </div>
      )}

      {player.recent.length > 0 && (
        <div className="overflow-x-auto border-t px-5 py-3">
          <table className="w-full type-fine tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 pr-2 text-left font-normal">Game</th>
                {COLUMNS.slice(0, 4).map((c) => (
                  <th key={c.key} className="px-1.5 py-1 text-right font-normal">
                    {c.label}
                  </th>
                ))}
                <th className="py-1 pl-1.5 text-right font-normal">MIN</th>
              </tr>
            </thead>
            <tbody>
              {player.recent.map((g, i) => (
                <tr key={`${g.date}-${i}`} className="border-t border-border/50">
                  <td className="py-1.5 pr-2 whitespace-nowrap text-muted-foreground">
                    {g.date ? `${formatDay(g.date)} ` : ""}
                    {g.opponent}
                    {g.result ? ` · ${g.result.split(" ")[0]}` : ""}
                  </td>
                  {COLUMNS.slice(0, 4).map((c) => (
                    <td key={c.key} className="px-1.5 py-1.5 text-right">
                      {g.line[c.key]}
                    </td>
                  ))}
                  <td className="py-1.5 pl-1.5 text-right text-muted-foreground">{g.minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {player.notes && <p className="border-t px-5 py-3 type-fine text-muted-foreground">{player.notes}</p>}
    </article>
  );
}

function StatRow({ values, format = String, highlight = false }: { values: WatchLine; format?: (n: number) => string; highlight?: boolean }) {
  return (
    <dl className="grid grid-cols-6 gap-2">
      {COLUMNS.map((c) => (
        <div key={c.key}>
          <dt className="type-fine text-muted-foreground">{c.label}</dt>
          <dd className={cn("font-heading type-tagline font-semibold tabular-nums", highlight && "text-primary")}>{format(values[c.key])}</dd>
        </div>
      ))}
    </dl>
  );
}
