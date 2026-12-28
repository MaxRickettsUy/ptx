"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SportsBanner } from "@/components/board-banner";
import { useDesign } from "@/components/design";
import { PageHeader, PanelHeader, SectionNav } from "@/components/section-nav";
import { StatsLabView } from "@/components/stats-lab";
import { NbaStatsView, type NbaAnglesViewData } from "@/components/stats-nba";
import { NflStatsView, type NflAnglesViewData } from "@/components/stats-nfl";
import { MyParlaysView, type MyParlaysViewData } from "@/components/stats-parlays";
import { Sidebar, SidebarContent, SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useStoredFlag } from "@/hooks/use-stored-flag";
import type { ResearchCardRow, TargetRow } from "@/lib/db";
import type { SportFilter } from "@/lib/parlay-stats";
import { cn } from "@/lib/utils";

type StatsTab = "nfl" | "nba" | "parlays" | "lab";

const TABS: { key: StatsTab; label: string; hint: string }[] = [
  { key: "nfl", label: "NFL angles", hint: "NFL touchdowns, hot players and matchups" },
  { key: "nba", label: "NBA angles", hint: "NBA double-doubles, hot players and matchups" },
  { key: "parlays", label: "My parlays", hint: "Your parlay history and results" },
  { key: "lab", label: "Lab", hint: "Saved research and strategies" },
];

