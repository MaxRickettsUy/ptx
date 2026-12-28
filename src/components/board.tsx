"use client";

import { BoardBanner } from "./board-banner";
import { useDesign } from "./design";
import {
  ArrowDown, ArrowUp, ChevronDown, ChevronRight, Circle, CircleCheck, CircleSlash, CircleX,
  Copy, FlaskConical, ListFilter, Lock, UserRound,
} from "lucide-react";
import Link from "next/link";
import type { IconType } from "react-icons";
import { BsOpenai } from "react-icons/bs";
import { SiClaude, SiGooglegemini } from "react-icons/si";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PanelHeader, SectionNav } from "@/components/section-nav";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PlayerLink } from "@/components/player-link";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Board as BoardData, BoardLeg, BoardParlay } from "@/lib/board";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useStoredFlag, useStoredValue } from "@/hooks/use-stored-flag";
import { groupByDay, panelDays, type DayGroup, type DayRollup } from "@/lib/days";
import type { LegStatus, ParlayStatus } from "@/lib/grade";
import { FLAGS, MODEL_HINT, MODELS, type Model, type SlipLabels } from "@/lib/labels";
import { formatMoney, formatPrice, impliedPayout, parsePrice } from "@/lib/odds";
import type { Sport } from "@/lib/stats";
import { cn } from "@/lib/utils";

const LIVE_POLL_MS = 15_000;
const IDLE_POLL_MS = 60_000;

// From this width the full slip gets its own column beside the lanes; below it, it slides in over them.
const DETAIL_COLUMN_QUERY = "(min-width: 1400px)";
// On a phone it's a bottom sheet you can drag down to close instead.
const PHONE_QUERY = "(max-width: 767px)";

export function Board() {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/board", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setBoard(data);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const anyLive = board?.anyLive ?? false;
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

  async function markLost(parlay: BoardParlay, markedLost: boolean) {
    const res = await fetch(`/api/parlays/${parlay.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markedLost }),
    });
    if (!res.ok) {
      setError("Couldn't update that slip.");
      return;
    }
    refresh();
  }

  async function lockIn(parlay: BoardParlay, lockedIn: boolean) {
    const res = await fetch(`/api/parlays/${parlay.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lockedIn }),
    });
    if (!res.ok) {
      setError("Couldn't update that slip.");
      return;
    }
    refresh();
  }

  async function setStake(parlay: BoardParlay, stake: Stake) {
    const res = await fetch(`/api/parlays/${parlay.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stake),
    });
    if (!res.ok) {
      setError((await res.json().catch(() => null))?.error ?? "Couldn't save the wager.");
      return;
    }
    refresh();
  }

  async function voidLeg(leg: BoardLeg, voided: boolean) {
    const res = await fetch(`/api/legs/${leg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voided }),
    });
    if (!res.ok) {
      setError(voided ? "Couldn't void that leg." : "Couldn't restore that leg.");
      return;
    }
    refresh();
  }

  async function remove(parlay: BoardParlay) {
    const res = await fetch(`/api/parlays/${parlay.id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Couldn't delete that slip.");
      return;
    }
    refresh();
  }

  const problem = error ?? (board && board.problems.length > 0 ? board.problems.join(" ") : null);
  const days = board ? groupByDay(board.parlays, new Date(board.fetchedAt)) : [];

  // Each day is its own page at /?day=YYYY-MM-DD. With no day chosen, land on the most
  // relevant one: today, else the next upcoming day, else the latest past day.
  const requested = useSearchParams().get("day");
  const day = days.find((d) => d.key === requested) ?? (requested ? null : days[0]) ?? null;

  // The card and list layouts have room for details at smaller widths than Classic's three lanes.
  const design = useDesign();
  const classic = design === "classic";
  const hasDetailColumn = useMediaQuery(classic ? DETAIL_COLUMN_QUERY : "(min-width: 1080px)");
  const isPhone = useMediaQuery(PHONE_QUERY);
  // Whether the left panel is showing on desktop; remembered across reloads.
  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sort, setSort] = useStoredValue<SlipSort>("parlay-board:sort", "kickoff:asc", isSlipSort);
  const slips = sortSlips(day?.parlays ?? [], sort);
  const [filter, setFilter] = useState<{ day: string; key: FilterKey } | null>(null);
  const activeFilter = !classic && filter && filter.day === day?.key ? filter.key : "All";
  const visible = activeFilter === "All" ? slips : slips.filter(FILTERS[activeFilter]);
  const selected =
    visible.find((p) => p.id === selectedId) ??
    (hasDetailColumn ? (visible.find((p) => p.status === "live") ?? visible[0] ?? null) : null);
  const actions: SlipActions = { onDelete: remove, onMarkLost: markLost, onLockIn: lockIn, onSetStake: setStake, onVoidLeg: voidLeg };

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <SidePanel board={board} days={days} activeKey={day?.key ?? null} />
      <SidebarInset className={classic ? "xl:h-svh xl:overflow-hidden" : "arena"}>
        {!classic && <BoardBanner day={day} days={days} />}
        {!board ? (
          <p className="py-32 text-center type-caption text-muted-foreground">
            {error ? `Couldn't load the board: ${error}` : "Loading the board…"}
          </p>
        ) : (
          <section className={classic ? "flex-1 px-4 py-5 md:px-5 md:pt-12 xl:min-h-0 min-[1400px]:flex min-[1400px]:gap-5" : "board-layout"}>
            <div className={classic ? "mx-auto w-full max-w-[1320px] xl:flex xl:h-full xl:flex-col min-[1400px]:min-w-0 min-[1400px]:flex-1" : "slip-list"}>
              {classic && (
                <div className="flex items-center gap-3">
                  <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
                  <h1 className="min-w-0 font-heading type-display sm:type-hero">{day ? `${day.label}.` : "Your parlays."}</h1>
                </div>
              )}

              {problem && (
                <p className="mt-8 max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                  {problem}
                </p>
              )}

              {days.length === 0 && (
                <p className="mt-6 max-w-md text-muted-foreground">
                  Nothing on the board yet. Open Claude Code in this project and run{" "}
                  <code className="rounded-xs bg-track px-1.5 py-0.5 font-mono type-caption text-foreground">/parlay</code>.
                  Once you approve a slip it appears here and tracks itself.
                </p>
              )}

              {!day && days.length > 0 && (
                <p className="mt-6 text-muted-foreground">
                  No slips on that day.{" "}
                  <Button variant="link" nativeButton={false} title={`Show ${days[0].label}`} render={<Link href="/" />}>
                    Show {days[0].label}
                  </Button>
                </p>
              )}

              {day && (classic ? (
                <>
                  <SortBar sort={sort} onSort={setSort} />
                  <Lanes key={day.key} parlays={slips} past={day.past} selectedId={selected?.id ?? null} onSelect={setSelectedId} />
                </>
              ) : (
                <>
                  <BoardTools slips={slips} active={activeFilter} sort={sort} onSort={setSort}
                    onFilter={(key) => setFilter({ day: day.key, key })} />
                  <div className="tickets" key={day.key + activeFilter}>
                    {visible.map((parlay) => (
                      <Ticket key={parlay.id} parlay={parlay} selected={parlay.id === selected?.id} onSelect={() => setSelectedId(parlay.id)} />
                    ))}
                    {!visible.length && (
                      <p className="col-span-full py-16 text-center type-caption text-muted-foreground">
                        No {activeFilter.toLowerCase()} slips.{" "}
                        <button title="Show all slips" className="text-primary underline" onClick={() => setFilter(null)}>Show all</button>
                      </p>
                    )}
                  </div>
                </>
              ))}
            </div>

            {hasDetailColumn && selected && (
              <aside aria-label="Selected slip" className={classic ? "h-full w-[26rem] shrink-0 rounded-xl bg-primary/75 p-1.5" : "inspection"}>
                <SlipDetail key={selected.id} parlay={selected} {...actions} />
              </aside>
            )}
          </section>
        )}
      </SidebarInset>

      {isPhone && (
        <Drawer open={selected !== null} onOpenChange={(open) => !open && setSelectedId(null)}>
          <DrawerContent className="h-[90dvh]">
            <DrawerTitle className="sr-only">{selected?.name ?? "Slip"}</DrawerTitle>
            <DrawerDescription className="sr-only">The slip&apos;s legs, wager and actions. Drag down to close.</DrawerDescription>
            {selected && <SlipDetail key={selected.id} parlay={selected} {...actions} />}
          </DrawerContent>
        </Drawer>
      )}

      {!hasDetailColumn && !isPhone && (
        <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelectedId(null)}>
          <SheetContent side="right" className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
            <SheetHeader className="sr-only">
              <SheetTitle>{selected?.name ?? "Slip"}</SheetTitle>
              <SheetDescription>The slip&apos;s legs, wager and actions.</SheetDescription>
            </SheetHeader>
            {selected && <SlipDetail key={selected.id} parlay={selected} inSheet {...actions} />}
          </SheetContent>
        </Sheet>
      )}
    </SidebarProvider>
  );
}

