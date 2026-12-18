"use client";

import { ChevronLeft, ChevronRight, Circle, CircleCheck, CircleX, ExternalLink, RotateCcw } from "lucide-react";
import Link from "next/link";
import { SiClaude } from "react-icons/si";
import { useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { SportsBanner } from "./board-banner";
import { useDesign } from "./design";
import { PanelHeader, SectionNav } from "@/components/section-nav";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PlayerLink } from "@/components/player-link";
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
import type { ScoreGame, WeekScores } from "@/lib/espn";
import type { FirstTdScorer, Prediction, TdScorer } from "@/lib/scorers";
import { impliedPoints } from "@/lib/odds";
import type { TotalPick } from "@/lib/totals";
import { cn } from "@/lib/utils";

const LIVE_POLL_MS = 15_000;
const IDLE_POLL_MS = 60_000;

// totalsProblem says why over/unders are missing, when they are.
type ScoresData = WeekScores & {
  fetchedAt: string;
  totalsProblem?: string | null;
  tdScorers?: { scorers: TdScorer[]; problem: string | null };
  predictions?: Prediction[];
  /** Each started game's first touchdown by event id; null when there hasn't been one. */
  firstTd?: Record<string, FirstTdScorer | null>;
  /** The model's over/under pick for each game that has one, by event id. */
  totalPicks?: Record<string, TotalPick>;
};

type Sort = "kickoff" | "most" | "fewest";

const SORTS: Sort[] = ["kickoff", "most", "fewest"];

// Sorting by points only means something once a game has some, so games yet to kick off
// go to the bottom in kickoff order whichever way the points run.
function sortGames(games: ScoreGame[], sort: Sort): ScoreGame[] {
  const kickoff = (a: ScoreGame, b: ScoreGame) => Date.parse(a.date) - Date.parse(b.date);
  if (sort === "kickoff") return [...games].sort(kickoff);
  const sign = sort === "most" ? -1 : 1;
  return [...games].sort((a, b) => {
    const aPre = a.state === "pre";
    const bPre = b.state === "pre";
    if (aPre !== bPre) return aPre ? 1 : -1;
    if (aPre) return kickoff(a, b);
    return sign * (a.total - b.total) || kickoff(a, b);
  });
}

