"use client";

import { Ban, Check, Eye, Pin } from "lucide-react";
import { useState } from "react";
import type { Direction } from "@/lib/grade";
import type { TargetKind, TargetRow } from "@/lib/db";
import type { Sport } from "@/lib/stats";
import { cn } from "@/lib/utils";

export type TargetPayload = {
  sport: Sport;
  kind: TargetKind;
  strategy?: string;
  athleteId?: string;
  playerName?: string;
  team?: string;
  opponent?: string;
  eventId?: string;
  gameLabel?: string;
  market?: string;
  direction?: Direction;
  note?: string;
};

export type PlayerListPayload = {
  sport: Sport;
  athleteId: string;
  playerName: string;
  team: string;
  position?: string | null;
  notes?: string;
};

export const STRATEGY_LABELS: Record<string, string> = {
  same_team_3_td: "3-TD Team",
  same_game_2x2_td: "2+2 Shootout",
  obvious_td: "Obvious TD",
  te_td: "TE TD",
  multi_td: "2+ TD",
  first_td: "First TD",
  dd_td: "DD / TD",
  prop: "Prop",
};

export function strategyLabel(strategy: string | null | undefined): string | null {
  if (!strategy) return null;
  return STRATEGY_LABELS[strategy] ?? strategy.replaceAll("_", " ");
}

/** One-click toggle button to pin or unpin a player, team stack, or shootout game in the game-day Targets list. */
export function PinTargetButton({
  payload,
  pinned: initialPinned = false,
  targetId: initialTargetId = null,
  label,
  compact = false,
  onPinned,
  onUnpinned,
}: {
  payload: TargetPayload;
  pinned?: boolean;
  targetId?: string | null;
  label?: string;
  compact?: boolean;
  onPinned?: (target: TargetRow) => void;
  onUnpinned?: (targetId: string | null) => void;
}) {
  const [prevProps, setPrevProps] = useState({ pinned: initialPinned, targetId: initialTargetId });
  const [pinned, setPinned] = useState(initialPinned || Boolean(initialTargetId));
  const [targetId, setTargetId] = useState<string | null>(initialTargetId);
  const [busy, setBusy] = useState(false);

  if (initialPinned !== prevProps.pinned || initialTargetId !== prevProps.targetId) {
    setPrevProps({ pinned: initialPinned, targetId: initialTargetId });
    setPinned(initialPinned || Boolean(initialTargetId));
    setTargetId(initialTargetId);
  }

  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      if (pinned) {
        const res = await fetch("/api/targets", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(targetId ? { id: targetId } : payload),
        });
        if (res.ok) {
          const removedId = targetId;
          setPinned(false);
          setTargetId(null);
          onUnpinned?.(removedId);
        }
      } else {
        const res = await fetch("/api/targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const body = (await res.json().catch(() => null)) as { target?: TargetRow } | null;
          const saved = body?.target;
          setPinned(true);
          setTargetId(saved?.id ?? null);
          if (saved) onPinned?.(saved);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={pinned}
      title={pinned ? "Pinned to game-day targets (click to unpin)" : (label ?? "Pin to game-day targets")}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border transition-colors disabled:opacity-50",
        compact ? "px-2 py-0.5 type-fine" : "px-2.5 py-1 type-fine",
        pinned
          ? "border-primary/50 bg-primary/15 text-primary hover:border-miss/50 hover:bg-miss/10 hover:text-miss"
          : "border-border bg-background/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {pinned ? <Check className="size-3" /> : <Pin className="size-3" />}
      {label && <span>{pinned ? "Pinned" : label}</span>}
    </button>
  );
}

/** One-click Watchlist / Blacklist toggle buttons for player rows. */
export function PlayerListButtons({
  player,
  onWatchlist: initialWatch = false,
  onBlacklist: initialBlock = false,
  onChange,
}: {
  player: PlayerListPayload;
  onWatchlist?: boolean;
  onBlacklist?: boolean;
  onChange?: (list: "watchlist" | "blacklist", active: boolean) => void;
}) {
  const [prevProps, setPrevProps] = useState({ watch: initialWatch, block: initialBlock });
  const [watch, setWatch] = useState(initialWatch);
  const [block, setBlock] = useState(initialBlock);
  const [busy, setBusy] = useState<"watchlist" | "blacklist" | null>(null);

  if (initialWatch !== prevProps.watch || initialBlock !== prevProps.block) {
    setPrevProps({ watch: initialWatch, block: initialBlock });
    setWatch(initialWatch);
    setBlock(initialBlock);
  }

  async function toggle(list: "watchlist" | "blacklist") {
    if (busy) return;
    const isCurrentlyOn = list === "watchlist" ? watch : block;
    setBusy(list);
    try {
      const res = await fetch("/api/watchlist", {
        method: isCurrentlyOn ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isCurrentlyOn
            ? { list, sport: player.sport, athleteId: player.athleteId }
            : { list, ...player },
        ),
      });
      if (res.ok) {
        if (list === "watchlist") {
          setWatch(!isCurrentlyOn);
          if (!isCurrentlyOn) setBlock(false);
        } else {
          setBlock(!isCurrentlyOn);
          if (!isCurrentlyOn) setWatch(false);
        }
        onChange?.(list, !isCurrentlyOn);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={() => toggle("watchlist")}
        disabled={busy !== null}
        title={watch ? "On watchlist (click to remove)" : "Add to watchlist"}
        aria-pressed={watch}
        className={cn(
          "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border transition-colors disabled:opacity-50",
          watch
            ? "border-hit/50 bg-hit/15 text-hit"
            : "border-border text-muted-foreground hover:border-hit/40 hover:text-foreground",
        )}
      >
        <Eye className="size-3" />
      </button>
      <button
        type="button"
        onClick={() => toggle("blacklist")}
        disabled={busy !== null}
        title={block ? "On blacklist (click to remove)" : "Add to blacklist"}
        aria-pressed={block}
        className={cn(
          "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border transition-colors disabled:opacity-50",
          block
            ? "border-miss/50 bg-miss/15 text-miss"
            : "border-border text-muted-foreground hover:border-miss/40 hover:text-foreground",
        )}
      >
        <Ban className="size-3" />
      </button>
    </span>
  );
}

/** Inline badge showing the user's personal historical record on a player (e.g. "3-1"). */
export function PersonalRecordBadge({
  record,
}: {
  record?: { hits: number; losses: number; legs: number; hitRate: number };
}) {
  if (!record || record.legs === 0) return null;
  const good = record.hitRate >= 0.6;
  const bad = record.hitRate < 0.45 && record.losses >= 2;
  return (
    <span
      title={`Your settled record on this player: ${record.hits}-${record.losses} (${Math.round(record.hitRate * 100)}%)`}
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0 type-fine font-medium tabular-nums",
        good
          ? "border-hit/40 bg-hit/10 text-hit"
          : bad
            ? "border-miss/40 bg-miss/10 text-miss"
            : "border-border bg-secondary/60 text-muted-foreground",
      )}
    >
      You {record.hits}-{record.losses}
    </span>
  );
}