// Today and upcoming days, then yesterday, are listed one by one; older days fold into a month (this
// year) or a year (before that), which opens to list its days. The fold holding the day on screen
// starts open, and any fold can be opened or closed by hand.
function SidePanel({ board, days, activeKey }: { board: BoardData | null; days: DayGroup[]; activeKey: string | null }) {
  const { setOpenMobile } = useSidebar();
  const { upcoming, yesterday, rollups } = panelDays(days, board ? new Date(board.fetchedAt) : new Date());
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const isLive = (list: DayGroup[]) => list.some((day) => day.parlays.some((p) => p.status === "live"));
  const liveDot = (live: boolean) => (
    <span className={cn("size-1.5 shrink-0 rounded-full", live ? "animate-pulse-soft bg-primary" : "bg-transparent")} />
  );

  const dayItem = (day: DayGroup) => (
    <SidebarMenuItem key={day.key}>
      <SidebarMenuButton
        isActive={day.key === activeKey}
        title={`Show ${day.label}`}
        render={<Link href={`/?day=${day.key}`} />}
        onClick={() => setOpenMobile(false)}
      >
        {liveDot(isLive([day]))}
        <span className="truncate">{day.label}</span>
      </SidebarMenuButton>
      <SidebarMenuBadge className="text-muted-foreground">{day.parlays.length}</SidebarMenuBadge>
    </SidebarMenuItem>
  );

  const rollupItem = (rollup: DayRollup) => {
    const open = toggled[rollup.key] ?? rollup.days.some((day) => day.key === activeKey);
    const slips = rollup.days.reduce((n, day) => n + day.parlays.length, 0);
    return (
      <SidebarMenuItem key={rollup.key}>
        <SidebarMenuButton aria-expanded={open} onClick={() => setToggled((t) => ({ ...t, [rollup.key]: !open }))} title={`${open ? "Hide" : "Show"} the days in ${rollup.label}`}>
          <ChevronRight aria-hidden className={cn("transition-transform", open && "rotate-90")} />
          <span className="truncate">{rollup.label}</span>
          {liveDot(isLive(rollup.days))}
        </SidebarMenuButton>
        <SidebarMenuBadge className="text-muted-foreground">{slips}</SidebarMenuBadge>
        {open && (
          <SidebarMenuSub>
            {rollup.days.map((day) => (
              <SidebarMenuSubItem key={day.key}>
                <SidebarMenuSubButton
                  isActive={day.key === activeKey}
                  title={`Show ${day.label}`}
                  render={<Link href={`/?day=${day.key}`} />}
                  onClick={() => setOpenMobile(false)}
                >
                  <span className="min-w-0 flex-1 truncate">{day.label}</span>
                  <span className="text-muted-foreground tabular-nums">{day.parlays.length}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        )}
      </SidebarMenuItem>
    );
  };

  const group = (label: string, items: React.ReactNode[]) =>
    items.length > 0 && (
      <SidebarGroup>
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>{items}</SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );

  return (
    <Sidebar>
      <PanelHeader live={board?.anyLive ?? false} fetchedAt={board?.fetchedAt ?? null} />
      <SidebarContent>
        <SectionNav />
        {group("Upcoming", upcoming.map(dayItem))}
        {group("Earlier", [...(yesterday ? [dayItem(yesterday)] : []), ...rollups.map(rollupItem)])}
      </SidebarContent>
      <SidebarFooter className="px-4 pb-5 type-fine text-muted-foreground">
        <p className={process.env.NODE_ENV === "development" ? "pl-12" : undefined}>
          Build with <code className="font-mono text-foreground">/parlay</code> in Claude Code
        </p>
      </SidebarFooter>
    </Sidebar>
  );
}

// An empty lane starts collapsed. On a past day, the lanes still in play do too: whatever is
// left in them is usually a slip that never got graded, not something to watch.
const LANES: { title: string; empty: string; statuses: ParlayStatus[]; collapsedWhenPast: boolean; className?: string }[] = [
  { title: "Pending", empty: "Nothing waiting to start.", statuses: ["pending"], collapsedWhenPast: true },
  // Stacked on a phone, the live lane goes first since it's the one being watched.
  {
    title: "In progress",
    empty: "Nothing in play right now.",
    statuses: ["live"],
    collapsedWhenPast: true,
    className: "order-first xl:order-none",
  },
  { title: "Settled", empty: "Nothing settled yet.", statuses: ["won", "lost", "push"], collapsedWhenPast: false },
];

type Stake = { wager: number | null; odds: number | null; multiplier: number | null; payout: number | null; labels: SlipLabels };

type SlipActions = {
  onDelete: (parlay: BoardParlay) => void;
  onMarkLost: (parlay: BoardParlay, markedLost: boolean) => void;
  onLockIn: (parlay: BoardParlay, lockedIn: boolean) => void;
  onSetStake: (parlay: BoardParlay, stake: Stake) => void;
  onVoidLeg: (leg: BoardLeg, voided: boolean) => void;
};

// How the lanes are ordered, as "key:direction". Kickoff is the day's own order, soonest first.
const SORT_KEYS = [
  { key: "kickoff", label: "Kickoff", value: null },
  { key: "legs", label: "Legs", value: (p: BoardParlay) => p.legs.length },
  { key: "missed", label: "Missed legs", value: (p: BoardParlay) => p.legs.filter((l) => l.status === "lost").length },
  { key: "payout", label: "Payout", value: (p: BoardParlay) => p.payout },
  { key: "wager", label: "Wager", value: (p: BoardParlay) => p.wager },
  // High to low puts the bets you really placed first.
  { key: "locked", label: "Locked in", value: (p: BoardParlay) => (p.lockedIn ? 1 : 0) },
  // High to low puts the winners first.
  { key: "won", label: "Won", value: (p: BoardParlay) => (p.status === "won" ? 1 : 0) },
] as const;

type SortKey = (typeof SORT_KEYS)[number]["key"];
type SlipSort = `${SortKey}:${"asc" | "desc"}`;

function isSlipSort(value: string): value is SlipSort {
  const [key, direction] = value.split(":");
  return SORT_KEYS.some((s) => s.key === key) && (direction === "asc" || direction === "desc");
}

// Slips with no wager or payout go last whichever way the sort runs; ties keep kickoff order.
function sortSlips(parlays: BoardParlay[], sort: SlipSort): BoardParlay[] {
  const [key, direction] = sort.split(":") as [SortKey, "asc" | "desc"];
  const value = SORT_KEYS.find((s) => s.key === key)?.value;
  if (!value) return direction === "desc" ? [...parlays].reverse() : parlays;
  return [...parlays].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return direction === "desc" ? y - x : x - y;
  });
}

// A new key sorts high to low (kickoff soonest first); choosing the current one flips it.
function SortBar({ sort, onSort }: { sort: SlipSort; onSort: (sort: SlipSort) => void }) {
  const [current, direction] = sort.split(":") as [SortKey, "asc" | "desc"];
  return (
    <div role="group" aria-label="Sort slips" className="mt-5 flex flex-wrap items-center gap-2 type-caption">
      <span className="rounded-full bg-black/30 px-3 py-1.5 text-muted-foreground">Sort by</span>
      {SORT_KEYS.map(({ key, label }) => {
        const active = key === current;
        const flipped = direction === "asc" ? "desc" : "asc";
        const next: SlipSort = active ? `${key}:${flipped}` : `${key}:${key === "kickoff" ? "asc" : "desc"}`;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onSort(next)}
            title={active ? "Reverse the order" : `Sort by ${label.toLowerCase()}`}
            className={cn(
              "cursor-pointer rounded-full px-3 py-1.5 transition-colors",
              active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            {active && <span aria-label={direction === "asc" ? ", ascending" : ", descending"}> {direction === "asc" ? "↑" : "↓"}</span>}
          </button>
        );
      })}
    </div>
  );
}

// Any lane can be collapsed to its header. Side by side, a collapsed lane shrinks to a narrow
// strip with its title running down it and the open lanes take the room. Which lanes are open
// is kept per visit to a day (the board keys this by day), so leaving a day resets it.
function Lanes({
  parlays,
  past,
  selectedId,
  onSelect,
}: {
  parlays: BoardParlay[];
  past: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const slipsIn = (lane: (typeof LANES)[number]) => parlays.filter((p) => lane.statuses.includes(p.status));
  // A lane the user hasn't touched follows its slips, so it opens by itself once one arrives.
  const isCollapsed = (lane: (typeof LANES)[number]) =>
    toggled[lane.title] ?? (slipsIn(lane).length === 0 || (past && lane.collapsedWhenPast));
  const columns = LANES.map((lane) => (isCollapsed(lane) ? "auto" : "minmax(0,1fr)")).join(" ");

  return (
    <div
      style={{ "--lanes": columns } as React.CSSProperties}
      className="mt-5 grid items-start gap-5 xl:min-h-0 xl:flex-1 xl:grid-cols-(--lanes) xl:grid-rows-[minmax(0,1fr)]"
    >
      {LANES.map((lane) => {
        const slips = slipsIn(lane);
        const collapsed = isCollapsed(lane);
        return (
          <section
            key={lane.title}
            className={cn("rounded-xl bg-black/30 p-3 xl:flex xl:h-full xl:flex-col", collapsed && "xl:w-12 xl:px-0", lane.className)}
            aria-label={lane.title}
          >
            <h2 className={cn("shrink-0 font-heading type-tagline font-semibold", collapsed && "xl:h-full")}>
              <button
                type="button"
                aria-expanded={!collapsed}
                onClick={() => setToggled((t) => ({ ...t, [lane.title]: !collapsed }))}
                title={`${collapsed ? "Open" : "Collapse"} ${lane.title}`}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 pt-2 text-left transition-colors hover:text-foreground",
                  collapsed
                    ? "pb-2 text-muted-foreground xl:h-full xl:items-center xl:px-0 xl:pt-3 xl:[writing-mode:vertical-rl]"
                    : "pb-4",
                )}
              >
                <ChevronDown
                  aria-hidden
                  className={cn("size-4 shrink-0 text-muted-foreground transition-transform", collapsed && "-rotate-90")}
                />
                <span className={cn("min-w-0 flex-1", collapsed && "xl:flex-none")}>{lane.title}</span>
                <span className="type-caption font-normal text-muted-foreground tabular-nums">{slips.length}</span>
              </button>
            </h2>
            {collapsed ? null : slips.length === 0 ? (
              <p className="rounded-xl border border-dashed px-6 py-10 text-center type-caption text-muted-foreground">
                {lane.empty}
              </p>
            ) : (
              <div data-slot="lane-body" className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:flex xl:min-h-0 xl:flex-col xl:overflow-y-auto">
                {slips.map((parlay) => (
                  <SlipPreview key={parlay.id} parlay={parlay} selected={parlay.id === selectedId} onSelect={() => onSelect(parlay.id)} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

const PARLAY_BADGE: Record<ParlayStatus, { label: string; variant: "default" | "secondary" | "outline"; className?: string }> = {
  pending: { label: "Not started", variant: "outline", className: "text-muted-foreground" },
  live: { label: "Live", variant: "default" },
  won: { label: "Won", variant: "default", className: "bg-hit text-white dark:text-black" },
  lost: { label: "Lost", variant: "secondary", className: "text-muted-foreground" },
  push: { label: "Push", variant: "secondary", className: "text-muted-foreground" },
};

function StatusBadge({ parlay }: { parlay: BoardParlay }) {
  const badge = PARLAY_BADGE[parlay.status];
  return (
    <Badge data-outcome={parlay.status} variant={badge.variant} className={badge.className}>
      {parlay.status === "live" && <span className="size-1.5 animate-pulse-soft rounded-full bg-current" />}
      {parlay.markedLost ? "Marked lost" : badge.label}
    </Badge>
  );
}

// A slip still in play keeps a dot (pulsing while live); a settled one shows how it ended as an emoji.
const PREVIEW_DOT: Record<"pending" | "live", string> = {
  pending: "bg-muted-foreground/50",
  live: "animate-pulse-soft bg-primary",
};

const OUTCOME_EMOJI: Record<"won" | "lost" | "push", string> = { won: "💰", lost: "💀", push: "🤝" };
const MARKED_LOST_EMOJI = "🗑️";
// A slip that lost on a single leg gets a sadder mark than the skull.
const LOST_BY_ONE_EMOJI = "😭";

// What a slip looks like in a lane: enough to tell them apart and see how each is doing.
// One mark per leg stands in for the legs themselves; the full slip opens beside the lanes.
// There is no badge here because the lane already says which state the slip is in.
function SlipPreview({ parlay, selected, onSelect }: { parlay: BoardParlay; selected: boolean; onSelect: () => void }) {
  // Pending and in-progress slips don't repeat their lane's name; a settled one says how it ended.
  // The leg marks above already show how many legs have hit, so the line is just this and the wager.
  const outcome = parlay.markedLost
    ? "Marked lost"
    : parlay.status === "pending" || parlay.status === "live"
      ? null
      : PARLAY_BADGE[parlay.status].label;
  const stake =
    parlay.wager !== null && parlay.payout !== null ? `${formatMoney(parlay.wager)} pays ${formatMoney(parlay.payout)}` : null;
  const summary = [outcome, stake].filter(Boolean).join(" · ");
  const inPlay = parlay.status === "pending" || parlay.status === "live";
  const lostByOne = parlay.status === "lost" && parlay.legs.filter((l) => l.status === "lost").length === 1;
  const emoji = parlay.markedLost
    ? MARKED_LOST_EMOJI
    : inPlay
      ? null
      : lostByOne
        ? LOST_BY_ONE_EMOJI
        : OUTCOME_EMOJI[parlay.status as keyof typeof OUTCOME_EMOJI];
  const dot = inPlay ? PREVIEW_DOT[parlay.status as keyof typeof PREVIEW_DOT] : null;
  const teams = slipTeams(parlay);

  return (
    <button
      type="button"
      data-slot="slip-preview"
      aria-pressed={selected}
      onClick={onSelect}
      title={`Open ${parlay.name}`}
      className={cn(
        "grid w-full shrink-0 cursor-pointer grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border p-4 text-left transition-colors",
        selected ? "border-primary" : "border-transparent",
        // A winner is tinted green; mixed into the card colour so it stays as solid as the others.
        parlay.status === "won"
          ? "bg-[color-mix(in_oklab,var(--hit)_12%,var(--card))] hover:bg-[color-mix(in_oklab,var(--hit)_18%,var(--card))]"
          : "bg-card hover:bg-accent",
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="line-clamp-3 min-w-0 type-caption font-semibold wrap-anywhere">{parlay.name}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {parlay.lockedIn && <LockedInMark />}
          <LabelMarks labels={parlay.labels} className="type-fine" />
        </span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        {/* In the In progress lane, a leg still being played fills a ring towards its line. */}
        {parlay.legs.map((leg) =>
          parlay.status === "live" && leg.status === "live" ? (
            <LegRing key={leg.id} leg={leg} className="size-4" />
          ) : (
            <LegMark key={leg.id} status={leg.status} className="size-4" />
          ),
        )}
      </span>
      {(summary || teams.length > 0 || parlay.sports.length > 0) && (
        <span className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="flex min-w-0 items-center gap-2 type-fine text-muted-foreground">
            <LeagueLogos sports={parlay.sports} />
            {summary && (
              <>
                {emoji ? (
                  <span aria-hidden className="shrink-0 leading-none">
                    {emoji}
                  </span>
                ) : (
                  <span className={cn("size-1.5 shrink-0 rounded-full", dot)} />
                )}
                <span className="wrap-anywhere">{summary}</span>
              </>
            )}
          </span>
          <TeamLogos teams={teams} className="ml-auto" />
        </span>
      )}
    </button>
  );
}

// The league mark for each sport on the slip, so NFL and NBA slips tell apart at a glance.
function LeagueLogos({ sports, className }: { sports: Sport[]; className?: string }) {
  if (sports.length === 0) return null;
  return (
    <span className={cn("flex shrink-0 items-center gap-0.5", className)}>
      {sports.map((sport) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={sport}
          src={`/league-logos/${sport}.png`}
          alt={sport.toUpperCase()}
          title={sport.toUpperCase()}
          width={16}
          height={16}
          className="size-4 object-contain"
        />
      ))}
    </span>
  );
}

// Each team with a player on the slip, once, in leg order.
function slipTeams(parlay: BoardParlay): { abbr: string; logo: string }[] {
  const seen = new Map<string, string>();
  for (const leg of parlay.legs) if (leg.team && leg.teamLogo && !seen.has(leg.team)) seen.set(leg.team, leg.teamLogo);
  return [...seen].map(([abbr, logo]) => ({ abbr, logo }));
}

// A slate-wide slip can span a dozen teams, so past a few the rest are counted instead.
const MAX_LOGOS = 4;

function TeamLogos({ teams, className }: { teams: { abbr: string; logo: string }[]; className?: string }) {
  if (teams.length === 0) return null;
  const shown = teams.slice(0, teams.length > MAX_LOGOS ? MAX_LOGOS - 1 : MAX_LOGOS);
  const rest = teams.length - shown.length;
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5", className)} title={teams.map((t) => t.abbr).join(", ")}>
      {shown.map((team) => (
        // Small local files, so next/image would add nothing. A team with no logo on disk hides its
        // broken image rather than showing one.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={team.abbr}
          src={team.logo}
          alt={team.abbr}
          width={20}
          height={20}
          onError={(e) => (e.currentTarget.hidden = true)}
          className="size-5 object-contain"
        />
      ))}
      {rest > 0 && <span className="type-fine text-muted-foreground tabular-nums">+{rest}</span>}
    </span>
  );
}

// The full slip: header, wager band and footer stay put while the legs scroll between them.
function SlipDetail({
  parlay,
  inSheet = false,
  onDelete,
  onMarkLost,
  onLockIn,
  onSetStake,
  onVoidLeg,
}: { parlay: BoardParlay; inSheet?: boolean } & SlipActions) {
  const hits = parlay.legs.filter((l) => l.status === "hit").length;
  const [noteOpen, setNoteOpen] = useState(false);
  const [stakeOpen, setStakeOpen] = useState(false);

  return (
    <Card data-slot="slip-detail" size="sm" className="@container/slip h-full gap-0 rounded-none border-0 pt-0">
      <CardHeader className="shrink-0 grid-cols-[minmax(0,1fr)] rounded-none border-b pt-(--card-spacing)">
        {/* In the slide-over, the close button sits over the top-right corner. */}
        <CardTitle className={cn(inSheet && "pr-10")}>{parlay.name}</CardTitle>
        <div className="mt-2 flex min-w-0 flex-col items-start gap-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <LeagueLogos sports={parlay.sports} />
            <StatusBadge parlay={parlay} />
            {parlay.lockedIn && <LockedInMark />}
            {/* Who built the slip and whether it was really placed; clicking opens the editor. */}
            {Object.values(parlay.labels).some(Boolean) && (
              <button
                type="button"
                aria-label={`Edit labels for ${parlay.name}`}
                onClick={() => setStakeOpen(true)}
                title="Edit this slip's labels, wager and odds"
                className="cursor-pointer leading-none"
              >
                <LabelMarks labels={parlay.labels} />
              </button>
            )}
          </div>
          {parlay.notes && (
            // A one-line preview; the full note opens in a dialog.
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Read the note for ${parlay.name}`}
              onClick={() => setNoteOpen(true)}
              title="Read the full note"
              className="w-full cursor-pointer truncate text-left type-fine text-muted-foreground transition-colors hover:text-foreground"
            >
              {parlay.notes}
            </button>
          )}
        </div>
      </CardHeader>

      <StakeStrip parlay={parlay} onEdit={() => setStakeOpen(true)} />

      {/* Mounted only while open, so its fields start from the slip's current values each time. */}
      {stakeOpen && (
        <StakeDialog
          parlay={parlay}
          onClose={() => setStakeOpen(false)}
          onSave={(stake) => {
            onSetStake(parlay, stake);
            setStakeOpen(false);
          }}
        />
      )}

      <CardContent data-slot="slip-legs" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3">
        <ul className="divide-y">
          {parlay.legs.map((leg) => (
            <LegRow key={leg.id} leg={leg} onVoid={(voided) => onVoidLeg(leg, voided)} />
          ))}
        </ul>
      </CardContent>

      {parlay.notes && (
        <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{parlay.name}</DialogTitle>
              <DialogDescription className="whitespace-pre-wrap">{parlay.notes}</DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
      )}

      <SlipFooter parlay={parlay} hits={hits} onDelete={onDelete} onMarkLost={onMarkLost} onLockIn={onLockIn} />
    </Card>
  );
}

// Simple Icons no longer carries OpenAI's marks, so ChatGPT's comes from Bootstrap Icons.
// Claude's is drawn in its brand orange, Gemini's in its brand blue; OpenAI's mark is monochrome, so it takes the text colour.
const MODEL_ICON: Record<Model, { icon: IconType; className?: string }> = {
  claude: { icon: SiClaude, className: "text-[#D97757]" },
  chatgpt: { icon: BsOpenai },
  gemini: { icon: SiGooglegemini, className: "text-[#4285F4]" },
};

function ModelIcon({ model }: { model: Model }) {
  const { icon: Icon, className } = MODEL_ICON[model];
  return <Icon aria-hidden className={cn("size-[1em] shrink-0", className)} />;
}

// One mark per label, in a fixed order: who built it (person, then model), then whether it was real.
function labelMarks(labels: SlipLabels) {
  const [human, mock] = FLAGS;
  const model = MODELS.find((m) => m.key === labels.model);
  return [
    labels.human && { key: human.key, name: human.name, hint: human.hint, mark: human.emoji },
    model && { key: model.key, name: model.name, hint: `${model.name} ${MODEL_HINT}`, mark: <ModelIcon model={model.key} /> },
    labels.mock && { key: mock.key, name: mock.name, hint: mock.hint, mark: mock.emoji },
  ].filter((mark) => mark !== false && mark !== undefined);
}

// A slip the user really placed with a book.
function LockedInMark() {
  return <Lock role="img" aria-label="Locked in" className="size-3.5 shrink-0 text-hit" />;
}

function LabelMarks({ labels, className }: { labels: SlipLabels; className?: string }) {
  const classic = useDesign() === "classic";
  const shown = labelMarks(labels);
  if (shown.length === 0) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      {shown.map((label) => (
        <span key={label.key} role="img" aria-label={label.name} title={`${label.name}: ${label.hint}`} className="inline-flex">
          {classic ? label.mark : label.key === "human" ? <UserRound size={15} /> : label.key === "mock" ? <FlaskConical size={15} /> : label.mark}
        </span>
      ))}
    </span>
  );
}

// Wager, odds and payout in a fixed band under the header. The whole band opens the editor.
function StakeStrip({ parlay, onEdit }: { parlay: BoardParlay; onEdit: () => void }) {
  const { wager, payout } = parlay;
  const price = formatPrice(parlay);
  const band = "wager-band shrink-0 cursor-pointer border-b px-(--card-spacing) py-3 text-left transition-colors hover:bg-muted/40";

  if (wager === null && price === null && payout === null) {
    return (
      <button type="button" onClick={onEdit} title="Add the wager, odds and labels for this slip" className={cn(band, "type-caption text-primary")}>
        Add wager, odds and labels
      </button>
    );
  }

  const cells = [
    { label: "Wager", value: wager === null ? "–" : formatMoney(wager) },
    { label: "Odds", value: price ?? "–" },
    {
      label: "Payout",
      value: payout === null ? "–" : formatMoney(payout),
      // A won slip's payout is real money; a lost one's never arrives.
      className: parlay.status === "won" ? "text-hit" : parlay.status === "lost" ? "text-muted-foreground line-through" : undefined,
    },
  ];

  return (
    <button type="button" onClick={onEdit} aria-label={`Edit wager and odds for ${parlay.name}`} title="Edit the wager, odds and payout" className={cn(band, "grid grid-cols-3 gap-3")}>
      {cells.map((cell) => (
        <span key={cell.label} className="min-w-0">
          <span className="mb-1 block type-fine text-muted-foreground">{cell.label}</span>
          <span className={cn("block truncate type-caption font-semibold tabular-nums", cell.className)}>{cell.value}</span>
        </span>
      ))}
    </button>
  );
}

function StakeDialog({ parlay, onClose, onSave }: { parlay: BoardParlay; onClose: () => void; onSave: (stake: Stake) => void }) {
  const [wager, setWager] = useState(parlay.wager === null ? "" : String(parlay.wager));
  const [price, setPrice] = useState(formatPrice(parlay) ?? "");
  // Only a payout the user typed is shown; a worked-out one appears as the placeholder instead.
  const [payout, setPayout] = useState(parlay.payoutEntered && parlay.payout !== null ? String(parlay.payout) : "");
  const [labels, setLabels] = useState(parlay.labels);
  const [problem, setProblem] = useState<string | null>(null);

  const amount = (text: string) => (text.trim() === "" ? null : Number(text.replace(/[$,\s]/g, "")));
  const wagerValue = amount(wager);
  const priceValue = parsePrice(price);
  const payoutValue = amount(payout);
  const implied =
    wagerValue !== null && Number.isFinite(wagerValue) && priceValue !== null && priceValue !== "invalid"
      ? impliedPayout(wagerValue, priceValue)
      : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const badAmount = (value: number | null) => value !== null && !(Number.isFinite(value) && value >= 0);
    if (badAmount(wagerValue)) return setProblem("Wager should be an amount, like 10 or 12.50.");
    if (priceValue === "invalid") return setProblem("Odds should be American odds like +450 or -120, or a multiple like 1.9x.");
    if (badAmount(payoutValue)) return setProblem("Payout should be an amount, like 55.");
    onSave({
      wager: wagerValue,
      odds: priceValue?.odds ?? null,
      multiplier: priceValue?.multiplier ?? null,
      payout: payoutValue,
      labels,
    });
  }

  const field = "grid gap-1.5 type-caption text-muted-foreground";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Slip details</DialogTitle>
            <DialogDescription className="type-caption">{parlay.name}</DialogDescription>
          </DialogHeader>
          <label className={field}>
            Wager
            <Input inputMode="decimal" placeholder="10" value={wager} onChange={(e) => setWager(e.target.value)} title="How much you bet" />
          </label>
          <label className={field}>
            Odds or multiple
            <Input inputMode="text" placeholder="+450 or 1.9x" value={price} onChange={(e) => setPrice(e.target.value)} title="The price your book shows, as American odds or a multiple" />
          </label>
          <label className={field}>
            Payout
            <Input
              inputMode="decimal"
              placeholder={implied === null ? "Worked out from wager and odds" : `${implied} from the odds`}
              value={payout}
              onChange={(e) => setPayout(e.target.value)}
              title="Total returned on a win, stake included"
            />
            <span className="type-fine">Total returned on a win, stake included. Leave blank unless your book shows a different figure.</span>
          </label>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 type-caption text-muted-foreground">Labels</legend>
            <div className="flex flex-wrap gap-2">
              {/* Claude and ChatGPT are one label with two values, so turning one on turns the other off. */}
              {[
                { ...FLAGS[0], mark: FLAGS[0].emoji, on: labels.human, toggle: () => setLabels({ ...labels, human: !labels.human }) },
                ...MODELS.map((model) => ({
                  key: model.key,
                  name: model.name,
                  hint: `${model.name} ${MODEL_HINT}`,
                  mark: <ModelIcon model={model.key} />,
                  on: labels.model === model.key,
                  toggle: () => setLabels({ ...labels, model: labels.model === model.key ? null : model.key }),
                })),
                { ...FLAGS[1], mark: FLAGS[1].emoji, on: labels.mock, toggle: () => setLabels({ ...labels, mock: !labels.mock }) },
              ].map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={chip.on}
                  title={chip.hint}
                  onClick={chip.toggle}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 type-caption transition-colors",
                    chip.on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span aria-hidden className="inline-flex">
                    {chip.mark}
                  </span>
                  {chip.name}
                </button>
              ))}
            </div>
          </fieldset>
          {problem && <p className="type-caption text-destructive">{problem}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose} title="Close without saving">
              Cancel
            </Button>
            <Button type="submit" size="sm" title="Save the slip details">
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SlipFooter({
  parlay,
  hits,
  onDelete,
  onMarkLost,
  onLockIn,
}: { parlay: BoardParlay; hits: number } & Pick<SlipActions, "onDelete" | "onMarkLost" | "onLockIn">) {
  const linkClass = "h-auto px-0 type-fine";
  return (
    <CardFooter className="shrink-0 flex-col items-stretch gap-2.5 rounded-none py-3.5 type-fine text-muted-foreground">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="min-w-0 truncate">
          {hits} of {parlay.legs.length} legs hit
          <span className="hidden @[25rem]/slip:inline">
            {" · Added "}
            {new Date(parlay.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-4 whitespace-nowrap">
          {/* Locking in, writing off and their undos are one click each; only deleting asks first. */}
          <Button variant="link" size="sm" title={parlay.lockedIn ? "Mark this slip as not placed" : "Mark this slip as placed with your book"} className={linkClass} onClick={() => onLockIn(parlay, !parlay.lockedIn)}>
            {parlay.lockedIn ? "Unlock" : "Lock in"}
          </Button>
          {parlay.status === "live" && (
            <Button variant="link" size="sm" title="Move this slip to lost before its games finish" className={linkClass} onClick={() => onMarkLost(parlay, true)}>
              Mark lost
            </Button>
          )}
          {parlay.markedLost && (
            <Button variant="link" size="sm" title="Undo marking this slip lost" className={linkClass} onClick={() => onMarkLost(parlay, false)}>
              Reopen
            </Button>
          )}
          <AlertDialog>
            <AlertDialogTrigger title="Delete this slip" render={<Button variant="link" size="sm" className={linkClass} />}>Delete</AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{parlay.name}”?</AlertDialogTitle>
                <AlertDialogDescription>The slip and its legs are removed from the board. This can’t be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel size="sm" title="Keep this slip">Cancel</AlertDialogCancel>
                <AlertDialogAction size="sm" onClick={() => onDelete(parlay)} title="Delete this slip for good">
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </span>
      </div>
      <CopyId id={parlay.id} />
    </CardFooter>
  );
}

// The clipboard API only exists on localhost or HTTPS. The board is also opened from phones over
// plain http on the home network, so fall back to copying a selection there.
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  }
}

// The slip's id, for quoting a slip to an agent or looking it up in the database. Clicking copies it.
function CopyId({ id }: { id: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1500);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <button
      type="button"
      title="Copy the slip's id"
      onClick={async () => setState((await copyText(id)) ? "copied" : "failed")}
      className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left transition-colors hover:text-foreground"
    >
      <span className="min-w-0 truncate font-mono">{id}</span>
      {state === "idle" ? (
        <Copy aria-hidden className="size-3 shrink-0" />
      ) : (
        <span role="status" className={cn("shrink-0", state === "copied" ? "text-hit" : "text-destructive")}>
          {state === "copied" ? "Copied" : "Couldn't copy"}
        </span>
      )}
    </button>
  );
}

const LEG_FILL: Record<LegStatus, string> = {
  pending: "bg-muted-foreground",
  live: "bg-primary",
  hit: "bg-hit",
  lost: "bg-miss",
  push: "bg-muted-foreground",
  void: "bg-muted-foreground",
};

// A leg shows one of four marks: hit, missed, a slashed circle when voided, or an empty circle for
// anything not yet decided.
function LegMark({ status, className: size = "size-5" }: { status: LegStatus; className?: string }) {
  const className = cn("shrink-0", size);
  if (status === "hit") return <CircleCheck role="img" aria-label="Hit" className={cn(className, "text-hit")} />;
  if (status === "lost") return <CircleX role="img" aria-label="Missed" className={cn(className, "text-miss")} />;
  if (status === "void") return <CircleSlash role="img" aria-label="Voided" className={cn(className, "text-muted-foreground")} />;
  const label = status === "live" ? "In progress" : status === "push" ? "Push" : "Pending";
  return <Circle role="img" aria-label={label} className={cn(className, "text-muted-foreground/60")} />;
}

// A live leg's mark as a ring that fills on the way to the line: full at the line, the same scale
// as the bar's marker. An each-quarter leg fills a quarter at a time as each one hits. Past the
// line it turns the colour the bar does, green for an over and red for an under. Short of the line
// an under fills orange, since its ring filling up is a warning rather than good news. Inside it
// sits the quarter being played, 1 to 4, or OT.
function LegRing({ leg, className: size = "size-5" }: { leg: BoardLeg; className?: string }) {
  const hits = leg.quarters?.filter((q) => q.status === "hit").length;
  const fraction = hits !== undefined ? hits / 4 : Math.max(0, Math.min(1, leg.value / (leg.line || 1)));
  const past = !leg.quarters && leg.value > leg.line;
  const under = leg.direction === "under";
  const stroke = past ? (under ? "stroke-miss" : "stroke-hit") : under ? "stroke-under" : "stroke-primary";
  const period = leg.game.period;
  const overtime = period !== null && period > 4;
  const progress = leg.quarters
    ? `In progress, ${hits} of 4 quarters hit`
    : `In progress, ${leg.value} of ${leg.line} ${lowerFirst(leg.statLabel)}`;
  const label = period === null ? progress : `${progress}, ${overtime ? "overtime" : `quarter ${period}`}`;

  return (
    <svg role="img" aria-label={label} viewBox="0 0 24 24" className={cn("shrink-0", size)}>
      <circle cx="12" cy="12" r="9.5" fill="none" strokeWidth="3" className="stroke-track" />
      <circle
        cx="12"
        cy="12"
        r="9.5"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray="100"
        strokeDashoffset={100 - fraction * 100}
        // Start the arc at twelve o'clock.
        transform="rotate(-90 12 12)"
        // A round cap on an empty arc still draws a dot, so nothing is drawn until there's progress.
        className={cn("transition-[stroke-dashoffset] duration-700", stroke, fraction === 0 && "opacity-0")}
      />
      {period !== null && (
        <text
          x="12"
          y="12"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={overtime ? 9 : 13}
          fontWeight={700}
          className="fill-foreground tabular-nums"
        >
          {overtime ? "OT" : period}
        </text>
      )}
    </svg>
  );
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// "Rush + rec TDs" should keep its capitals mid-sentence, so only the first letter drops.
function lowerFirst(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

// The line sits three-quarters of the way along the bar, leaving room to show a leg running past it.
const MARKER_AT = 75;

// The bar for one number against the line. A leg has one; an each-quarter leg has one per quarter.
function LegBar({ leg, value, status, started }: { leg: BoardLeg; value: number; status: LegStatus; started: boolean }) {
  const statusFill = LEG_FILL[status];
  const fill = started ? Math.max(0, Math.min(100, (value / (leg.line || 1)) * MARKER_AT)) : 0;
  const past = value > leg.line;
  // An over that's past the line reads as good and an under past it reads as bad, even before the final whistle.
  const liveFill = past ? (leg.direction === "over" ? "bg-hit" : "bg-miss") : statusFill;

  return (
    <div className="relative">
      <Progress
        value={fill}
        aria-label={`${value} of ${leg.line} ${lowerFirst(leg.statLabel)}`}
        indicatorClassName={status === "live" ? liveFill : statusFill}
      />
      <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground" style={{ left: `${MARKER_AT}%` }} />
    </div>
  );
}

// A voided leg stays on the slip, dimmed, still showing how its player did, so it's easy to see
// what was dropped and to restore it if the void was a mistake.
function LegRow({ leg, onVoid }: { leg: BoardLeg; onVoid: (voided: boolean) => void }) {
  const started = leg.game.state !== "pre";
  // Four quarters each have their own number, so the headline is how many of them are in the bag.
  const headline = leg.quarters ? `${leg.quarters.filter((q) => q.status === "hit").length}/4` : leg.value;

  return (
    <li data-leg={leg.status} className={cn("py-4 first:pt-0 last:pb-0", leg.voided && "opacity-60")}>
      {/* One row for who and how many; the bet itself gets the full width underneath, since
          beside a photo on a narrow card it wrapped to three or four lines. */}
      <div className="flex items-center gap-2">
        <LegMark status={leg.status} className="size-4" />
        {/* The fallback covers players with no photo on file, and the simulated game's made-up ones. */}
        <Avatar size="sm" className="bg-muted">
          {leg.headshot && <AvatarImage src={leg.headshot} alt="" />}
          <AvatarFallback className="font-semibold">{initials(leg.playerName)}</AvatarFallback>
        </Avatar>
        <p className="min-w-0 flex-1 truncate type-caption font-semibold">
          <PlayerLink href={leg.espnUrl}>{leg.playerName}</PlayerLink>
        </p>
        <p className={cn("shrink-0 font-heading type-tagline font-semibold tabular-nums", started ? "text-foreground" : "text-muted-foreground/50")}>
          {started ? headline : "–"}
        </p>
      </div>
      <div className="mt-2 flex items-baseline gap-3 type-fine text-muted-foreground">
        <p className="min-w-0 flex-1">
          {leg.voided && <span className="font-semibold text-foreground">Voided · </span>}
          <span className={cn(leg.voided && "line-through")}>
            {leg.betLabel ?? (
              <>
                <span className="capitalize">{leg.direction}</span> {leg.line} {lowerFirst(leg.statLabel)}
              </>
            )}
            {leg.periodLabel && `, ${lowerFirst(leg.periodLabel)}`}
          </span>
          <span className="mx-1.5">·</span>
          {[leg.position, leg.team].filter(Boolean).join(", ")}
        </p>
        <button
          type="button"
          onClick={() => onVoid(!leg.voided)}
          aria-label={`${leg.voided ? "Restore" : "Void"} ${leg.playerName}'s leg`}
          title={leg.voided ? "Count this leg again" : "Leave this leg out of the slip's grading"}
          className="shrink-0 cursor-pointer underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          {leg.voided ? "Restore" : "Void"}
        </button>
      </div>

      {leg.quarters ? (
        <ol className="mt-3 grid grid-cols-4 gap-4">
          {leg.quarters.map((quarter, i) => {
            const quarterStarted = quarter.status !== "pending";
            return (
              <li key={i}>
                <LegBar leg={leg} value={quarter.value} status={quarter.status} started={quarterStarted} />
                <p className="mt-2 flex justify-between type-fine text-muted-foreground">
                  <span>Q{i + 1}</span>
                  <span className={cn("tabular-nums", quarterStarted && "text-foreground")}>{quarterStarted ? quarter.value : "–"}</span>
                </p>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="mt-3">
          <LegBar leg={leg} value={leg.value} status={leg.status} started={started} />
        </div>
      )}

      <p className="mt-2.5 flex flex-wrap justify-between gap-x-3 gap-y-1 type-fine text-muted-foreground">
        <span>{leg.game.score ?? leg.game.label}</span>
        <span>
          {leg.game.state === "pre"
            ? new Date(leg.game.date).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })
            : leg.game.detail}
        </span>
      </p>
    </li>
  );
}

const FILTERS = {
  All: () => true,
  Live: (p: BoardParlay) => p.status === "live",
  Pending: (p: BoardParlay) => p.status === "pending",
  Settled: (p: BoardParlay) => p.status === "won" || p.status === "lost" || p.status === "push",
};
type FilterKey = keyof typeof FILTERS;

function BoardTools({ slips, active, onFilter, sort, onSort }: {
  slips: BoardParlay[];
  active: FilterKey;
  onFilter: (key: FilterKey) => void;
  sort: SlipSort;
  onSort: (sort: SlipSort) => void;
}) {
  const [key, direction] = sort.split(":") as [SortKey, "asc" | "desc"];
  return (
    <div className="board-tools">
      <div role="group" aria-label="Filter slips" className="slip-filters">
        {(Object.keys(FILTERS) as FilterKey[]).map((name) => (
          <button key={name} aria-pressed={active === name} onClick={() => onFilter(name)} title={name === "All" ? "Show all slips" : `Show only ${name.toLowerCase()} slips`}>
            {name} <span>{slips.filter(FILTERS[name]).length}</span>
          </button>
        ))}
      </div>
      <div className="slip-sort">
        <label>
          <ListFilter size={16} />
          <span>{SORT_KEYS.find((s) => s.key === key)?.label}</span>
          <ChevronDown size={14} />
          <select aria-label="Sort slips by" value={key} onChange={(e) => {
            const next = e.target.value as SortKey;
            onSort(`${next}:${next === "kickoff" ? "asc" : "desc"}`);
          }} title="Choose how slips are sorted">
            {SORT_KEYS.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button aria-label={direction === "asc" ? "Sort descending" : "Sort ascending"}
          onClick={() => onSort(`${key}:${direction === "asc" ? "desc" : "asc"}`)}
          title={direction === "asc" ? "Sort descending" : "Sort ascending"}>
          {direction === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
        </button>
      </div>
    </div>
  );
}

function Ticket({ parlay, selected, onSelect }: { parlay: BoardParlay; selected: boolean; onSelect: () => void }) {
  const design = useDesign();
  const { legs, wager, payout, sports, name } = parlay;
  const hits = legs.filter((leg) => leg.status === "hit").length;
  const players = [...new Map(legs.map((leg) => [leg.playerName, leg])).values()];
  return (
    <button title={`Open ${name}`} className="ticket" aria-pressed={selected} onClick={onSelect}>
      <span className="ticket-meta">
        <LeagueLogos sports={sports} />
        {sports.join(" + ").toUpperCase()} · {legs.length} {legs.length === 1 ? "leg" : "legs"}
        {parlay.lockedIn && <LockedInMark />}
        <LabelMarks labels={parlay.labels} />
        <StatusBadge parlay={parlay} />
      </span>
      <strong className="ticket-name" title={name}>{name}</strong>
      <span className="roster">
        {design !== "press" && (
          <span className="faces">
            {players.slice(0, 4).map((player) => (
              <Avatar key={player.id} title={player.playerName}>
                {player.headshot && <AvatarImage src={player.headshot} alt="" />}
                <AvatarFallback>{initials(player.playerName)}</AvatarFallback>
              </Avatar>
            ))}
            {players.length > 4 && <span>+{players.length - 4}</span>}
          </span>
        )}
        <TeamLogos teams={slipTeams(parlay)} />
        {(wager !== null || payout !== null) && (
          <span className="stake-summary">
            {wager !== null && formatMoney(wager)}
            {wager !== null && payout !== null && " → "}
            {payout !== null && formatMoney(payout)}
          </span>
        )}
      </span>
      <span className="ticket-result">
        <span className="ticket-tally">
          {design === "orbit" && (
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="21" stroke="var(--track)" />
              <circle cx="24" cy="24" r="21" stroke="var(--hit)" pathLength="100"
                strokeDasharray={`${100 * hits / (legs.length || 1)} 100`} />
            </svg>
          )}
          <b>{hits}/{legs.length}</b> hit
        </span>
        <span className="ticket-track">
          {legs.map((leg) => leg.status === "live" ? <LegRing key={leg.id} leg={leg} className="size-4" /> :
            <span key={leg.id} data-leg={leg.status}><LegMark status={leg.status} className="size-4" /></span>
          )}
        </span>
      </span>
    </button>
  );
}