export function Scores() {
  const classic = useDesign() === "classic";
  const params = useSearchParams();
  const requestedWeek = params.get("week");
  const sort: Sort = SORTS.find((s) => s === params.get("sort")) ?? "most";
  const scoreBody = useRef<HTMLDivElement>(null);

  // A pinned sort can be used from the scorer list. Show the reordered games
  // without remounting the cards or losing the current position filter.
  useEffect(() => {
    scoreBody.current?.scrollTo(0, 0);
  }, [sort, requestedWeek]);

  const [data, setData] = useState<ScoresData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const query = requestedWeek ? `?week=${encodeURIComponent(requestedWeek)}` : "";
      const res = await fetch(`/api/scores${query}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setData(body);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [requestedWeek]);

  const anyLive = data?.games.some((g) => g.state === "in") ?? false;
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

  // A week's data stays on screen until the next one arrives, so only trust it once it matches the URL.
  const shown = data && (!requestedWeek || String(data.week) === requestedWeek) ? data : null;
  const href = (week: number | null, nextSort: Sort) => {
    const query = new URLSearchParams();
    if (week !== null) query.set("week", String(week));
    if (nextSort !== "most") query.set("sort", nextSort);
    const text = query.toString();
    return text ? `/scores?${text}` : "/scores";
  };

  const weekSteps = data && (
    <WeekSteps
      week={data.week}
      weeks={data.weeks}
      linkTo={(week) => href(week, sort)}
      className={classic ? "ml-auto" : "date-links"}
    />
  );

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <WeekPanel data={data} activeWeek={data?.week ?? null} anyLive={anyLive} linkTo={(week) => href(week, sort)} />
      <SidebarInset className="arena scores-page">
        {classic ? (
          <header className="classic-week">
            <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
            <h1 className="min-w-0 font-heading type-display sm:type-hero">
              {data ? `Week ${data.week}.` : "Scores."}
            </h1>
            {weekSteps}
          </header>
        ) : (
          <SportsBanner label="NFL scores" title={data ? `Week ${data.week}` : "Scores"} football navigation={weekSteps}>
            {shown && (
              <dl className="day-totals">
                <div><dt>Games</dt><dd>{shown.games.length}</dd></div>
                <div><dt>Live</dt><dd>{shown.games.filter((g) => g.state === "in").length}</dd></div>
                <div><dt>Final</dt><dd>{shown.games.filter((g) => g.state === "post").length}</dd></div>
              </dl>
            )}
          </SportsBanner>
        )}
        <div className="scores-layout">
          {shown && shown.games.length > 0 && (
            <SortBar sort={sort} sortHref={(next) => href(requestedWeek ? Number(requestedWeek) : null, next)} />
          )}
          <div className="scores-body" ref={scoreBody}>
            {error && (
              <p className="mb-4 max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                {data ? error : `Couldn't load scores: ${error}`}
              </p>
            )}

            {!shown && !error && <p className="py-32 text-center type-caption text-muted-foreground">Loading scores…</p>}

            {shown && shown.games.length === 0 && (
              <p className="text-muted-foreground">No games scheduled for week {shown.week}.</p>
            )}

            {shown && shown.games.length > 0 && (
              <>
                <GameGrid games={sortGames(shown.games, sort)} firstTd={shown.firstTd ?? {}} picks={shown.totalPicks ?? {}} />
                <TotalPicksRecord picks={Object.values(shown.totalPicks ?? {})} />
              </>
            )}

            {shown && shown.byes.length > 0 && (
              <p className="mt-6 type-caption text-muted-foreground">On bye: {shown.byes.join(", ")}</p>
            )}

            {shown?.totalsProblem && <p className="mt-2 type-fine text-muted-foreground">{shown.totalsProblem}</p>}

            {shown?.predictions && (
              <>
                <Predictions
                  id="two-plus-td-picks"
                  title="Claude's 2+ TD picks"
                  predictions={shown.predictions.filter((p) => p.market === "two_plus_td")}
                />
                <Predictions
                  id="first-td-picks"
                  title="Claude's first TD picks"
                  predictions={shown.predictions.filter((p) => p.market === "first_td")}
                />
              </>
            )}

            {shown?.tdScorers && shown.games.some((g) => g.state !== "pre") && <TdScorers {...shown.tdScorers} />}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function WeekPanel({
  data,
  activeWeek,
  anyLive,
  linkTo,
}: {
  data: ScoresData | null;
  activeWeek: number | null;
  anyLive: boolean;
  linkTo: (week: number) => string;
}) {
  const { setOpenMobile } = useSidebar();
  const weeks = Array.from({ length: data?.weeks ?? 0 }, (_, i) => i + 1);

  return (
    <Sidebar>
      <PanelHeader live={anyLive} fetchedAt={data?.fetchedAt ?? null} />
      <SidebarContent>
        <SectionNav />
        {weeks.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Weeks</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {weeks.map((week) => (
                  <SidebarMenuItem key={week}>
                    <SidebarMenuButton
                      isActive={week === activeWeek}
                      render={<Link href={linkTo(week)} />}
                      onClick={() => setOpenMobile(false)}
                    >
                      <span className="truncate">Week {week}</span>
                    </SidebarMenuButton>
                    {week === data?.currentWeek && <SidebarMenuBadge className="text-muted-foreground">Now</SidebarMenuBadge>}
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

// Previous and next week beside the title, keeping the sort. A step past week 1 or the last
// regular-season week is shown disabled rather than hidden, so the pair doesn't jump around.
function WeekSteps({
  week,
  weeks,
  linkTo,
  className,
}: {
  week: number;
  weeks: number;
  linkTo: (week: number) => string;
  className?: string;
}) {
  const step = (to: number, label: string, Icon: typeof ChevronLeft) => {
    const style = "grid size-11 place-items-center rounded-full bg-secondary/80 text-muted-foreground";
    if (to < 1 || to > weeks) {
      return (
        <span aria-disabled="true" aria-label={label} className={cn(style, "opacity-40")}>
          <Icon className="size-5" />
        </span>
      );
    }
    return (
      <Link href={linkTo(to)} aria-label={`${label}: week ${to}`} title={`Week ${to}`} className={cn(style, "transition-colors hover:text-foreground")}>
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

// The same pills as the board's sort bar. Kickoff is schedule order; the points sorts put
// games yet to start last.
const SORT_LABELS: Record<Sort, string> = { kickoff: "Kickoff", most: "Most points", fewest: "Fewest points" };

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
        >
          {SORT_LABELS[key]}
        </Link>
      ))}
    </div>
  );
}

// The available width and the theme determine how many matchups fit on a row.
function GameGrid({
  games,
  firstTd,
  picks,
}: {
  games: ScoreGame[];
  firstTd: Record<string, FirstTdScorer | null>;
  picks: Record<string, TotalPick>;
}) {
  return (
    <ul className="scores-grid matchups">
      {games.map((game) => (
        // min-w-0 lets long first-TD text truncate instead of widening the column.
        <li key={game.id} className="min-w-0">
          <GameCard game={game} firstTd={firstTd[game.id]} pick={picks[game.id]} />
        </li>
      ))}
    </ul>
  );
}

// One market's picks for the week (2+ TDs or the first TD), in kickoff order and most likely first
// within a kickoff. Each card carries the model's logo and, once its game starts, what's happened so
// far and a hit or miss mark like a parlay leg.
function Predictions({ id, title, predictions: unsorted }: { id: string; title: string; predictions: Prediction[] }) {
  if (unsorted.length === 0) return null;
  const predictions = [...unsorted].sort(
    (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || b.probability - a.probability || a.name.localeCompare(b.name),
  );
  const decided = predictions.filter((p) => p.status === "hit" || p.status === "missed");
  const hits = decided.filter((p) => p.status === "hit").length;
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-12">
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
                  {/* ESPN's CDN headshot; a missing one hides itself. */}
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

// The card's note, cut to two lines, opens the whole card in a dialog: the player, the full note,
// how the pick stands and its sources.
function PredictionDialog({ prediction: p }: { prediction: Prediction }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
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

// Before kickoff an empty circle. Then what's happened so far: a 2+ TD pick shows his touchdowns,
// a first-TD pick shows who scored first. A check when it hits, an X when it misses.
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

// The positions among the scorers with how many each, skill positions first, anyone else after.
function positionsOf(scorers: TdScorer[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const p of scorers) counts.set(p.position ?? OTHER, (counts.get(p.position ?? OTHER) ?? 0) + 1);
  const rank = (p: string) => (p === OTHER ? 99 : POSITION_ORDER.indexOf(p) === -1 ? 50 : POSITION_ORDER.indexOf(p));
  return [...counts].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

// Everyone who found the end zone this week (rushing plus receiving, as anytime TD bets count it), most first.
function TdScorers({ scorers: all, problem }: { scorers: TdScorer[]; problem: string | null }) {
  const [position, setPosition] = useState<string | null>(null);
  const positions = positionsOf(all);
  // A filter for a position nobody holds any more (another week) shows everyone instead.
  const active = position && positions.some(([p]) => p === position) ? position : null;
  const scorers = active ? all.filter((p) => (p.position ?? OTHER) === active) : all;
  const multi = all.filter((p) => p.touchdowns >= 2).length;
  return (
    <section aria-labelledby="td-scorers-heading" className="mt-12">
      <h2 id="td-scorers-heading" className="score-heading">
        Touchdowns
        {all.length > 0 && (
          <span className="type-caption font-normal text-muted-foreground tabular-nums">
            {all.length} {all.length === 1 ? "player" : "players"}
            {multi > 0 && `, ${multi} with 2+`}
          </span>
        )}
      </h2>
      {positions.length > 1 && (
        <div role="group" aria-label="Filter by position" className="mt-4 flex flex-wrap items-center gap-2 type-caption">
          {[[null, all.length] as const, ...positions].map(([key, count]) => (
            <button
              key={key ?? "all"}
              type="button"
              aria-pressed={key === active}
              onClick={() => setPosition(key)}
              className={cn(
                "rounded-full px-3 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                key === active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {key ?? "All"} <span className="tabular-nums text-muted-foreground">{count}</span>
            </button>
          ))}
        </div>
      )}
      {scorers.length === 0 ? (
        <p className="mt-3 type-caption text-muted-foreground">Nobody has scored a touchdown yet this week.</p>
      ) : (
        <ul className="scores-grid mt-4">
          {scorers.map((p) => (
            <li key={p.athleteId} className="score-tile flex items-center gap-3">
              {/* ESPN's CDN headshot; a missing one hides itself. */}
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
                <span className="font-heading type-tagline font-semibold tabular-nums">{p.touchdowns}</span>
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

// How a final total landed against the line, as a badge: green for over, red for under, grey on a
// push (only possible on a whole-number line).
const OVER_UNDER: Record<"over" | "under" | "push", { label: string; className: string }> = {
  over: { label: "Over", className: "bg-hit text-white dark:text-black" },
  under: { label: "Under", className: "bg-miss text-white" },
  push: { label: "Push", className: "bg-secondary text-muted-foreground" },
};

function OverUnderBadge({ total, line }: { total: number; line: number }) {
  const result = OVER_UNDER[total > line ? "over" : total < line ? "under" : "push"];
  return <Badge className={cn("h-5 px-2", result.className)}>{result.label}</Badge>;
}

// The game's first touchdown, under the scores: who, how and when. Shown once the
// game starts; "No TD yet" until someone scores, or "No touchdowns" in a final without one. A game
// whose plays couldn't be read (undefined) shows nothing.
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

// How the week's over/under picks are doing once any has been decided, under the grid.
function TotalPicksRecord({ picks }: { picks: TotalPick[] }) {
  const decided = picks.filter((p) => p.status === "hit" || p.status === "missed");
  if (decided.length === 0) return null;
  const hits = decided.filter((p) => p.status === "hit").length;
  return (
    <p className="mt-4 flex flex-wrap items-center gap-2 type-caption text-muted-foreground">
      <SiClaude aria-hidden className="size-3.5 text-[#D97757]" />
      Claude&apos;s over/under picks: <span className="text-foreground tabular-nums">{hits} of {decided.length}</span> right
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

// The model's over/under pick for the game: which side, against what line, how sure, and once the
// game starts whether it has come in. The reasoning shows on hover.
function TotalPickLine({ pick }: { pick: TotalPick }) {
  const mark = PICK_MARK[pick.status];
  return (
    <div className="score-extra" title={pick.note ?? undefined}>
      {pick.model === "claude" ? (
        <SiClaude role="img" aria-label="Claude's pick" className="size-3.5 shrink-0 text-[#D97757]" />
      ) : (
        <span className="shrink-0 text-muted-foreground">Pick</span>
      )}
      <span className="min-w-0 truncate">
        <span className="font-semibold capitalize">{pick.pick}</span> <span className="tabular-nums">{pick.line}</span>
        <span className="text-muted-foreground tabular-nums"> · {Math.round(pick.probability * 100)}%</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        <FlipToggle />
        <span className={cn("flex items-center gap-1", mark.className)}>
          {pick.status === "push" && "Push"}
          <mark.Icon role="img" aria-label={mark.label} className="size-3.5" />
        </span>
      </span>
    </div>
  );
}

function TeamLogo({ team }: { team: ScoreGame["home"] }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/team-logos/nfl/${team.abbr.toLowerCase()}.png`}
      alt=""
      width={40}
      height={40}
      onError={(e) => (e.currentTarget.hidden = true)}
      className="team-logo"
    />
  );
}

function Matchup({ game }: { game: ScoreGame }) {
  const design = useDesign();
  const started = game.state !== "pre";
  const projected = !started && game.overUnder !== null && game.spread !== null
    ? impliedPoints(game.overUnder, game.spread) : null;
  const sides = ["away", "home"] as const;
  const winner = (side: (typeof sides)[number]) =>
    game.state === "post" && game[side].score > game[side === "away" ? "home" : "away"].score;
  const points = (side: (typeof sides)[number]) => (
    <span className="team-points">
      {started ? game[side].score : projected ? (
        <span title={`${game[side].abbr} implied points, from the over/under and spread`}>
          {design === "volt" && <span className="implied-label">Implied</span>}
          {projected[side].toLocaleString(undefined, { maximumFractionDigits: 1 })}
        </span>
      ) : "–"}
    </span>
  );

  if (design === "press") {
    // Use actual period counts to include overtime and leave unplayed quarters blank.
    const periods = Array.from({ length: Math.max(4, game.away.quarters.length, game.home.quarters.length) }, (_, i) => i);
    return (
      <table className="box-score">
        <thead>
          <tr>
            <th scope="col">Team</th>
            {started ? periods.map((i) => (
              <th key={i} scope="col">{i < 4 ? i + 1 : i === 4 ? "OT" : `OT${i - 3}`}</th>
            )) : <th scope="col">Record</th>}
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
                    <TeamLogo team={team} />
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
            <TeamLogo team={team} />
            <span className="team-info">
              <span className="team-name">{team.name}</span>
              <span className="team-abbr" title={team.name}>{team.abbr}</span>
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

function GameCard({ game, firstTd, pick }: { game: ScoreGame; firstTd?: FirstTdScorer | null; pick?: TotalPick }) {
  const started = game.state !== "pre";
  const kickoff = new Date(game.date).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  const card = (
    <article aria-label={`${game.away.abbr} at ${game.home.abbr}`} data-state={game.state} className="score-tile game-card">
      <div className="game-header">
        <span className="game-time">
          {game.state === "in" && <span className="size-1.5 animate-pulse-soft rounded-full bg-current" aria-label="Live" />}
          {started ? game.detail : kickoff}
        </span>
        <span className="game-line">
          {started && <span>Total <b>{game.total}</b></span>}
          {game.overUnder !== null && <span>O/U <b>{game.overUnder}</b></span>}
          {game.state === "post" && game.overUnder !== null && <OverUnderBadge total={game.total} line={game.overUnder} />}
        </span>
      </div>
      <Matchup game={game} />
      <FirstTdLine game={game} scorer={firstTd} />
      {pick && <TotalPickLine pick={pick} />}
    </article>
  );
  // Only a card with a pick has anything on its back.
  if (!pick) return card;
  return (
    <FlipCard label={`${game.away.abbr} at ${game.home.abbr} over/under pick`} back={<TotalPickBack pick={pick} />}>
      {card}
    </FlipCard>
  );
}

// A card that turns over to show its back: where a pick's evidence came from. Clicking anywhere on
// it flips it, except on its links and buttons, or when the click ends a text selection; FlipToggle
// is the keyboard way in. The front sets the card's height and the back fits inside it (scrolling
// if it must), so flipping never reflows the grid. The face turned away is inert, so neither
// tabbing nor a screen reader lands on it.
const FlipContext = createContext<(() => void) | null>(null);

function FlipCard({ label, back, children }: { label: string; back: ReactNode; children: ReactNode }) {
  const [flipped, setFlipped] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Flipping by the button moves focus to the button on the other face, which is about to be the one showing.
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
    // A dialog opened from the card is portaled out of it, but its clicks still bubble here through React.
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

// Turns the card over: "Sources" on the front, "Back" on the back. Each face keeps its own label, so
// the one turning away doesn't change mid-flip.
function FlipToggle({ back = false }: { back?: boolean }) {
  const toggle = useContext(FlipContext);
  if (!toggle) return null;
  return (
    <button
      type="button"
      data-flip-toggle
      onClick={toggle}
      className="flex items-center gap-1 rounded-sm text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {back ? (
        <>
          <RotateCcw aria-hidden className="size-3" />
          Back
        </>
      ) : (
        "Sources"
      )}
    </button>
  );
}

// The back of a card: which pick it is, its note when the front doesn't show it, and the pages its
// evidence came from.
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

// The pages a pick's evidence came from, or a line saying it has none.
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

// "espn.com" for https://www.espn.com/nfl/...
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
