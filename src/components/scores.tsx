"use client";

import {
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleX,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  Ticket,
} from "lucide-react";
import Link from "next/link";
import { SiClaude, SiGooglegemini } from "react-icons/si";
import { useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { SportsBanner } from "./board-banner";
import { useDesign } from "./design";
import { ObviousScorersView } from "@/components/obvious-scorers";
import { PanelHeader, SectionNav } from "@/components/section-nav";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PlayerLink } from "@/components/player-link";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useStoredFlag } from "@/hooks/use-stored-flag";
import type { TargetRow } from "@/lib/db";
import type { DayScores, ScoreGame, WeekScores } from "@/lib/espn";
import type { GameExposure } from "@/lib/exposure";
import type { ObviousScorersReport } from "@/lib/obvious";
import { impliedPoints } from "@/lib/odds";
import type { FirstTdScorer, Prediction, TdScorer } from "@/lib/scorers";
import type { Sport } from "@/lib/stats";
import type { TotalPick } from "@/lib/totals";
import { cn } from "@/lib/utils";

const LIVE_POLL_MS = 15_000;
const IDLE_POLL_MS = 60_000;

type NflScoresData = WeekScores & {
  sport: "nfl";
  fetchedAt: string;
  totalsProblem?: string | null;
  tdScorers?: { scorers: TdScorer[]; problem: string | null };
  distinctScorers?: Record<string, Record<string, number>>;
  predictions?: Prediction[];
  firstTd?: Record<string, FirstTdScorer | null>;
  totalPicks?: Record<string, TotalPick>;
  exposure?: Record<string, GameExposure>;
  obvious?: ObviousScorersReport | null;
  targets?: TargetRow[];
};

type NbaScoresData = DayScores & {
  sport: "nba";
  fetchedAt: string;
  exposure?: Record<string, GameExposure>;
};

type ScoresData = NflScoresData | NbaScoresData;

type Sort = "live" | "kickoff" | "most" | "fewest";
type ScoresTab = "games" | "picks" | "touchdowns" | "obvious";

const SORTS: Sort[] = ["live", "kickoff", "most", "fewest"];
const SORT_LABELS: Record<Sort, string> = {
  live: "Live first",
  kickoff: "Kickoff",
  most: "Most points",
  fewest: "Fewest points",
};
const SORT_HINTS: Record<Sort, string> = {
  live: "Put live games first",
  kickoff: "Sort by kickoff time",
  most: "Put the highest-scoring games first",
  fewest: "Put the lowest-scoring games first",
};

const STATE_ORDER = { in: 0, pre: 1, post: 2 } as const;

function sortGames(games: ScoreGame[], sort: Sort): ScoreGame[] {
  const kickoff = (a: ScoreGame, b: ScoreGame) => Date.parse(a.date) - Date.parse(b.date);
  if (sort === "kickoff") return [...games].sort(kickoff);
  if (sort === "live") {
    return [...games].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || kickoff(a, b));
  }
  const sign = sort === "most" ? -1 : 1;
  return [...games].sort((a, b) => {
    const aPre = a.state === "pre";
    const bPre = b.state === "pre";
    if (aPre !== bPre) return aPre ? 1 : -1;
    if (aPre) return kickoff(a, b);
    return sign * (a.total - b.total) || kickoff(a, b);
  });
}