export function Stats() {
  const classic = useDesign() === "classic";
  const [tab, setTab] = useState<StatsTab>("nfl");
  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);

  const [nba, setNba] = useState<NbaAnglesViewData | null>(null);
  const [nfl, setNfl] = useState<NflAnglesViewData | null>(null);
  const [parlays, setParlays] = useState<MyParlaysViewData | null>(null);
  const [lab, setLab] = useState<{ cards: ResearchCardRow[]; fetchedAt: string } | null>(null);
  const [parlaySport, setParlaySport] = useState<SportFilter>("all");
  const [includeMocks, setIncludeMocks] = useState(false);

  const [loading, setLoading] = useState<Record<StatsTab, boolean>>({ nfl: false, nba: false, parlays: false, lab: false });
  const [errors, setErrors] = useState<Record<StatsTab, string | null>>({ nfl: null, nba: null, parlays: null, lab: null });

  const loadNba = useCallback(async (force = false) => {
    setLoading((s) => ({ ...s, nba: true }));
    try {
      const res = await fetch("/api/stats/nba", { method: force ? "POST" : "GET", cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setNba(body);
      setErrors((e) => ({ ...e, nba: null }));
    } catch (err) {
      setErrors((e) => ({ ...e, nba: (err as Error).message }));
    } finally {
      setLoading((s) => ({ ...s, nba: false }));
    }
  }, []);

  const loadNfl = useCallback(async (force = false) => {
    setLoading((s) => ({ ...s, nfl: true }));
    try {
      const res = await fetch("/api/stats/nfl", { method: force ? "POST" : "GET", cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setNfl(body);
      setErrors((e) => ({ ...e, nfl: null }));
    } catch (err) {
      setErrors((e) => ({ ...e, nfl: (err as Error).message }));
    } finally {
      setLoading((s) => ({ ...s, nfl: false }));
    }
  }, []);

  const loadParlays = useCallback(async (sport: SportFilter, mocks: boolean) => {
    setLoading((s) => ({ ...s, parlays: true }));
    try {
      const params = new URLSearchParams({ sport, mocks: mocks ? "1" : "0" });
      const res = await fetch(`/api/stats/parlays?${params.toString()}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setParlays(body);
      setErrors((e) => ({ ...e, parlays: null }));
    } catch (err) {
      setErrors((e) => ({ ...e, parlays: (err as Error).message }));
    } finally {
      setLoading((s) => ({ ...s, parlays: false }));
    }
  }, []);

  const loadLab = useCallback(async () => {
    setLoading((s) => ({ ...s, lab: true }));
    try {
      const res = await fetch("/api/research", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setLab(body);
      setErrors((e) => ({ ...e, lab: null }));
    } catch (err) {
      setErrors((e) => ({ ...e, lab: (err as Error).message }));
    } finally {
      setLoading((s) => ({ ...s, lab: false }));
    }
  }, []);

  useEffect(() => {
    if (tab === "nba" && !nba && !loading.nba && !errors.nba) void loadNba(false);
    if (tab === "nfl" && !nfl && !loading.nfl && !errors.nfl) void loadNfl(false);
    if (tab === "lab" && !lab && !loading.lab && !errors.lab) void loadLab();
  }, [tab, nba, nfl, lab, loading.nba, loading.nfl, loading.lab, errors.nba, errors.nfl, errors.lab, loadNba, loadNfl, loadLab]);

  useEffect(() => {
    if (tab === "parlays") void loadParlays(parlaySport, includeMocks);
  }, [tab, parlaySport, includeMocks, loadParlays]);

  async function toggleLabPin(id: string, pinned: boolean) {
    const res = await fetch("/api/research", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, pinned }),
    });
    if (res.ok) void loadLab();
  }

  async function archiveLabCard(id: string) {
    const res = await fetch(`/api/research?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) void loadLab();
  }

  function handleNflTargetAdded(target: TargetRow) {
    setNfl((cur) => {
      if (!cur) return cur;
      const existing = cur.targets ?? [];
      return { ...cur, targets: [target, ...existing.filter((t) => t.id !== target.id)] };
    });
  }

  function handleNflTargetRemoved(id: string | null) {
    if (!id) return;
    setNfl((cur) => (cur ? { ...cur, targets: (cur.targets ?? []).filter((t) => t.id !== id) } : cur));
  }

  function handleNbaTargetAdded(target: TargetRow) {
    setNba((cur) => {
      if (!cur) return cur;
      const existing = cur.targets ?? [];
      return { ...cur, targets: [target, ...existing.filter((t) => t.id !== target.id)] };
    });
  }

  function handleNbaTargetRemoved(id: string | null) {
    if (!id) return;
    setNba((cur) => (cur ? { ...cur, targets: (cur.targets ?? []).filter((t) => t.id !== id) } : cur));
  }

  const activeFetchedAt =
    tab === "nba"
      ? nba?.fetchedAt ?? null
      : tab === "nfl"
        ? nfl?.fetchedAt ?? null
        : tab === "parlays"
          ? parlays?.fetchedAt ?? null
          : lab?.fetchedAt ?? null;
  const activeError = errors[tab];
  const activeLoading = loading[tab];
  const activeProblems = tab === "nba" ? nba?.problems ?? [] : tab === "nfl" ? nfl?.problems ?? [] : [];

  function handleRefresh() {
    if (tab === "nba") void loadNba(true);
    else if (tab === "nfl") void loadNfl(true);
    else if (tab === "parlays") void loadParlays(parlaySport, includeMocks);
    else void loadLab();
  }

  const tabBar = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="tablist" aria-label="Stats sections" className="flex flex-wrap items-center gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            title={t.hint}
            className={cn(
              "cursor-pointer rounded-full px-3 py-1.5 type-fine font-semibold transition-colors sm:px-4 sm:type-caption",
              tab === t.key
                ? "bg-primary text-primary-foreground"
                : "border bg-card/80 text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.key === "lab" && lab && lab.cards.length > 0 && (
              <span className="ml-1.5 tabular-nums opacity-80">{lab.cards.length}</span>
            )}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={handleRefresh}
        disabled={activeLoading}
        aria-label="Refresh stats"
        title="Refresh stats"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 type-fine text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
      >
        <RefreshCw className={cn("size-3.5", activeLoading && "animate-spin")} />
        <span className="hidden sm:inline">{activeLoading ? "Refreshing…" : "Refresh"}</span>
      </button>
    </div>
  );

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <Sidebar>
        <PanelHeader live={false} fetchedAt={activeFetchedAt} />
        <SidebarContent>
          <SectionNav />
        </SidebarContent>
      </Sidebar>
      <SidebarInset className={classic ? undefined : "arena"}>
        {!classic && (
          <SportsBanner
            label="Research & angles"
            title={
              tab === "nfl"
                ? "NFL angles"
                : tab === "nba"
                  ? "NBA angles"
                  : tab === "parlays"
                    ? "My parlays"
                    : "Agent lab"
            }
            football={tab !== "nba"}
            navigation={null}
          >
            <dl className="day-totals">
              {tab === "nfl" && nfl && (
                <>
                  <div><dt>Week</dt><dd>{nfl.week}</dd></div>
                  <div><dt>3-TD teams</dt><dd>{nfl.threeScorerTeams?.length ?? 0}</dd></div>
                  <div><dt>Cached</dt><dd>{nfl.gamesCached}</dd></div>
                </>
              )}
              {tab === "nba" && nba && (
                <>
                  <div><dt>Tonight</dt><dd>{nba.tonightGamesCount}</dd></div>
                  <div><dt>Hot</dt><dd>{nba.hotPlayers.length}</dd></div>
                  <div><dt>Cached</dt><dd>{nba.gamesCached}</dd></div>
                </>
              )}
              {tab === "parlays" && parlays && (
                <>
                  <div><dt>Record</dt><dd>{parlays.overview.wonSlips}-{parlays.overview.lostSlips}</dd></div>
                  <div><dt>Leg %</dt><dd>{parlays.overview.legHitRate !== null ? `${Math.round(parlays.overview.legHitRate * 100)}%` : "–"}</dd></div>
                </>
              )}
              {tab === "lab" && lab && (
                <div><dt>Cards</dt><dd>{lab.cards.length}</dd></div>
              )}
            </dl>
          </SportsBanner>
        )}

        {!classic && (
          <div className="mx-auto w-full max-w-[1550px] shrink-0">
            {tabBar}
          </div>
        )}

        <section className={classic ? "flex-1 px-5 pt-16 pb-20 md:pt-8 xl:pt-2" : "min-h-0 flex-1 overflow-y-auto px-1 -mx-1"}>
          <div className={classic ? "mx-auto w-full max-w-[1320px] space-y-6" : "mx-auto w-full max-w-[1550px] space-y-6 pt-1 pb-12"}>
            {classic && (
              <PageHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
                    <h1 className="min-w-0 font-heading type-display sm:type-hero">Stats.</h1>
                  </div>
                </div>
                <div className="mt-4">{tabBar}</div>
              </PageHeader>
            )}

            {activeError && (
              <p className="mb-4 max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                Couldn&apos;t load {tab} stats: {activeError}
              </p>
            )}

            {activeProblems.length > 0 && (
              <ul className="mb-4 grid max-w-2xl gap-1 rounded-xl border border-destructive/30 bg-card px-5 py-3 type-fine text-destructive">
                {activeProblems.slice(0, 5).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}

            {tab === "nfl" &&
              (nfl ? (
                <NflStatsView
                  data={nfl}
                  onTargetAdded={handleNflTargetAdded}
                  onTargetRemoved={handleNflTargetRemoved}
                />
              ) : (
                !activeError && (
                  <p className="py-32 text-center type-caption text-muted-foreground">
                    Loading NFL angles &amp; syncing finished box scores…
                  </p>
                )
              ))}

            {tab === "nba" &&
              (nba ? (
                <NbaStatsView
                  data={nba}
                  onTargetAdded={handleNbaTargetAdded}
                  onTargetRemoved={handleNbaTargetRemoved}
                />
              ) : (
                !activeError && (
                  <p className="py-32 text-center type-caption text-muted-foreground">
                    Loading NBA angles &amp; syncing finished box scores…
                  </p>
                )
              ))}

            {tab === "parlays" &&
              (parlays ? (
                <MyParlaysView
                  data={parlays}
                  sport={parlaySport}
                  includeMocks={includeMocks}
                  onSportChange={setParlaySport}
                  onMocksChange={setIncludeMocks}
                />
              ) : (
                !activeError && (
                  <p className="py-32 text-center type-caption text-muted-foreground">Loading your parlay history…</p>
                )
              ))}

            {tab === "lab" &&
              (lab ? (
                <StatsLabView cards={lab.cards} onTogglePin={toggleLabPin} onArchive={archiveLabCard} />
              ) : (
                !activeError && (
                  <p className="py-32 text-center type-caption text-muted-foreground">Loading research lab…</p>
                )
              ))}
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}
