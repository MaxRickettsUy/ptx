"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PanelHeader, SectionNav } from "@/components/section-nav";
import { SeasonStats } from "@/components/stats";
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
import type { SeasonScores } from "@/lib/season";
import { cn } from "@/lib/utils";

const LIVE_POLL_MS = 15_000;
const IDLE_POLL_MS = 60_000;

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

const weekAnchor = (week: number) => `week-${week}`;

// Every week played so far on one page, newest first, then the season's totals. The sidebar's
// week list jumps down the page; /scores?week=N (the old per-week link) lands on that week.
export function Scores() {
  const params = useSearchParams();
  const requestedWeek = params.get("week");
  const sort: Sort = SORTS.find((s) => s === params.get("sort")) ?? "most";

  const [data, setData] = useState<SeasonScores | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/scores", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setData(body);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const anyLive = data?.weeks.some((w) => w.games.some((g) => g.state === "in")) ?? false;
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

  // An old per-week link scrolls to its week once, when the weeks first arrive.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!data || !requestedWeek || scrolled.current) return;
    scrolled.current = true;
    document.getElementById(weekAnchor(Number(requestedWeek)))?.scrollIntoView();
  }, [data, requestedWeek]);

  // Shares the board's setting, so the panel stays open or closed when switching sections.
  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);

  const sortHref = (next: Sort) => (next === "most" ? "/scores" : `/scores?sort=${next}`);

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <WeekPanel weeks={data?.weeks ?? []} fetchedAt={data?.fetchedAt ?? null} anyLive={anyLive} />
      <SidebarInset>
        <section className="flex-1 px-5 py-20 xl:pt-14">
          <div className="mx-auto w-full max-w-[1320px]">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
              <h1 className="min-w-0 font-heading type-display sm:type-hero">Scores.</h1>
            </div>

            {error && (
              <p className="mt-8 max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                {data ? error : `Couldn't load scores: ${error}`}
              </p>
            )}

            {!data && !error && <p className="py-32 text-center type-caption text-muted-foreground">Loading scores…</p>}

            {data && data.weeks.length > 0 && (
              <>
                <SortBar sort={sort} sortHref={sortHref} />
                {/* Four weeks across on a wide screen, newest first, each cell one week's games. Every row
                    is as tall as the longest week, so a week with byes leaves space rather than a short card. */}
                <div className="mt-6 grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {data.weeks.map((week, i) => (
                    <WeekCell key={week.week} week={week} sort={sort} current={i === 0 && week.currentWeek === week.week} />
                  ))}
                </div>
              </>
            )}

            <SeasonStats />
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}

function WeekCell({ week, sort, current }: { week: WeekScores; sort: Sort; current: boolean }) {
  const id = weekAnchor(week.week);
  return (
    // scroll-mt keeps the heading clear of Safari's translucent toolbar when jumped to.
    <section id={id} aria-labelledby={`${id}-heading`} className="flex scroll-mt-14 flex-col rounded-xl border bg-card py-3">
      <h2 id={`${id}-heading`} className="flex items-baseline justify-between gap-3 px-4 pb-2 font-heading type-tagline font-semibold">
        Week {week.week}
        {current && <span className="type-fine font-normal text-primary">This week</span>}
      </h2>
      {week.games.length === 0 ? (
        <p className="px-4 type-caption text-muted-foreground">No games scheduled.</p>
      ) : (
        <ul className="type-caption tabular-nums">
          {sortGames(week.games, sort).map((game) => (
            <GameRow key={game.id} game={game} />
          ))}
        </ul>
      )}
      {week.byes.length > 0 && <p className="mt-auto px-4 pt-2 type-fine text-muted-foreground">Bye: {week.byes.join(", ")}</p>}
    </section>
  );
}

function WeekPanel({ weeks, fetchedAt, anyLive }: { weeks: WeekScores[]; fetchedAt: string | null; anyLive: boolean }) {
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar>
      <PanelHeader live={anyLive} fetchedAt={fetchedAt} />
      <SidebarContent>
        <SectionNav />
        {weeks.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Jump to</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {weeks.map((week, i) => {
                  const live = week.games.some((g) => g.state === "in");
                  return (
                    <SidebarMenuItem key={week.week}>
                      <SidebarMenuButton render={<a href={`#${weekAnchor(week.week)}`} />} onClick={() => setOpenMobile(false)}>
                        <span className={cn("size-1.5 shrink-0 rounded-full", live ? "animate-pulse-soft bg-primary" : "bg-transparent")} />
                        <span className="truncate">Week {week.week}</span>
                      </SidebarMenuButton>
                      {i === 0 && week.currentWeek === week.week && <SidebarMenuBadge className="text-muted-foreground">Now</SidebarMenuBadge>}
                    </SidebarMenuItem>
                  );
                })}
                <SidebarMenuItem>
                  <SidebarMenuButton render={<a href="#season-heading" />} onClick={() => setOpenMobile(false)}>
                    <span className="size-1.5 shrink-0" />
                    <span className="truncate">Season so far</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
    </Sidebar>
  );
}

// The same pills as the board's sort bar. Kickoff is schedule order; the points sorts put
// games yet to start last.
const SORT_LABELS: Record<Sort, string> = { kickoff: "Kickoff", most: "Most points", fewest: "Fewest points" };

function SortBar({ sort, sortHref }: { sort: Sort; sortHref: (sort: Sort) => string }) {
  return (
    <div role="group" aria-label="Sort games" className="mt-8 flex flex-wrap items-center gap-1 type-caption">
      <span className="mr-1 rounded-full bg-black/30 px-3 py-1 text-muted-foreground">Sort by</span>
      {SORTS.map((key) => (
        <Link
          key={key}
          href={sortHref(key)}
          replace
          scroll={false}
          aria-current={key === sort ? "true" : undefined}
          className={cn(
            "rounded-full px-3 py-1 transition-colors",
            key === sort ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {SORT_LABELS[key]}
        </Link>
      ))}
    </div>
  );
}

// One game in a week's cell: away and home with their scores (the winner in green), then the
// combined total, or the kickoff time or live clock when there's no final yet.
function GameRow({ game }: { game: ScoreGame }) {
  const started = game.state !== "pre";
  const final = game.state === "post";
  const side = (team: ScoreGame["home"], other: ScoreGame["home"]) => {
    const won = final && team.score > other.score;
    return (
      <span className={cn("flex items-center gap-1.5", won ? "font-semibold text-hit" : final && "text-muted-foreground")}>
        {/* Small local files, so next/image would add nothing; a missing logo hides itself. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/team-logos/nfl/${team.abbr.toLowerCase()}.png`}
          alt=""
          width={16}
          height={16}
          onError={(e) => (e.currentTarget.hidden = true)}
          className="size-4 object-contain"
        />
        <span className="w-9">{team.abbr}</span>
        <span className="w-5 text-right">{started ? team.score : ""}</span>
      </span>
    );
  };
  const kickoff = new Date(game.date).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

  return (
    <li
      aria-label={`${game.away.abbr} at ${game.home.abbr}`}
      className="flex items-center justify-between gap-2 px-4 py-1 even:bg-black/20"
    >
      <span className="flex items-center gap-3">
        {side(game.away, game.home)}
        {side(game.home, game.away)}
      </span>
      {final ? (
        <span className="font-semibold">{game.total}</span>
      ) : (
        <span className={cn("type-fine whitespace-nowrap", game.state === "in" ? "text-primary" : "text-muted-foreground")}>
          {started ? game.detail : kickoff}
        </span>
      )}
    </li>
  );
}