function shiftDate(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function formatDayHeading(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function formatSpreadLabel(game: ScoreGame): string | null {
  if (game.spread === null) return null;
  if (game.spread === 0) return "PK";
  if (game.spread < 0) return `${game.home.abbr} ${game.spread}`;
  return `${game.away.abbr} -${game.spread}`;
}

export function Scores() {
  const classic = useDesign() === "classic";
  const params = useSearchParams();
  const sport: Sport = params.get("sport") === "nba" ? "nba" : "nfl";
  const rawWeek = params.get("week") ?? "";
  const rawDate = params.get("date") ?? "";
  const requestedWeek = sport === "nfl" && rawWeek ? rawWeek : null;
  const requestedDate = sport === "nba" && rawDate ? rawDate : null;
  const sort: Sort = SORTS.find((s) => s === params.get("sort")) ?? "live";
  const scoreBody = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<ScoresTab>("games");
  const [onlyMyGames, setOnlyMyGames] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [data, setData] = useState<ScoresData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    scoreBody.current?.scrollTo(0, 0);
  }, [sort, requestedWeek, requestedDate, sport, tab]);

  const loadScores = useCallback(async (activeSport: Sport, weekParam: string | null, dateParam: string | null, force = false) => {
    setLoading(true);
    try {
      if (activeSport === "nba") {
        const query = dateParam ? `?sport=nba&date=${encodeURIComponent(dateParam)}` : "?sport=nba";
        const res = await fetch(`/api/scores${query}`, {
          method: force ? "POST" : "GET",
          cache: "no-store",
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
        setData(body);
        setError(null);
        return;
      }

      // Fast scoreboard paint first, then hydrate TD scorers/first-TDs/predictions in parallel.
      const fastQuery = weekParam ? `?fast=1&week=${encodeURIComponent(weekParam)}` : "?fast=1";
      const fastRes = await fetch(`/api/scores${fastQuery}`, {
        method: force ? "POST" : "GET",
        cache: "no-store",
      });
      const fastBody = (await fastRes.json()) as NflScoresData & { error?: string };
      if (!fastRes.ok) throw new Error(fastBody.error ?? `Request failed (${fastRes.status})`);

      setData((prev) => {
        const sameWeek = prev && prev.sport === "nfl" && prev.week === fastBody.week;
        return {
          ...fastBody,
          tdScorers: sameWeek ? prev.tdScorers : undefined,
          distinctScorers: sameWeek ? prev.distinctScorers : undefined,
          firstTd: sameWeek ? prev.firstTd : undefined,
          predictions: sameWeek ? prev.predictions : undefined,
          obvious: sameWeek ? prev.obvious : undefined,
          targets: sameWeek ? prev.targets : undefined,
        };
      });
      setError(null);

      const scorerWeek = weekParam || String(fastBody.week);
      const scorerRes = await fetch(`/api/scores/scorers?week=${encodeURIComponent(scorerWeek)}`, { cache: "no-store" });
      if (scorerRes.ok) {
        const extra = await scorerRes.json();
        setData((prev) => {
          if (!prev || prev.sport !== "nfl" || prev.week !== extra.week) return prev;
          return {
            ...prev,
            tdScorers: extra.tdScorers,
            distinctScorers: extra.distinctScorers,
            firstTd: extra.firstTd,
            predictions: extra.predictions,
            obvious: extra.obvious,
            targets: extra.targets,
          };
        });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [setData]);

  const anyLive = data?.games.some((g) => g.state === "in") ?? false;
  useEffect(() => {
    const refresh = () => void loadScores(sport, requestedWeek, requestedDate, false);
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, anyLive ? LIVE_POLL_MS : IDLE_POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadScores, sport, requestedWeek, requestedDate, anyLive]);

  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);

  const matchedData = data && data.sport === sport ? data : null;
  const nflData = matchedData?.sport === "nfl" ? matchedData : null;
  const nbaData = matchedData?.sport === "nba" ? matchedData : null;

  const isStale =
    !matchedData ||
    (sport === "nfl" && requestedWeek !== null && nflData && String(nflData.week) !== requestedWeek) ||
    (sport === "nba" && requestedDate !== null && nbaData && nbaData.date !== requestedDate);

  const href = (opts: { sport?: Sport; week?: number | null; date?: string | null; sort?: Sort }) => {
    const nextSport = opts.sport ?? sport;
    const query = new URLSearchParams();
    if (nextSport === "nba") {
      query.set("sport", "nba");
      if (opts.date) query.set("date", opts.date);
    } else if (opts.week !== undefined && opts.week !== null) {
      query.set("week", String(opts.week));
    }
    const nextSort = opts.sort ?? sort;
    if (nextSort !== "live") query.set("sort", nextSort);
    const text = query.toString();
    return text ? `/scores?${text}` : "/scores";
  };

  const exposure = matchedData?.exposure ?? {};
  const myGameCount = matchedData ? matchedData.games.filter((g) => Boolean(exposure[g.id])).length : 0;
  const rawGames = matchedData ? sortGames(matchedData.games, sort) : [];
  const visibleGames = onlyMyGames && myGameCount > 0 ? rawGames.filter((g) => Boolean(exposure[g.id])) : rawGames;
  const selectedGame = matchedData?.games.find((g) => g.id === selectedGameId) ?? null;

  // Week O/U summary for the NFL banner
  const finalWithLines = (nflData?.games ?? []).filter((g) => g.state === "post" && g.overUnder !== null);
  const oversHit = finalWithLines.filter((g) => g.total > (g.overUnder ?? 0)).length;
  const undersHit = finalWithLines.filter((g) => g.total < (g.overUnder ?? 0)).length;

  const predictionsCount = nflData?.predictions?.length ?? 0;
  const totalPicksCount = Object.keys(nflData?.totalPicks ?? {}).length;
  const tdCount = nflData?.tdScorers?.scorers.length ?? 0;
  const obviousPlayers = nflData?.obvious?.players ?? [];
  const obviousHits = obviousPlayers.filter((p) => p.status === "hit").length;
  const obviousStarted = obviousPlayers.filter((p) => p.status !== "pending").length;
  const obviousBadge = obviousStarted > 0 ? `${obviousHits}/${obviousStarted}` : obviousPlayers.length > 0 ? String(obviousPlayers.length) : null;

  function handleTargetAdded(target: TargetRow) {
    setData((prev) => {
      if (!prev || prev.sport !== "nfl") return prev;
      const existing = prev.targets ?? [];
      return { ...prev, targets: [target, ...existing.filter((t) => t.id !== target.id)] };
    });
  }

  function handleTargetRemoved(id: string | null) {
    if (!id) return;
    setData((prev) => {
      if (!prev || prev.sport !== "nfl") return prev;
      return { ...prev, targets: (prev.targets ?? []).filter((t) => t.id !== id) };
    });
  }

  const title =
    sport === "nba"
      ? nbaData
        ? formatDayHeading(nbaData.date)
        : "NBA Scores"
      : nflData
        ? nflData.weekLabel
        : "Scores";

  const navSteps =
    sport === "nfl" && nflData ? (
      <WeekSteps
        week={nflData.week}
        maxWeek={22}
        linkTo={(week) => href({ sport: "nfl", week })}
        className={classic ? "ml-auto" : "date-links"}
      />
    ) : sport === "nba" && nbaData ? (
      <DaySteps
        date={nbaData.date}
        linkTo={(date) => href({ sport: "nba", date })}
        className={classic ? "ml-auto" : "date-links"}
      />
    ) : null;

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <ScoresPanel
        sport={sport}
        nflData={nflData}
        nbaData={nbaData}
        anyLive={anyLive}
        nflHref={(week) => href({ sport: "nfl", week })}
        nbaHref={(date) => href({ sport: "nba", date })}
      />
      <SidebarInset className="arena scores-page">
        {classic ? (
          <header className="classic-week">
            <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
            <h1 className="min-w-0 font-heading type-display sm:type-hero">{title}.</h1>
            {navSteps}
          </header>
        ) : (
          <SportsBanner
            label={sport === "nba" ? "NBA scores" : "NFL scores"}
            title={title}
            football={sport === "nfl"}
            navigation={navSteps}
          >
            {matchedData && (
              <dl className="day-totals">
                <div>
                  <dt>Games</dt>
                  <dd>{matchedData.games.length}</dd>
                </div>
                <div>
                  <dt>Live</dt>
                  <dd>{matchedData.games.filter((g) => g.state === "in").length}</dd>
                </div>
                {sport === "nfl" && finalWithLines.length > 0 ? (
                  <div>
                    <dt>O/U split</dt>
                    <dd>
                      {oversHit}
                      <span>-{undersHit}</span>
                    </dd>
                  </div>
                ) : (
                  <div>
                    <dt>Final</dt>
                    <dd>{matchedData.games.filter((g) => g.state === "post").length}</dd>
                  </div>
                )}
              </dl>
            )}
          </SportsBanner>
        )}

        <div className="scores-layout">
          {/* Top toolbar: Sport toggle + NFL section tabs + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div role="group" aria-label="Sport" className="inline-flex rounded-full border bg-card p-0.5 type-fine font-semibold">
                <Link
                  href={href({ sport: "nfl", week: null })}
                  title="Show NFL scores"
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    sport === "nfl" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  NFL
                </Link>
                <Link
                  href={href({ sport: "nba", date: null })}
                  title="Show NBA scores"
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    sport === "nba" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  NBA
                </Link>
              </div>
              <button
                type="button"
                onClick={() => void loadScores(sport, requestedWeek, requestedDate, true)}
                disabled={loading}
                aria-label="Refresh scores"
                title="Refresh scores from ESPN"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 type-fine text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 sm:hidden"
              >
                <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              </button>
            </div>

            {sport === "nfl" && (
              <div role="tablist" aria-label="Scores sections" className="inline-flex flex-wrap items-center gap-1 type-fine font-semibold sm:mr-auto">
                {(
                  [
                    ["games", "Games", nflData?.games.length ? String(nflData.games.length) : null, "Each game's score and lines"],
                    ["picks", "Picks", predictionsCount + totalPicksCount > 0 ? String(predictionsCount + totalPicksCount) : null, "The model's picks this week"],
                    ["touchdowns", "Touchdowns", tdCount > 0 ? String(tdCount) : null, "Everyone who has scored this week"],
                    ["obvious", "Obvious", obviousBadge, "Obvious touchdown scorers, sorted into good bets and traps"],
                  ] as const
                ).map(([key, label, badge, hint]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    title={hint}
                    className={cn(
                      "cursor-pointer rounded-full border px-2.5 py-1 transition-colors sm:px-3",
                      tab === key
                        ? "border-primary/40 bg-secondary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                    {badge && <span className="ml-1.5 tabular-nums opacity-70">{badge}</span>}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void loadScores(sport, requestedWeek, requestedDate, true)}
              disabled={loading}
              title="Refresh scores from ESPN"
              className="hidden cursor-pointer items-center gap-1.5 rounded-full border bg-card px-3 py-1 type-fine text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 sm:inline-flex"
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              <span>Refresh</span>
            </button>
          </div>

          <div className={cn("scores-body transition-opacity", isStale && matchedData && "opacity-60")} ref={scoreBody}>
            {error && (
              <p className="mb-4 max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                {matchedData ? error : `Couldn't load scores: ${error}`}
              </p>
            )}

            {!matchedData && !error && <p className="py-32 text-center type-caption text-muted-foreground">Loading scores…</p>}

            {/* GAMES TAB (or NBA always) */}
            {matchedData && (sport === "nba" || tab === "games") && (
              <>
                {matchedData.games.length > 0 && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <SortBar
                      sort={sort}
                      sortHref={(next) =>
                        href({
                          sport,
                          week: requestedWeek ? Number(requestedWeek) : null,
                          date: requestedDate,
                          sort: next,
                        })
                      }
                    />
                    {myGameCount > 0 && (
                      <button
                        type="button"
                        aria-pressed={onlyMyGames}
                        onClick={() => setOnlyMyGames((v) => !v)}
                        title={onlyMyGames ? "Show every game" : "Show only games on your slips"}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 type-fine font-semibold transition-colors",
                          onlyMyGames
                            ? "border-primary/50 bg-primary/15 text-primary"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Ticket className="size-3.5" />
                        My games ({myGameCount})
                      </button>
                    )}
                  </div>
                )}

                {visibleGames.length === 0 ? (
                  <p className="py-12 text-center type-caption text-muted-foreground">
                    {sport === "nba"
                      ? `No NBA games scheduled for ${nbaData?.date ?? "this date"}.`
                      : `No games scheduled for ${nflData?.weekLabel ?? "this week"}.`}
                  </p>
                ) : (
                  <GameGrid
                    sport={sport}
                    games={visibleGames}
                    firstTd={nflData?.firstTd ?? {}}
                    picks={nflData?.totalPicks ?? {}}
                    distinctScorers={nflData?.distinctScorers ?? {}}
                    exposure={exposure}
                    onInspect={(g) => setSelectedGameId(g.id)}
                  />
                )}

                {nflData && <TotalPicksRecord picks={Object.values(nflData.totalPicks ?? {})} />}

                {nflData && nflData.byes.length > 0 && (
                  <p className="mt-6 type-caption text-muted-foreground">On bye: {nflData.byes.join(", ")}</p>
                )}

                {nflData?.totalsProblem && <p className="mt-2 type-fine text-muted-foreground">{nflData.totalsProblem}</p>}
              </>
            )}

            {/* PICKS TAB (NFL) */}
            {nflData && tab === "picks" && (
              <div className="space-y-10">
                <TotalPicksRecord picks={Object.values(nflData.totalPicks ?? {})} />
                {Object.keys(nflData.totalPicks ?? {}).length > 0 && (
                  <section aria-labelledby="ou-picks-heading">
                    <h2 id="ou-picks-heading" className="score-heading">
                      Over / Under picks
                    </h2>
                    <ul className="scores-grid mt-4">
                      {nflData.games
                        .filter((g) => nflData.totalPicks?.[g.id])
                        .map((g) => {
                          const pick = nflData.totalPicks![g.id];
                          return (
                            <li key={g.id} className="score-tile flex flex-col gap-2.5">
                              <div className="flex items-center justify-between gap-2 type-fine text-muted-foreground">
                                <span className="font-semibold text-foreground">{g.label}</span>
                                <span>{g.state === "pre" ? formatSpreadLabel(g) ?? "Scheduled" : `${g.away.score}–${g.home.score} (${g.detail})`}</span>
                              </div>
                              {pick.note && <p className="type-fine text-muted-foreground">{pick.note}</p>}
                              <div className="mt-auto">
                                <TotalPickLine pick={pick} />
                              </div>
                            </li>
                          );
                        })}
                    </ul>
                  </section>
                )}

                {nflData.predictions && (
                  <>
                    <Predictions
                      id="two-plus-td-picks"
                      title="Claude's 2+ TD picks"
                      predictions={nflData.predictions.filter((p) => p.market === "two_plus_td")}
                    />
                    <Predictions
                      id="first-td-picks"
                      title="Claude's first TD picks"
                      predictions={nflData.predictions.filter((p) => p.market === "first_td")}
                    />
                  </>
                )}

                {predictionsCount === 0 && totalPicksCount === 0 && (
                  <p className="py-16 text-center type-caption text-muted-foreground">
                    No saved predictions for {nflData.weekLabel} yet. Run <code className="font-mono">/predict</code> in Claude Code to generate them.
                  </p>
                )}
              </div>
            )}

            {/* TOUCHDOWNS TAB (NFL) */}
            {nflData && tab === "touchdowns" && (
              nflData.tdScorers ? (
                <TdScorers {...nflData.tdScorers} games={nflData.games} />
              ) : (
                <p className="py-20 text-center type-caption text-muted-foreground">Loading touchdown scorers…</p>
              )
            )}

            {/* OBVIOUS SCORERS TAB (NFL) */}
            {nflData && tab === "obvious" && (
              nflData.obvious ? (
                <ObviousScorersView
                  report={nflData.obvious}
                  targets={nflData.targets ?? []}
                  onTargetAdded={handleTargetAdded}
                  onTargetRemoved={handleTargetRemoved}
                />
              ) : (
                <p className="py-20 text-center type-caption text-muted-foreground">Loading obvious scorers…</p>
              )
            )}
          </div>
        </div>

        {/* Game Detail Sheet */}
        <Sheet open={selectedGame !== null} onOpenChange={(open) => !open && setSelectedGameId(null)}>
          <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-lg">
            {selectedGame && (
              <GameDetailSheet
                sport={sport}
                game={selectedGame}
                firstTd={nflData?.firstTd?.[selectedGame.id]}
                pick={nflData?.totalPicks?.[selectedGame.id]}
                scorers={(nflData?.tdScorers?.scorers ?? []).filter((s) => s.game === selectedGame.label)}
                exposure={exposure[selectedGame.id]}
              />
            )}
          </SheetContent>
        </Sheet>
      </SidebarInset>
    </SidebarProvider>
  );
}

function ScoresPanel({
  sport,
  nflData,
  nbaData,
  anyLive,
  nflHref,
  nbaHref,
}: {
  sport: Sport;
  nflData: NflScoresData | null;
  nbaData: NbaScoresData | null;
  anyLive: boolean;
  nflHref: (week: number) => string;
  nbaHref: (date: string | null) => string;
}) {
  const { setOpenMobile } = useSidebar();
  const weeks = Array.from({ length: nflData?.weeks ?? 18 }, (_, i) => i + 1);
  const playoffs = nflData?.postseasonWeeks ?? [
    { week: 19, label: "Wild Card" },
    { week: 20, label: "Divisional" },
    { week: 21, label: "Conference" },
    { week: 22, label: "Super Bowl" },
  ];

  const todayIso = new Date().toISOString().slice(0, 10);
  const nbaDays = [-2, -1, 0, 1].map((offset) => shiftDate(nbaData?.date ?? todayIso, offset));

  return (
    <Sidebar>
      <PanelHeader live={anyLive} fetchedAt={(nflData ?? nbaData)?.fetchedAt ?? null} />
      <SidebarContent>
        <SectionNav />
        {sport === "nfl" ? (
          <>
            <SidebarGroup>
              <SidebarGroupLabel>Playoffs</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {playoffs.map((r) => (
                    <SidebarMenuItem key={r.week}>
                      <SidebarMenuButton
                        isActive={r.week === nflData?.week}
                        title={`Show ${r.label} games`}
                        render={<Link href={nflHref(r.week)} />}
                        onClick={() => setOpenMobile(false)}
                      >
                        <span className="truncate">{r.label}</span>
                      </SidebarMenuButton>
                      {r.week === nflData?.currentWeek && (
                        <SidebarMenuBadge className="text-muted-foreground">Now</SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Regular Season</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {weeks.map((week) => (
                    <SidebarMenuItem key={week}>
                      <SidebarMenuButton
                        isActive={week === nflData?.week}
                        title={`Show week ${week} games`}
                        render={<Link href={nflHref(week)} />}
                        onClick={() => setOpenMobile(false)}
                      >
                        <span className="truncate">Week {week}</span>
                      </SidebarMenuButton>
                      {week === nflData?.currentWeek && (
                        <SidebarMenuBadge className="text-muted-foreground">Now</SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        ) : (
          <SidebarGroup>
            <SidebarGroupLabel>NBA Slate</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={nbaData?.date === todayIso}
                    title="Show today's games"
                    render={<Link href={nbaHref(null)} />}
                    onClick={() => setOpenMobile(false)}
                  >
                    <span className="truncate">Today</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                {nbaDays.map((d) => (
                  <SidebarMenuItem key={d}>
                    <SidebarMenuButton
                      isActive={d === nbaData?.date}
                      title={`Show ${formatDayHeading(d)}`}
                      render={<Link href={nbaHref(d)} />}
                      onClick={() => setOpenMobile(false)}
                    >
                      <span className="truncate">{formatDayHeading(d)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
    </Sidebar>
  );
}

function WeekSteps({
  week,
  maxWeek,
  linkTo,
  className,
}: {
  week: number;
  maxWeek: number;
  linkTo: (week: number) => string;
  className?: string;
}) {
  const step = (to: number, label: string, Icon: typeof ChevronLeft) => {
    const style = "grid size-11 place-items-center rounded-full bg-secondary/80 text-muted-foreground";
    if (to < 1 || to > maxWeek) {
      return (
        <span aria-disabled="true" aria-label={label} title={label} className={cn(style, "opacity-40")}>
          <Icon className="size-5" />
        </span>
      );
    }
    return (
      <Link href={linkTo(to)} aria-label={`${label}: week ${to}`} title={`${label}: week ${to}`} className={cn(style, "transition-colors hover:text-foreground")}>
        <Icon className="size-5" />
      </Link>
    );
  };
  return (
    <nav aria-label="Weeks" className={cn("flex shrink-0 items-center gap-2", className)}>
      {step(week - 1, "Previous week", ChevronLeft)}
      {step(week + 1, "Next week", ChevronRight)}
    </nav>
  );
}

function DaySteps({
  date,
  linkTo,
  className,
}: {
  date: string;
  linkTo: (date: string) => string;
  className?: string;
}) {
  const style = "grid size-11 place-items-center rounded-full bg-secondary/80 text-muted-foreground transition-colors hover:text-foreground";
  return (
    <nav aria-label="Days" className={cn("flex shrink-0 items-center gap-2", className)}>
      <Link href={linkTo(shiftDate(date, -1))} aria-label="Previous day" title="Previous day" className={style}>
        <ChevronLeft className="size-5" />
      </Link>
      <Link href={linkTo(shiftDate(date, 1))} aria-label="Next day" title="Next day" className={style}>
        <ChevronRight className="size-5" />
      </Link>
    </nav>
  );
}

function SortBar({ sort, sortHref }: { sort: Sort; sortHref: (sort: Sort) => string }) {
  return (
    <div role="group" aria-label="Sort games" className="score-sort">
      <span>Sort by</span>
      {SORTS.map((key) => (
        <Link
          key={key}
          href={sortHref(key)}
          replace
          scroll={false}
          aria-current={key === sort ? "true" : undefined}
          title={SORT_HINTS[key]}
        >
          {SORT_LABELS[key]}
        </Link>
      ))}
    </div>
  );
}

function GameGrid({
  sport,
  games,
  firstTd,
  picks,
  distinctScorers,
  exposure,
  onInspect,
}: {
  sport: Sport;
  games: ScoreGame[];
  firstTd: Record<string, FirstTdScorer | null>;
  picks: Record<string, TotalPick>;
  distinctScorers: Record<string, Record<string, number>>;
  exposure: Record<string, GameExposure>;
  onInspect: (game: ScoreGame) => void;
}) {
  return (
    <ul className="scores-grid matchups">
      {games.map((game) => (
        <li key={game.id} className="min-w-0">
          <GameCard
            sport={sport}
            game={game}
            firstTd={firstTd[game.id]}
            pick={picks[game.id]}
            distinct={distinctScorers[game.id]}
            exposure={exposure[game.id]}
            onInspect={() => onInspect(game)}
          />
        </li>
      ))}
    </ul>
  );
}

function Predictions({ id, title, predictions: unsorted }: { id: string; title: string; predictions: Prediction[] }) {
  if (unsorted.length === 0) return null;
  const predictions = [...unsorted].sort(
    (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || b.probability - a.probability || a.name.localeCompare(b.name),
  );
  const decided = predictions.filter((p) => p.status === "hit" || p.status === "missed");
  const hits = decided.filter((p) => p.status === "hit").length;
  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="score-heading">
        {title}
        {decided.length > 0 && (
          <span className="type-caption font-normal text-muted-foreground tabular-nums">
            {hits} of {decided.length} hit
          </span>
        )}
      </h2>
      <ul className="scores-grid mt-4">
        {predictions.map((p) => (
          <li key={p.id} className="min-w-0">
            <FlipCard label={`${p.name}, ${title}`} back={<PredictionBack prediction={p} />}>
              <div className="score-tile flex h-full flex-col gap-3">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.headshot ?? ""}
                    alt=""
                    width={40}
                    height={40}
                    onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                    className="size-10 shrink-0 rounded-full bg-secondary object-cover"
                  />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <PlayerLink href={p.espnUrl} className="truncate type-caption font-semibold">
                      {p.name}
                    </PlayerLink>
                    <span className="flex items-center gap-1.5 type-fine text-muted-foreground">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/team-logos/nfl/${p.team.toLowerCase()}.png`}
                        alt=""
                        width={14}
                        height={14}
                        onError={(e) => (e.currentTarget.hidden = true)}
                        className="size-3.5 object-contain"
                      />
                      <span className="truncate">{p.game}</span>
                    </span>
                  </span>
                  {p.model === "claude" && <SiClaude role="img" aria-label="Claude's pick" className="size-4 shrink-0 self-start text-[#D97757]" />}
                  {p.model === "gemini" && <SiGooglegemini role="img" aria-label="Gemini's pick" className="size-4 shrink-0 self-start text-[#4285F4]" />}
                </div>
                {p.note && <PredictionDialog prediction={p} />}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t pt-3 type-fine tabular-nums">
                  <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                    <span>
                      Chance <span className="font-semibold text-foreground">{Math.round(p.probability * 100)}%</span>
                    </span>
                    <FlipToggle />
                  </span>
                  <PickMark prediction={p} />
                </div>
              </div>
            </FlipCard>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PredictionDialog({ prediction: p }: { prediction: Prediction }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            title="Read the full note"
            className="line-clamp-2 cursor-pointer rounded-sm text-left type-fine text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        }
      >
        {p.note}
      </DialogTrigger>
      <DialogContent className="gap-4">
        <div className="flex items-center gap-3 pr-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={p.headshot ?? ""}
            alt=""
            width={56}
            height={56}
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            className="size-14 shrink-0 rounded-full bg-secondary object-cover"
          />
          <div className="grid min-w-0 gap-1">
            <DialogTitle className="flex min-w-0 items-center gap-2">
              <PlayerLink href={p.espnUrl} className="truncate">
                {p.name}
              </PlayerLink>
              {p.model === "claude" && <SiClaude role="img" aria-label="Claude's pick" className="size-4 shrink-0 text-[#D97757]" />}
              {p.model === "gemini" && <SiGooglegemini role="img" aria-label="Gemini's pick" className="size-4 shrink-0 text-[#4285F4]" />}
            </DialogTitle>
            <span className="flex min-w-0 items-center gap-1.5 type-fine text-muted-foreground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/team-logos/nfl/${p.team.toLowerCase()}.png`}
                alt=""
                width={14}
                height={14}
                onError={(e) => (e.currentTarget.hidden = true)}
                className="size-3.5 object-contain"
              />
              <span className="truncate">
                {p.game} · {MARKET_LABELS[p.market]}
              </span>
            </span>
          </div>
        </div>
        <DialogDescription className="text-foreground">{p.note}</DialogDescription>
        <div className="flex items-center justify-between gap-3 border-t pt-3 type-fine tabular-nums">
          <span className="text-muted-foreground">
            Chance <span className="font-semibold text-foreground">{Math.round(p.probability * 100)}%</span>
          </span>
          <PickMark prediction={p} />
        </div>
        <SourceList sources={p.sources} />
      </DialogContent>
    </Dialog>
  );
}

function PickMark({ prediction: p }: { prediction: Prediction }) {
  const shown = p.market === "first_td" && p.status === "live" ? "No TD yet" : p.result;
  if (p.status === "hit")
    return (
      <span className="flex items-center gap-1.5 font-semibold text-hit">
        <span className="truncate">{shown}</span>
        <CircleCheck role="img" aria-label="Hit" className="size-4" />
      </span>
    );
  if (p.status === "missed")
    return (
      <span className="flex items-center gap-1.5 text-miss">
        <span className="truncate" title={p.market === "first_td" && shown ? `${shown} scored first` : undefined}>
          {shown}
        </span>
        <CircleX role="img" aria-label="Missed" className="size-4" />
      </span>
    );
  return (
    <span className={cn("flex items-center gap-1.5", p.status === "live" ? "text-primary" : "text-muted-foreground")}>
      {p.status === "live" ? shown : "Not started"}
      <Circle role="img" aria-label={p.status === "live" ? "In progress" : "Pending"} className="size-4 opacity-60" />
    </span>
  );
}

const OTHER = "Other";
const POSITION_ORDER = ["QB", "RB", "WR", "TE"];

function positionsOf(scorers: TdScorer[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const p of scorers) counts.set(p.position ?? OTHER, (counts.get(p.position ?? OTHER) ?? 0) + 1);
  const rank = (p: string) => (p === OTHER ? 99 : POSITION_ORDER.indexOf(p) === -1 ? 50 : POSITION_ORDER.indexOf(p));
  return [...counts].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

function TdScorers({
  scorers: all,
  problem,
  games = [],
}: {
  scorers: TdScorer[];
  problem: string | null;
  games?: ScoreGame[];
}) {
  const [groupBy, setGroupBy] = useState<"game" | "players">("game");
  const [position, setPosition] = useState<string | null>(null);
  const [multiOnly, setMultiOnly] = useState(false);
  const [query, setQuery] = useState("");
  const positions = positionsOf(all);
  const active = position && positions.some(([p]) => p === position) ? position : null;
  const multi = all.filter((p) => p.touchdowns >= 2).length;
  const q = query.trim().toLowerCase();
  const hasFilter = Boolean(active || multiOnly || q);

  const scorers = all.filter((p) => {
    if (active && (p.position ?? OTHER) !== active) return false;
    if (multiOnly && p.touchdowns < 2) return false;
    if (q && !`${p.name} ${p.team} ${p.game}`.toLowerCase().includes(q)) return false;
    return true;
  });

  // Group filtered scorers by game label, paired with each started game's score & matchup metadata.
  const scorersByGame = new Map<string, TdScorer[]>();
  for (const s of scorers) {
    const list = scorersByGame.get(s.game) ?? [];
    list.push(s);
    scorersByGame.set(s.game, list);
  }
  const allByGame = new Map<string, TdScorer[]>();
  for (const s of all) {
    const list = allByGame.get(s.game) ?? [];
    list.push(s);
    allByGame.set(s.game, list);
  }

  const gameGroups = games
    .filter((g) => g.state !== "pre")
    .map((g) => {
      const list = scorersByGame.get(g.label) ?? [];
      const full = allByGame.get(g.label) ?? [];
      const away = list.filter((s) => s.team === g.away.abbr);
      const home = list.filter((s) => s.team === g.home.abbr);
      const awayAllCount = full.filter((s) => s.team === g.away.abbr).length;
      const homeAllCount = full.filter((s) => s.team === g.home.abbr).length;
      return {
        game: g,
        away,
        home,
        awayAllCount,
        homeAllCount,
        totalShown: list.length,
        totalTds: full.reduce((sum, s) => sum + s.touchdowns, 0),
        isTwoByTwo: awayAllCount >= 2 && homeAllCount >= 2,
      };
    })
    .filter((g) => (hasFilter ? g.totalShown > 0 : g.awayAllCount + g.homeAllCount > 0))
    .sort(
      (a, b) =>
        STATE_ORDER[a.game.state] - STATE_ORDER[b.game.state] ||
        b.totalTds - a.totalTds ||
        b.awayAllCount + b.homeAllCount - (a.awayAllCount + a.homeAllCount),
    );

  return (
    <section aria-labelledby="td-scorers-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="td-scorers-heading" className="score-heading">
          Touchdowns
          {all.length > 0 && (
            <span className="type-caption font-normal text-muted-foreground tabular-nums">
              {all.length} {all.length === 1 ? "player" : "players"}
              {multi > 0 && `, ${multi} with 2+`}
            </span>
          )}
        </h2>
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter player or team…"
            title="Filter by player or team"
            className="h-8 pl-8 type-fine"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 type-caption">
        <div role="group" aria-label="Group touchdowns" className="inline-flex rounded-full border bg-card p-0.5 type-fine">
          {(
            [
              ["game", "By game"],
              ["players", "All players"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={groupBy === key}
              onClick={() => setGroupBy(key)}
              title={key === "game" ? "Group scorers by game" : "List every scorer together"}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-0.5 transition-colors",
                groupBy === key ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {positions.length > 1 && (
          <div role="group" aria-label="Filter by position" className="flex flex-wrap items-center gap-1.5">
            {[[null, all.length] as const, ...positions].map(([key, count]) => (
              <button
                key={key ?? "all"}
                type="button"
                aria-pressed={key === active}
                onClick={() => setPosition(key)}
                title={key ? `Show only ${key}s` : "Show every position"}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 transition-colors",
                  key === active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {key ?? "All"} <span className="tabular-nums text-muted-foreground">{count}</span>
              </button>
            ))}
          </div>
        )}
        {multi > 0 && (
          <button
            type="button"
            aria-pressed={multiOnly}
            onClick={() => setMultiOnly((v) => !v)}
            title={multiOnly ? "Show every scorer" : "Show only players with 2 or more touchdowns"}
            className={cn(
              "ml-auto cursor-pointer rounded-full border px-3 py-1 type-fine font-semibold transition-colors",
              multiOnly
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            2+ TD only ({multi})
          </button>
        )}
      </div>

      {scorers.length === 0 ? (
        <p className="mt-6 type-caption text-muted-foreground">
          {all.length === 0 ? "Nobody has scored a touchdown yet this week." : "No scorers match that filter."}
        </p>
      ) : groupBy === "game" && gameGroups.length > 0 ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {gameGroups.map(({ game, away, home, awayAllCount, homeAllCount, isTwoByTwo }) => {
            const spreadLabel = formatSpreadLabel(game);
            return (
              <article key={game.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                  <div className="flex flex-wrap items-center gap-2 type-caption font-semibold tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/team-logos/nfl/${game.away.abbr.toLowerCase()}.png`}
                        alt=""
                        width={18}
                        height={18}
                        onError={(e) => (e.currentTarget.hidden = true)}
                        className="size-4.5 object-contain"
                      />
                      {game.away.abbr} {game.away.score}
                    </span>
                    <span className="font-normal text-muted-foreground">@</span>
                    <span className="inline-flex items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/team-logos/nfl/${game.home.abbr.toLowerCase()}.png`}
                        alt=""
                        width={18}
                        height={18}
                        onError={(e) => (e.currentTarget.hidden = true)}
                        className="size-4.5 object-contain"
                      />
                      {game.home.abbr} {game.home.score}
                    </span>
                    <span className="font-normal type-fine text-muted-foreground">{game.detail}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 type-fine text-muted-foreground tabular-nums">
                    {game.indoor && (
                      <span className="rounded bg-secondary px-1.5 py-0 text-[10px] uppercase">Indoor</span>
                    )}
                    {isTwoByTwo && (
                      <span className="rounded-full border border-hit/40 bg-hit/10 px-2 py-0 font-semibold text-hit">
                        2+2
                      </span>
                    )}
                    {game.overUnder !== null && <span>O/U {game.overUnder}</span>}
                    {spreadLabel && <span>· {spreadLabel}</span>}
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {[
                    { team: game.away.abbr, opp: game.home.abbr, list: away, totalCount: awayAllCount },
                    { team: game.home.abbr, opp: game.away.abbr, list: home, totalCount: homeAllCount },
                  ].map((side) => (
                    <div key={side.team} className="rounded-lg border bg-background/50 p-2.5">
                      <div className="flex items-center justify-between gap-2 pb-1.5 type-fine">
                        <span className="font-semibold text-foreground">
                          {side.team}{" "}
                          <span className="font-normal text-muted-foreground">vs {side.opp}</span>
                        </span>
                        <span
                          className={cn(
                            "tabular-nums",
                            side.totalCount >= 3 ? "font-semibold text-hit" : "text-muted-foreground",
                          )}
                        >
                          {side.totalCount} {side.totalCount === 1 ? "scorer" : "scorers"}
                        </span>
                      </div>
                      {side.list.length === 0 ? (
                        <p className="border-t pt-2 type-fine text-muted-foreground">
                          {hasFilter ? "No matching scorers" : "No rush/rec TDs"}
                        </p>
                      ) : (
                        <ul className="divide-y border-t">
                          {side.list.map((p) => (
                            <li key={p.athleteId} className="flex items-center gap-2 py-2 first:pt-2 last:pb-0">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={p.headshot ?? ""}
                                alt=""
                                width={28}
                                height={28}
                                onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                                className="size-7 shrink-0 rounded-full bg-secondary object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate type-fine font-semibold text-foreground">
                                  <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
                                </p>
                                <p className="truncate text-[11px] text-muted-foreground">
                                  {[
                                    !active && p.position,
                                    [p.rushTd && `${p.rushTd} rush`, p.recTd && `${p.recTd} rec`]
                                      .filter(Boolean)
                                      .join(", "),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                              <span
                                className={cn(
                                  "shrink-0 type-fine font-semibold tabular-nums",
                                  p.touchdowns >= 2 ? "text-hit" : "text-foreground",
                                )}
                              >
                                {p.touchdowns} TD
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <ul className="scores-grid mt-4">
          {scorers.map((p) => (
            <li key={p.athleteId} className="score-tile flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.headshot ?? ""}
                alt=""
                width={40}
                height={40}
                onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                className="size-10 shrink-0 rounded-full bg-secondary object-cover"
              />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <PlayerLink href={p.espnUrl} className="truncate type-caption font-semibold">
                  {p.name}
                </PlayerLink>
                <span className="flex items-center gap-1.5 type-fine text-muted-foreground">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/team-logos/nfl/${p.team.toLowerCase()}.png`}
                    alt=""
                    width={14}
                    height={14}
                    onError={(e) => (e.currentTarget.hidden = true)}
                    className="size-3.5 object-contain"
                  />
                  <span className="truncate">
                    {[!active && p.position, p.game, [p.rushTd && `${p.rushTd} rush`, p.recTd && `${p.recTd} rec`].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                  </span>
                  {p.live && <span className="size-1.5 shrink-0 animate-pulse-soft rounded-full bg-primary" aria-label="Live" />}
                </span>
              </span>
              <span className="shrink-0 text-right leading-none">
                <span className={cn("font-heading type-tagline font-semibold tabular-nums", p.touchdowns >= 2 && "text-hit")}>
                  {p.touchdowns}
                </span>
                <span className="ml-1 type-fine text-muted-foreground">TD</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {problem && <p className="mt-2 type-fine text-muted-foreground">{problem}</p>}
    </section>
  );
}

const OVER_UNDER: Record<"over" | "under" | "push", { label: string; className: string }> = {
  over: { label: "Over", className: "bg-hit text-white dark:text-black" },
  under: { label: "Under", className: "bg-miss text-white" },
  push: { label: "Push", className: "bg-secondary text-muted-foreground" },
};

function OverUnderBadge({ total, line, live = false }: { total: number; line: number; live?: boolean }) {
  if (live) {
    if (total <= line) return null;
    return <Badge className="h-5 bg-hit px-2 text-white dark:text-black">Over hit</Badge>;
  }
  const result = OVER_UNDER[total > line ? "over" : total < line ? "under" : "push"];
  return <Badge className={cn("h-5 px-2", result.className)}>{result.label}</Badge>;
}

function FirstTdLine({ game, scorer }: { game: ScoreGame; scorer: FirstTdScorer | null | undefined }) {
  if (game.state === "pre" || scorer === undefined) return null;
  return (
    <div className="score-extra first-touchdown">
      <span className="shrink-0 text-muted-foreground">1st TD</span>
      {scorer ? (
        <>
          {scorer.team && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/team-logos/nfl/${scorer.team.toLowerCase()}.png`}
              alt=""
              width={14}
              height={14}
              onError={(e) => (e.currentTarget.hidden = true)}
              className="size-3.5 shrink-0 object-contain"
            />
          )}
          <span className="min-w-0" title={[scorer.name, scorer.how].filter(Boolean).join(" ")}>
            <PlayerLink href={scorer.espnUrl} className="font-semibold">
              {scorer.name}
            </PlayerLink>
            {scorer.how && <span className="text-muted-foreground"> · {scorer.how}</span>}
          </span>
          {scorer.quarter !== null && (
            <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
              {scorer.quarter > 4 ? "OT" : `Q${scorer.quarter}`}
              {scorer.clock && ` ${scorer.clock}`}
            </span>
          )}
        </>
      ) : (
        <span className="text-muted-foreground">{game.state === "post" ? "No touchdowns" : "No TD yet"}</span>
      )}
    </div>
  );
}

function TotalPicksRecord({ picks }: { picks: TotalPick[] }) {
  const decided = picks.filter((p) => p.status === "hit" || p.status === "missed");
  if (decided.length === 0) return null;
  const hits = decided.filter((p) => p.status === "hit").length;
  return (
    <p className="mt-4 flex flex-wrap items-center gap-2 type-caption text-muted-foreground">
      <SiClaude aria-hidden className="size-3.5 text-[#D97757]" />
      Claude&apos;s over/under picks:{" "}
      <span className="text-foreground tabular-nums">
        {hits} of {decided.length}
      </span>{" "}
      right
    </p>
  );
}

const PICK_MARK: Record<TotalPick["status"], { Icon: typeof Circle; label: string; className: string }> = {
  pending: { Icon: Circle, label: "Pending", className: "text-muted-foreground opacity-60" },
  live: { Icon: Circle, label: "In progress", className: "text-primary" },
  hit: { Icon: CircleCheck, label: "Hit", className: "text-hit" },
  missed: { Icon: CircleX, label: "Missed", className: "text-miss" },
  push: { Icon: Circle, label: "Push", className: "text-muted-foreground" },
};

function TotalPickLine({ pick, onInspect }: { pick: TotalPick; onInspect?: () => void }) {
  const mark = PICK_MARK[pick.status];
  return (
    <div className="score-extra" title={pick.note ?? undefined}>
      {pick.model === "claude" ? (
        <SiClaude role="img" aria-label="Claude's pick" className="size-3.5 shrink-0 text-[#D97757]" />
      ) : pick.model === "gemini" ? (
        <SiGooglegemini role="img" aria-label="Gemini's pick" className="size-3.5 shrink-0 text-[#4285F4]" />
      ) : (
        <span className="shrink-0 text-muted-foreground">Pick</span>
      )}
      <span className="min-w-0 truncate">
        <span className="font-semibold capitalize">{pick.pick}</span> <span className="tabular-nums">{pick.line}</span>
        <span className="text-muted-foreground tabular-nums"> · {Math.round(pick.probability * 100)}%</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {onInspect && (
          <button
            type="button"
            onClick={onInspect}
            title="Open this game's details"
            className="cursor-pointer text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
          >
            Details
          </button>
        )}
        <FlipToggle label="Why" />
        <span className={cn("flex items-center gap-1", mark.className)}>
          {pick.status === "push" && "Push"}
          <mark.Icon role="img" aria-label={mark.label} className="size-3.5" />
        </span>
      </span>
    </div>
  );
}

function TeamLogo({ team, sport }: { team: ScoreGame["home"]; sport: Sport }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/team-logos/${sport}/${team.abbr.toLowerCase()}.png`}
      alt=""
      width={40}
      height={40}
      onError={(e) => (e.currentTarget.hidden = true)}
      className="team-logo"
    />
  );
}

function Matchup({ game, sport }: { game: ScoreGame; sport: Sport }) {
  const design = useDesign();
  const started = game.state !== "pre";
  const projected =
    !started && game.overUnder !== null && game.spread !== null ? impliedPoints(game.overUnder, game.spread) : null;
  const sides = ["away", "home"] as const;
  const winner = (side: (typeof sides)[number]) =>
    game.state === "post" && game[side].score > game[side === "away" ? "home" : "away"].score;
  const points = (side: (typeof sides)[number]) => (
    <span className="team-points">
      {started ? (
        game[side].score
      ) : projected ? (
        <span title={`${game[side].abbr} implied points, from the over/under and spread`}>
          {design === "volt" && <span className="implied-label">Implied</span>}
          {projected[side].toLocaleString(undefined, { maximumFractionDigits: 1 })}
        </span>
      ) : (
        "–"
      )}
    </span>
  );

  if (design === "press") {
    const periods = Array.from({ length: Math.max(4, game.away.quarters.length, game.home.quarters.length) }, (_, i) => i);
    return (
      <table className="box-score">
        <thead>
          <tr>
            <th scope="col">Team</th>
            {started ? (
              periods.map((i) => <th key={i} scope="col">{i < 4 ? i + 1 : i === 4 ? "OT" : `OT${i - 3}`}</th>)
            ) : (
              <th scope="col">Record</th>
            )}
            <th scope="col">{started ? "Pts" : "Implied"}</th>
          </tr>
        </thead>
        <tbody>
          {sides.map((side) => {
            const team = game[side];
            return (
              <tr key={side} data-winner={winner(side)}>
                <th scope="row">
                  <span className="box-team">
                    <TeamLogo team={team} sport={sport} />
                    <span className="team-name">{team.name}</span>
                    <span className="team-abbr">{team.abbr}</span>
                  </span>
                </th>
                {started ? periods.map((i) => <td key={i}>{team.quarters[i] ?? "–"}</td>) : <td>{team.record ?? "–"}</td>}
                <td>{points(side)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <div className="matchup">
      {sides.map((side) => {
        const team = game[side];
        return (
          <div key={side} className="score-side" data-winner={winner(side)}>
            <TeamLogo team={team} sport={sport} />
            <span className="team-info">
              <span className="team-name">{team.name}</span>
              <span className="team-abbr" title={team.name}>
                {team.abbr}
              </span>
              {team.record && <span className="team-record">{team.record}</span>}
            </span>
            {points(side)}
          </div>
        );
      })}
      {projected && design !== "volt" && <span className="projection-label">Implied points</span>}
    </div>
  );
}

function GameCard({
  sport,
  game,
  firstTd,
  pick,
  distinct,
  exposure,
  onInspect,
}: {
  sport: Sport;
  game: ScoreGame;
  firstTd?: FirstTdScorer | null;
  pick?: TotalPick;
  distinct?: Record<string, number>;
  exposure?: GameExposure;
  onInspect: () => void;
}) {
  const started = game.state !== "pre";
  const kickoff = new Date(game.date).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  const spreadLabel = formatSpreadLabel(game);
  const awayDistinct = distinct?.[game.away.abbr] ?? 0;
  const homeDistinct = distinct?.[game.home.abbr] ?? 0;
  const has3Stack = sport === "nfl" && started && (awayDistinct >= 3 || homeDistinct >= 3);
  const has2x2 = sport === "nfl" && started && awayDistinct >= 2 && homeDistinct >= 2;

  const card = (
    <article aria-label={`${game.away.abbr} at ${game.home.abbr}`} data-state={game.state} className="score-tile game-card">
      <div className="game-header">
        <span className="game-time">
          {game.state === "in" && <span className="size-1.5 animate-pulse-soft rounded-full bg-current" aria-label="Live" />}
          {started ? game.detail : kickoff}
        </span>
        <span className="game-line">
          {started && (
            <span>
              Total <b>{game.total}</b>
            </span>
          )}
          {game.overUnder !== null && (
            <span>
              O/U <b>{game.overUnder}</b>
            </span>
          )}
          {spreadLabel && <span>{spreadLabel}</span>}
          {game.overUnder !== null && game.state === "post" && <OverUnderBadge total={game.total} line={game.overUnder} />}
          {game.overUnder !== null && game.state === "in" && <OverUnderBadge total={game.total} line={game.overUnder} live />}
        </span>
      </div>

      <Matchup game={game} sport={sport} />

      {/* Meta strip: only rendered when there is exposure or distinct TD scorers; Details sits cleanly in the header or strip */}
      {(exposure || (sport === "nfl" && started && distinct)) ? (
        <div className="score-extra flex-wrap justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {exposure && (
              <button
                type="button"
                onClick={onInspect}
                title="See your legs in this game"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 font-semibold text-primary"
              >
                <Ticket className="size-3" />
                <span>
                  {exposure.totalLegs} {exposure.totalLegs === 1 ? "leg" : "legs"}
                </span>
                {(exposure.hits > 0 || exposure.losses > 0) && (
                  <span className="text-muted-foreground">
                    ({exposure.hits}✓{exposure.losses > 0 ? ` ${exposure.losses}✗` : ""})
                  </span>
                )}
              </button>
            )}
            {sport === "nfl" && started && distinct && (
              <span
                title="Distinct rushing/receiving TD scorers per team"
                className={cn(
                  "rounded-md border px-1.5 py-0.5 tabular-nums",
                  has3Stack || has2x2 ? "border-hit/40 bg-hit/10 font-semibold text-hit" : "border-border text-muted-foreground",
                )}
              >
                TDs {game.away.abbr} {awayDistinct} · {game.home.abbr} {homeDistinct}
                {has2x2 ? " (2+2)" : has3Stack ? " (3+)" : ""}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onInspect}
            title="Open this game's details"
            className="ml-auto cursor-pointer text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
          >
            Details
          </button>
        </div>
      ) : null}

      {sport === "nfl" && <FirstTdLine game={game} scorer={firstTd} />}
      {sport === "nfl" && pick && (
        <TotalPickLine
          pick={pick}
          onInspect={!(exposure || (sport === "nfl" && started && distinct)) ? onInspect : undefined}
        />
      )}
      {!(exposure || (sport === "nfl" && started && distinct)) && !(sport === "nfl" && pick) && (
        <div className="score-extra justify-end">
          <button
            type="button"
            onClick={onInspect}
            title="Open this game's details"
            className="cursor-pointer text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
          >
            Details
          </button>
        </div>
      )}
    </article>
  );

  if (!pick || sport !== "nfl") return card;
  return (
    <FlipCard label={`${game.away.abbr} at ${game.home.abbr} over/under pick`} back={<TotalPickBack pick={pick} />}>
      {card}
    </FlipCard>
  );
}

function GameDetailSheet({
  sport,
  game,
  firstTd,
  pick,
  scorers,
  exposure,
}: {
  sport: Sport;
  game: ScoreGame;
  firstTd?: FirstTdScorer | null;
  pick?: TotalPick;
  scorers: TdScorer[];
  exposure?: GameExposure;
}) {
  const started = game.state !== "pre";
  const spreadLabel = formatSpreadLabel(game);
  const periods = Array.from({ length: Math.max(4, game.away.quarters.length, game.home.quarters.length) }, (_, i) => i);
  const espnGameUrl = `https://www.espn.com/${sport}/game/_/gameId/${encodeURIComponent(game.id)}`;

  return (
    <div className="space-y-6 pb-8">
      <SheetHeader className="p-0 pr-8">
        <SheetTitle className="flex flex-wrap items-baseline justify-between gap-2">
          <span>{game.label}</span>
          <span className="type-caption font-normal text-muted-foreground">{game.detail}</span>
        </SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          {game.overUnder !== null && <span>O/U {game.overUnder}</span>}
          {spreadLabel && <span>Spread {spreadLabel}</span>}
          {started && <span>Total {game.total}</span>}
          <a
            href={espnGameUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open the box score on ESPN"
            className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
          >
            ESPN box score <ExternalLink className="size-3" />
          </a>
        </SheetDescription>
      </SheetHeader>

      {/* Quarter-by-quarter linescore */}
      {started && (
        <div className="overflow-x-auto rounded-lg border bg-card p-3">
          <table className="w-full type-caption tabular-nums">
            <thead className="border-b text-muted-foreground">
              <tr>
                <th className="pb-1.5 text-left font-normal">Team</th>
                {periods.map((i) => (
                  <th key={i} className="px-2 pb-1.5 text-right font-normal">
                    {i < 4 ? `Q${i + 1}` : i === 4 ? "OT" : `OT${i - 3}`}
                  </th>
                ))}
                <th className="pb-1.5 pl-2 text-right font-semibold text-foreground">T</th>
              </tr>
            </thead>
            <tbody>
              {[game.away, game.home].map((team) => (
                <tr key={team.abbr} className="border-t border-border/50">
                  <td className="py-1.5 font-semibold">{team.abbr}</td>
                  {periods.map((i) => (
                    <td key={i} className="px-2 py-1.5 text-right text-muted-foreground">
                      {team.quarters[i] ?? "–"}
                    </td>
                  ))}
                  <td className="py-1.5 pl-2 text-right font-semibold">{team.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Your parlay legs in this game */}
      {exposure && exposure.legs.length > 0 && (
        <section>
          <h3 className="type-caption font-semibold">Your parlay legs ({exposure.legs.length})</h3>
          <ul className="mt-2 divide-y rounded-lg border bg-card">
            {exposure.legs.map((leg) => (
              <li key={leg.legId} className="flex items-center justify-between gap-2 px-3 py-2 type-fine tabular-nums">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">
                    {leg.playerName}{" "}
                    <span className="font-normal text-muted-foreground">
                      {leg.direction} {leg.line} {leg.statLabel}
                    </span>
                  </p>
                  <p className="truncate text-muted-foreground">
                    {leg.parlayName}
                    {leg.isMock ? " (mock)" : leg.lockedIn ? " · Locked" : ""}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    "shrink-0",
                    leg.result === "hit"
                      ? "border-hit/40 text-hit"
                      : leg.result === "lost"
                        ? "border-miss/40 text-miss"
                        : "text-muted-foreground",
                  )}
                >
                  {leg.result ?? "open"}
                  {leg.finalValue !== null && ` (${leg.finalValue})`}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* NFL TD Scorers in this game */}
      {sport === "nfl" && started && (
        <section>
          <h3 className="type-caption font-semibold">Touchdown scorers ({scorers.length})</h3>
          {firstTd && (
            <p className="mt-1 type-fine text-muted-foreground">
              First TD: <span className="font-semibold text-foreground">{firstTd.name}</span>
              {firstTd.how && ` · ${firstTd.how}`}
            </p>
          )}
          {scorers.length === 0 ? (
            <p className="mt-2 type-fine text-muted-foreground">No rushing or receiving touchdowns yet.</p>
          ) : (
            <ul className="mt-2 divide-y rounded-lg border bg-card">
              {scorers.map((s) => (
                <li key={s.athleteId} className="flex items-center justify-between gap-2 px-3 py-2 type-fine tabular-nums">
                  <div className="min-w-0">
                    <PlayerLink href={s.espnUrl} className="font-semibold">
                      {s.name}
                    </PlayerLink>{" "}
                    <span className="text-muted-foreground">
                      {s.team}
                      {s.position ? ` · ${s.position}` : ""}
                    </span>
                  </div>
                  <span className={cn("font-semibold", s.touchdowns >= 2 && "text-hit")}>
                    {s.touchdowns} TD
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Claude O/U pick */}
      {pick && (
        <section>
          <h3 className="type-caption font-semibold">
            Model pick: <span className="capitalize">{pick.pick}</span> {pick.line} ({Math.round(pick.probability * 100)}%)
          </h3>
          {pick.note && <p className="mt-1 type-fine text-muted-foreground">{pick.note}</p>}
          <div className="mt-2">
            <SourceList sources={pick.sources} />
          </div>
        </section>
      )}
    </div>
  );
}

const FlipContext = createContext<(() => void) | null>(null);

function FlipCard({ label, back, children }: { label: string; back: ReactNode; children: ReactNode }) {
  const [flipped, setFlipped] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const toggle = useCallback(() => {
    setFlipped((was) => {
      requestAnimationFrame(() =>
        root.current
          ?.querySelector<HTMLElement>(`[data-face="${was ? "front" : "back"}"] [data-flip-toggle]`)
          ?.focus({ preventScroll: true }),
      );
      return !was;
    });
  }, []);

  const onClick = (e: MouseEvent) => {
    if (!e.currentTarget.contains(e.target as Node)) return;
    if ((e.target as Element).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    setFlipped((was) => !was);
  };

  return (
    <FlipContext.Provider value={toggle}>
      <div ref={root} role="group" aria-label={label} onClick={onClick} className="h-full cursor-pointer perspective-distant">
        <div
          className={cn(
            "relative h-full transition-transform duration-500 ease-out transform-3d motion-reduce:transition-none",
            flipped && "rotate-y-180",
          )}
        >
          <div data-face="front" inert={flipped} className="h-full min-w-0 backface-hidden">
            {children}
          </div>
          <div data-face="back" inert={!flipped} className="absolute inset-0 min-w-0 rotate-y-180 backface-hidden">
            {back}
          </div>
        </div>
      </div>
    </FlipContext.Provider>
  );
}

function FlipToggle({ back = false, label = "Sources" }: { back?: boolean; label?: string }) {
  const toggle = useContext(FlipContext);
  if (!toggle) return null;
  return (
    <button
      type="button"
      data-flip-toggle
      onClick={toggle}
      title={back ? "Back to the front of the card" : "See the reasoning and sources for this pick"}
      className="flex cursor-pointer items-center gap-1 rounded-sm text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {back ? (
        <>
          <RotateCcw aria-hidden className="size-3" />
          Back
        </>
      ) : (
        label
      )}
    </button>
  );
}

function CardBack({ heading, note, sources }: { heading: ReactNode; note?: string | null; sources: PickSource[] }) {
  return (
    <div className="score-tile flex h-full flex-col gap-3 overflow-y-auto overscroll-contain type-fine">
      <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <SiClaude aria-hidden className="size-3.5 shrink-0 text-[#D97757]" />
        <span className="min-w-0 flex-1 truncate">{heading}</span>
        <FlipToggle back />
      </div>
      {note && <p>{note}</p>}
      <SourceList sources={sources} />
    </div>
  );
}

function SourceList({ sources }: { sources: PickSource[] }) {
  if (sources.length === 0) return <p className="border-t pt-2 type-fine text-muted-foreground">No sources were saved with this pick.</p>;
  return (
    <ul className="grid gap-1 border-t pt-2 type-fine">
      {sources.map((source) => (
        <li key={`${source.url} ${source.title}`} className="min-w-0">
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            title={source.title}
            className="flex min-w-0 items-center gap-1.5 underline-offset-2 hover:underline"
          >
            <ExternalLink aria-hidden className="size-3 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate">{source.title}</span>
            <span className="ml-auto shrink-0 text-muted-foreground">{siteName(source.url)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

type PickSource = Prediction["sources"][number];

function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const MARKET_LABELS: Record<Prediction["market"], string> = { two_plus_td: "2+ TDs", first_td: "First TD" };

function PredictionBack({ prediction: p }: { prediction: Prediction }) {
  return (
    <CardBack
      heading={
        <>
          <span className="font-semibold text-foreground">{p.name}</span> · {MARKET_LABELS[p.market]}
        </>
      }
      sources={p.sources}
    />
  );
}

function TotalPickBack({ pick }: { pick: TotalPick }) {
  return (
    <CardBack
      heading={
        <>
          <span className="font-semibold text-foreground">
            <span className="capitalize">{pick.pick}</span> {pick.line}
          </span>{" "}
          · {Math.round(pick.probability * 100)}%
        </>
      }
      note={pick.note}
      sources={pick.sources}
    />
  );
}
