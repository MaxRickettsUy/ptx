"use client";

import { Archive, ExternalLink, Pin, Sparkles } from "lucide-react";
import { SiClaude, SiGooglegemini } from "react-icons/si";
import { BsOpenai } from "react-icons/bs";
import { PinTargetButton, strategyLabel } from "@/components/quick-actions";
import { Badge } from "@/components/ui/badge";
import type { ResearchCardRow } from "@/lib/db";
import { cn } from "@/lib/utils";

export function StatsLabView({
  cards,
  onTogglePin,
  onArchive,
}: {
  cards: ResearchCardRow[];
  onTogglePin: (id: string, pinned: boolean) => void;
  onArchive: (id: string) => void;
}) {
  if (cards.length === 0) {
    return (
      <div className="rounded-xl border bg-card px-6 py-14 text-center">
        <Sparkles className="mx-auto size-7 text-primary" />
        <h2 className="mt-3 font-heading type-tagline font-semibold">Agent Research Lab</h2>
        <p className="mx-auto mt-2 max-w-lg type-caption text-muted-foreground">
          Ask Claude Code to investigate any mid-week angle—like{" "}
          <span className="text-foreground">&ldquo;compare my 3-TD same-team misses against Week 16 defenses&rdquo;</span> or{" "}
          <span className="text-foreground">&ldquo;find NBA guards on back-to-backs for tonight&rdquo;</span>—and save it here with{" "}
          <code className="font-mono text-foreground">save_research_card</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="type-caption text-muted-foreground">
        Custom mid-week investigations published by your agent. Pin any candidate below straight into your game-day targets.
      </p>

      <div className="grid gap-6">
        {cards.map((card) => {
          const tag = strategyLabel(card.strategy);
          return (
            <article key={card.id} className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="uppercase type-fine">
                      {card.sport}
                    </Badge>
                    {tag && (
                      <Badge variant="outline" className="type-fine text-primary border-primary/40">
                        {tag}
                      </Badge>
                    )}
                    {card.model === "claude" && <SiClaude aria-label="Claude" className="size-3.5 text-[#D97757]" />}
                    {card.model === "chatgpt" && <BsOpenai aria-label="ChatGPT" className="size-3.5 text-foreground" />}
                    {card.model === "gemini" && <SiGooglegemini aria-label="Gemini" className="size-3.5 text-[#4285F4]" />}
                    <span className="type-fine text-muted-foreground">
                      {new Date(card.created_at).toLocaleDateString([], { month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <h2 className="mt-2 font-heading type-tagline font-semibold">{card.title}</h2>
                  <p className="mt-1.5 max-w-3xl type-caption text-muted-foreground">{card.thesis}</p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onTogglePin(card.id, !card.pinned)}
                    title={card.pinned ? "Unpin card" : "Pin card to top"}
                    className={cn(
                      "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border transition-colors",
                      card.pinned
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Pin className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onArchive(card.id)}
                    title="Archive research card"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-miss/40 hover:text-miss"
                  >
                    <Archive className="size-3.5" />
                  </button>
                </div>
              </div>

              {card.metrics.length > 0 && (
                <dl className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {card.metrics.map((m) => (
                    <div key={m.label} className="rounded-lg border bg-background/50 px-3.5 py-2.5">
                      <dt className="type-fine text-muted-foreground">{m.label}</dt>
                      <dd
                        className={cn(
                          "mt-0.5 font-heading type-tagline font-semibold tabular-nums",
                          m.tone === "hit" && "text-hit",
                          m.tone === "miss" && "text-miss",
                        )}
                      >
                        {m.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {card.columns.length > 0 && card.rows.length > 0 && (
                <div className="mt-4 overflow-x-auto rounded-lg border">
                  <table className="w-full type-caption tabular-nums">
                    <thead className="border-b bg-background/60 text-muted-foreground">
                      <tr>
                        {card.columns.map((col) => (
                          <th
                            key={col.key}
                            className={cn("px-3 py-2 font-normal", col.align === "right" ? "text-right" : "text-left")}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {card.rows.map((row, idx) => (
                        <tr key={idx} className="even:bg-background/40 hover:bg-muted/40">
                          {card.columns.map((col) => (
                            <td
                              key={col.key}
                              className={cn("px-3 py-2", col.align === "right" ? "text-right" : "text-left")}
                            >
                              {row[col.key] ?? "–"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {card.candidates.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 type-fine font-semibold text-muted-foreground">Candidates — click to pin to game-day targets</p>
                  <div className="flex flex-wrap gap-2">
                    {card.candidates.map((c, idx) => (
                      <div
                        key={`${c.label}-${idx}`}
                        className="flex items-center gap-2 rounded-lg border bg-background/60 px-3 py-1.5 type-fine"
                      >
                        <span className="font-semibold text-foreground">{c.label}</span>
                        {c.sub && <span className="text-muted-foreground">{c.sub}</span>}
                        <PinTargetButton
                          compact
                          label="Pin"
                          payload={{
                            sport: c.sport,
                            kind: c.kind,
                            strategy: c.strategy ?? card.strategy ?? undefined,
                            athleteId: c.athleteId,
                            playerName: c.playerName ?? (c.kind === "player" ? c.label : undefined),
                            team: c.team,
                            opponent: c.opponent,
                            eventId: c.eventId,
                            gameLabel: c.gameLabel,
                            market: c.market,
                            direction: c.direction,
                            note: c.note ?? card.title,
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {card.sources.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 type-fine text-muted-foreground">
                  <span>Sources:</span>
                  {card.sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Open ${s.title}`}
                      className="inline-flex items-center gap-1 text-foreground underline-offset-2 hover:underline"
                    >
                      <ExternalLink className="size-3 text-muted-foreground" />
                      {s.title}
                    </a>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
