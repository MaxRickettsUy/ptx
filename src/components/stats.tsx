"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageHeader, PanelHeader, SectionNav } from "@/components/section-nav";
import { NbaStatsView } from "@/components/stats-nba";
import { NflStatsView } from "@/components/stats-nfl";
import { MyParlaysView } from "@/components/stats-parlays";
import { Sidebar, SidebarContent, SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useStoredFlag } from "@/hooks/use-stored-flag";
import type { NbaAnglesReport } from "@/lib/nba-angles";
import type { NflAnglesReport } from "@/lib/nfl-angles";
import type { MyParlaysReport, SportFilter } from "@/lib/parlay-stats";
import { cn } from "@/lib/utils";

type StatsTab = "nba" | "nfl" | "parlays";

const TABS: { key: StatsTab; label: string }[] = [
  { key: "nba", label: "NBA angles" },
  { key: "nfl", label: "NFL angles" },
  { key: "parlays", label: "My parlays" },
];

export function Stats() {
  const [tab, setTab] = useState<StatsTab>("nba");
  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);

  const [nba, setNba] = useState<NbaAnglesReport | null>(null);
  const [nfl, setNfl] = useState<NflAnglesReport | null>(null);
  const [parlays, setParlays] = useState<MyParlaysReport | null>(null);
  const [parlaySport, setParlaySport] = useState<SportFilter>("all");
  const [includeMocks, setIncludeMocks] = useState(false);

  const [loading, setLoading] = useState<Record<StatsTab, boolean>>({ nba: false, nfl: false, parlays: false });
  const [errors, setErrors] = useState<Record<StatsTab, string | null>>({ nba: null, nfl: null, parlays: null });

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

  // Load each tab lazily when first visited (no real-time polling: finished-game stats only change after games end).
  useEffect(() => {
    if (tab === "nba" && !nba && !loading.nba && !errors.nba) void loadNba(false);
    if (tab === "nfl" && !nfl && !loading.nfl && !errors.nfl) void loadNfl(false);
  }, [tab, nba, nfl, loading.nba, loading.nfl, errors.nba, errors.nfl, loadNba, loadNfl]);

  useEffect(() => {
    if (tab === "parlays") void loadParlays(parlaySport, includeMocks);
  }, [tab, parlaySport, includeMocks, loadParlays]);

  const activeFetchedAt = tab === "nba" ? nba?.fetchedAt ?? null : tab === "nfl" ? nfl?.fetchedAt ?? null : parlays?.fetchedAt ?? null;
  const activeError = errors[tab];
  const activeLoading = loading[tab];
  const activeProblems = tab === "nba" ? nba?.problems ?? [] : tab === "nfl" ? nfl?.problems ?? [] : [];

  function handleRefresh() {
    if (tab === "nba") void loadNba(true);
    else if (tab === "nfl") void loadNfl(true);
    else void loadParlays(parlaySport, includeMocks);
  }

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <Sidebar>
        <PanelHeader live={false} fetchedAt={activeFetchedAt} />
        <SidebarContent>
          <SectionNav />
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <section className="flex-1 px-5 pt-16 pb-20 md:pt-8 xl:pt-2">
          <div className="mx-auto w-full max-w-[1320px]">
            <PageHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
                  <h1 className="min-w-0 font-heading type-display sm:type-hero">Stats.</h1>
                </div>
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={activeLoading}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border bg-card px-3.5 py-2 type-caption text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <RefreshCw className={cn("size-3.5", activeLoading && "animate-spin")} />
                  <span>{activeLoading ? "Refreshing…" : "Refresh"}</span>
                </button>
              </div>

              <div role="tablist" aria-label="Stats sections" className="mt-4 flex flex-wrap items-center gap-1.5">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.key}
                    onClick={() => setTab(t.key)}
                    className={cn(
                      "cursor-pointer rounded-full px-4 py-1.5 type-caption transition-colors",
                      tab === t.key ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </PageHeader>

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

            {tab === "nba" &&
              (nba ? (
                <NbaStatsView data={nba} />
              ) : (
                !activeError && <p className="py-28 text-center type-caption text-muted-foreground">Loading NBA angles…</p>
              ))}

            {tab === "nfl" &&
              (nfl ? (
                <NflStatsView data={nfl} />
              ) : (
                !activeError && <p className="py-28 text-center type-caption text-muted-foreground">Loading NFL angles…</p>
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
                !activeError && <p className="py-28 text-center type-caption text-muted-foreground">Loading your parlay stats…</p>
              ))}
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}
