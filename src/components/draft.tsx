"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { SportsBanner } from "@/components/board-banner";
import { useDesign } from "@/components/design";
import { PlayerLink } from "@/components/player-link";
import { PageHeader, PanelHeader, SectionNav } from "@/components/section-nav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Sidebar, SidebarContent, SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useStoredFlag } from "@/hooks/use-stored-flag";
import type { DraftVerdict } from "@/lib/db";
import type { DraftedPick, DraftedTeam, DraftPlayer, DraftPrep } from "@/lib/draft";
import { cn } from "@/lib/utils";

const POLL_MS = 60_000;

const GROUPS = [
  { position: "QB", label: "Quarterbacks" },
  { position: "RB", label: "Running backs" },
  { position: "WR", label: "Wide receivers" },
  { position: "TE", label: "Tight ends" },
  { position: "K", label: "Kickers" },
  { position: "DST", label: "Defenses" },
  { position: null, label: "Others" },
];

const groupOf = (player: DraftPlayer) => (GROUPS.some((g) => g.position === player.position) ? player.position : null);

export function Draft() {
  const classic = useDesign() === "classic";
  const [data, setData] = useState<DraftPrep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useStoredFlag("parlay-board:side-panel-open", true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/draft", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setData(body);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  // The season comes from the URL, so each one has its own address. Without ?season, the newest shows.
  const requested = Number(useSearchParams().get("season"));
  const seasons = data?.seasons ?? [];
  const shown = seasons.find((s) => s.season === requested) ?? seasons[0] ?? null;
  const redraft = shown?.redraft ?? [];
  const players = shown?.doNotDraft ?? [];
  const teams = shown?.draftedTeams ?? [];
  const maybes = players.filter((p) => p.maybe).length;
  const title = shown ? `${shown.season} draft` : "Draft";

  async function change(method: "POST" | "DELETE", body: Record<string, unknown>, name: string) {
    const res = await fetch("/api/draft", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (res?.ok) await refresh();
    else setError(`Couldn't update ${name}${res ? ` (${res.status})` : ""}.`);
  }

  const remove = (player: DraftPlayer) =>
    change("DELETE", { season: shown?.season, athleteId: player.athleteId }, player.name);

  /** Sets the next season's verdict on a drafted player, or clears it when it's already that. */
  const judge = (pick: DraftedPick, verdict: DraftVerdict) => {
    const season = (shown?.season ?? 0) + 1;
    return pick.nextVerdict === verdict
      ? change("DELETE", { season, athleteId: pick.athleteId }, pick.name)
      : change(
          "POST",
          { season, verdict, athleteId: pick.athleteId, playerName: pick.name, team: pick.team, position: pick.position },
          pick.name,
        );
  };

  return (
    <SidebarProvider open={panelOpen} onOpenChange={setPanelOpen}>
      <Sidebar>
        <PanelHeader live={false} fetchedAt={data?.fetchedAt ?? null} />
        <SidebarContent>
          <SectionNav />
        </SidebarContent>
      </Sidebar>
      <SidebarInset className={classic ? "md:h-svh md:overflow-hidden" : "arena"}>
        {!classic && (
          <SportsBanner label="Fantasy draft" title={title} football navigation={null}>
            {shown && (
              <dl className="day-totals">
                {redraft.length > 0 && <div><dt>Redraft</dt><dd>{redraft.length}</dd></div>}
                {players.length > 0 && <div><dt>Avoid</dt><dd>{players.length - maybes}</dd></div>}
                {maybes > 0 && <div><dt>Maybe</dt><dd>{maybes}</dd></div>}
                {teams.length > 0 && <div><dt>Teams</dt><dd>{teams.length}</dd></div>}
                {teams.length > 0 && <div><dt>Picks</dt><dd>{teams.reduce((sum, t) => sum + t.picks.length, 0)}</dd></div>}
              </dl>
            )}
          </SportsBanner>
        )}

        {/* From md up everything fits the window and each list scrolls by itself. On a phone, where the
            lists stack, the page scrolls. In a window too short for the lists it scrolls as well. */}
        <section className={classic ? "px-5 pt-16 pb-20 md:min-h-0 md:flex-1 md:overflow-y-auto md:pt-8 md:pb-6 xl:pt-2" : "min-h-0 flex-1 overflow-y-auto px-1 -mx-1"}>
          <div className={cn("mx-auto flex w-full flex-col md:h-full", classic ? "max-w-[1320px] gap-10" : "max-w-[1550px] gap-6 pt-1 pb-12 md:pb-1")}>
            {classic && (
              <PageHeader>
                <div className="flex items-center gap-3">
                  <SidebarTrigger className="size-11 shrink-0 rounded-full bg-secondary/80 text-muted-foreground" />
                  <h1 className="min-w-0 font-heading type-display sm:type-hero">{title}.</h1>
                </div>
              </PageHeader>
            )}

            {error && (
              <p className="max-w-xl rounded-xl border border-destructive/30 bg-card px-6 py-4 type-caption text-destructive">
                {data ? error : `Couldn't load draft prep: ${error}`}
              </p>
            )}
            {!data && !error && <p className="py-32 text-center type-caption text-muted-foreground">Loading draft prep…</p>}

            {seasons.length > 1 && (
              <nav aria-label="Draft season" className="flex shrink-0 flex-wrap items-center gap-1.5">
                {seasons.map((s) => (
                  <Link
                    key={s.season}
                    href={`/draft?season=${s.season}`}
                    aria-current={s === shown ? "page" : undefined}
                    title={`Show the ${s.season} draft`}
                    className={cn(
                      "rounded-full px-3 py-1.5 type-fine font-semibold tabular-nums transition-colors sm:px-4 sm:type-caption",
                      s === shown ? "bg-primary text-primary-foreground" : "border bg-card/80 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {s.season}
                  </Link>
                ))}
              </nav>
            )}

            {data && !shown && (
              <p className="rounded-xl border border-dashed bg-card/60 px-4 py-3 type-caption text-muted-foreground">
                Nothing here yet. Tell Claude Code who you&apos;re avoiding, or share a team you drafted.
              </p>
            )}

            {redraft.length + players.length > 0 && (
              <div className="grid gap-x-6 gap-y-10 md:min-h-96 md:flex-1 md:grid-cols-2 md:grid-rows-[minmax(0,1fr)]">
                <PlayerColumn id="redraft" title="Redraft" players={redraft} onRemove={remove} />
                <PlayerColumn id="dnd" title="Do not draft" players={players} onRemove={remove} />
              </div>
            )}

            {teams.length > 0 && (
              <section aria-labelledby="drafted-heading" className="flex flex-col md:min-h-96 md:flex-1">
                <h2 id="drafted-heading" className="font-heading type-tagline font-semibold">
                  Drafted teams
                </h2>
                <div className="mt-4 grid gap-4 md:min-h-0 md:flex-1 md:overflow-y-auto lg:auto-cols-[minmax(0,1fr)] lg:grid-flow-col lg:grid-rows-[minmax(0,1fr)] lg:overflow-visible">
                  {teams.map((team) => (
                    <DraftedTeamCard key={team.leagueId} team={team} nextSeason={shown!.season + 1} onJudge={judge} />
                  ))}
                </div>
              </section>
            )}
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}

/** One of the two lists, redraft or do not draft, grouped by position. */
function PlayerColumn({ id, title, players, onRemove }: { id: string; title: string; players: DraftPlayer[]; onRemove: (player: DraftPlayer) => void }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="flex min-w-0 flex-col md:min-h-0">
      <h2 id={`${id}-heading`} className="font-heading type-tagline font-semibold">
        {title} <span className="text-muted-foreground tabular-nums">({players.length})</span>
      </h2>
      {players.length === 0 && (
        <p className="mt-4 rounded-xl border border-dashed bg-card/60 px-4 py-3 type-caption text-muted-foreground">
          Nobody yet. Mark players on a team you drafted, or tell Claude Code.
        </p>
      )}
      <div className="mt-4 grid content-start gap-6 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain md:pr-2">
        {GROUPS.map(({ position, label }) => {
          const group = players.filter((p) => groupOf(p) === position);
          if (group.length === 0) return null;
          return (
            <div key={label}>
              <h3 className="mb-2 type-caption text-muted-foreground">
                {label} <span className="tabular-nums">({group.length})</span>
              </h3>
              <ul className="grid gap-2">
                {group.map((player) => (
                  <PlayerCard key={player.athleteId} player={player} onRemove={() => onRemove(player)} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The team drafted in one league, in pick order, with next season's verdict on each player. */
function DraftedTeamCard({
  team,
  nextSeason,
  onJudge,
}: {
  team: DraftedTeam;
  nextSeason: number;
  onJudge: (pick: DraftedPick, verdict: DraftVerdict) => Promise<void>;
}) {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border lg:max-h-full lg:self-start">
      <div className="border-b bg-card px-4 py-2.5">
        <h3 className="type-caption font-semibold">{team.league}</h3>
        <p className="type-fine text-muted-foreground">{team.teamName}</p>
      </div>
      <ul className="type-caption lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
        {team.picks.map((p) => (
          <li key={`${p.round}.${p.pick}`} className="flex items-center gap-3 px-3 py-2 even:bg-card hover:bg-muted/40">
            <span className="w-10 shrink-0 text-muted-foreground tabular-nums">
              {p.round}.{p.pick}
            </span>
            <Avatar size="sm" className="bg-muted">
              <AvatarImage src={p.headshot ?? p.teamLogo} alt="" />
              <AvatarFallback className="type-fine font-semibold">{p.team}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                <PlayerLink href={p.espnUrl}>{p.name}</PlayerLink>
              </p>
              <p className="type-fine text-muted-foreground">
                {p.position} · {p.team}
              </p>
            </div>
            <VerdictButtons pick={p} season={nextSeason} onJudge={(verdict) => onJudge(p, verdict)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const VERDICTS: { verdict: DraftVerdict; label: string; active: string }[] = [
  { verdict: "redraft", label: "Redraft", active: "border-hit bg-hit/15 text-hit" },
  { verdict: "avoid", label: "Do not draft", active: "border-miss bg-miss/15 text-miss" },
];

function VerdictButtons({ pick, season, onJudge }: { pick: DraftedPick; season: number; onJudge: (verdict: DraftVerdict) => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  return (
    <div role="group" aria-label={`${pick.name} in ${season}`} className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
      {VERDICTS.map(({ verdict, label, active }) => {
        const on = pick.nextVerdict === verdict;
        return (
          <button
            key={verdict}
            type="button"
            aria-pressed={on}
            disabled={saving}
            title={on ? `On your ${season} list. Click to take off.` : `Add to your ${season} list`}
            onClick={async () => {
              setSaving(true);
              await onJudge(verdict);
              setSaving(false);
            }}
            className={cn(
              "cursor-pointer rounded-full border px-2.5 py-1 type-fine whitespace-nowrap transition-colors disabled:opacity-50",
              on ? active : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function PlayerCard({ player, onRemove }: { player: DraftPlayer; onRemove: () => void }) {
  return (
    <li className="flex min-w-0 items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <Avatar className="size-9 bg-muted">
        <AvatarImage src={player.headshot ?? player.teamLogo} alt="" />
        <AvatarFallback className="type-fine font-semibold">
          {player.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 type-caption font-semibold">
          <span className="truncate">
            <PlayerLink href={player.espnUrl}>{player.name}</PlayerLink>
          </span>
          {player.maybe && (
            <Badge variant="outline" className="px-1.5 py-0 type-fine font-normal text-muted-foreground">
              Maybe
            </Badge>
          )}
        </p>
        <p className="flex min-w-0 items-center gap-1.5 type-fine text-muted-foreground">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={player.teamLogo} alt="" className="size-4 shrink-0 object-contain" />
          <span className="truncate">{[player.team, player.notes].filter(Boolean).join(" · ")}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        title="Remove"
        aria-label={`Remove ${player.name}`}
        className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}
