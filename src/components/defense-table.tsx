"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFENSE_POSITIONS, RANKED_BY, type Allowed, type DefensePosition, type DefenseReport, type DefenseVsPosition } from "@/lib/defense-ranks";
import { cn } from "@/lib/utils";

// Finished games only arrive on Sundays and the odd weeknight, so a slow poll is plenty.
const POLL_MS = 5 * 60_000;

type Split = "season" | "last4";

// The columns for each position, all per game. The ranked column comes first after the team.
const COLUMNS: Record<DefensePosition, { label: string; value: (a: Allowed) => number }[]> = {
  QB: [
    { label: "Pass yds", value: (a) => a.passYds },
    { label: "Pass TD", value: (a) => a.passTd },
    { label: "INT", value: (a) => a.ints },
    { label: "Rush yds", value: (a) => a.rushYds },
    { label: "Rush TD", value: (a) => a.rushTd },
  ],
  RB: [
    { label: "Rush + rec yds", value: (a) => a.rushYds + a.recYds },
    { label: "Rush yds", value: (a) => a.rushYds },
    { label: "Rush TD", value: (a) => a.rushTd },
    { label: "Targets", value: (a) => a.targets },
    { label: "Rec", value: (a) => a.receptions },
    { label: "Rec yds", value: (a) => a.recYds },
    { label: "Rec TD", value: (a) => a.recTd },
  ],
  WR: [
    { label: "Rec yds", value: (a) => a.recYds },
    { label: "Targets", value: (a) => a.targets },
    { label: "Rec", value: (a) => a.receptions },
    { label: "Rec TD", value: (a) => a.recTd },
  ],
  TE: [
    { label: "Rec yds", value: (a) => a.recYds },
    { label: "Targets", value: (a) => a.targets },
    { label: "Rec", value: (a) => a.receptions },
    { label: "Rec TD", value: (a) => a.recTd },
  ],
};

const POSITION_NAMES: Record<DefensePosition, string> = { QB: "quarterbacks", RB: "running backs", WR: "wide receivers", TE: "tight ends" };
const POSITION_TITLES: Record<DefensePosition, string> = {
  QB: "What defenses allow to quarterbacks",
  RB: "What defenses allow to running backs",
  WR: "What defenses allow to wide receivers",
  TE: "What defenses allow to tight ends",
};

// The softest eight matchups read green (good for an over), the toughest eight red.
function rankTone(rank: number, of: number) {
  if (rank <= 8) return "text-hit";
  if (rank > of - 8) return "text-miss";
  return "text-muted-foreground";
}

function Pills<T extends string>({ label, options, value, onChange, names, titles }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void; names?: Record<T, string>; titles: Record<T, string> }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1 type-caption">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          title={titles[option]}
          className={cn(
            "cursor-pointer rounded-full px-3 py-1 transition-colors",
            option === value ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {names?.[option] ?? option}
        </button>
      ))}
    </div>
  );
}

/**
 * What every defense gives up to one position per game, softest matchup first. Loaded on its own
 * so the rest of the Stats page doesn't wait on it: the first load after games finish reads their
 * box scores.
 */
export function DefenseTable() {
  const [data, setData] = useState<DefenseReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [position, setPosition] = useState<DefensePosition>("WR");
  const [split, setSplit] = useState<Split>("season");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/defense", { cache: "no-store" });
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

  const columns = COLUMNS[position];
  const at = (d: DefenseVsPosition) => d.positions[position][split];
  const rows = data ? [...data.defenses].sort((a, b) => at(a).rank - at(b).rank) : [];
  const cell = "px-3 py-2";

  return (
    <section aria-labelledby="defense-heading" className="mt-12">
      <h2 id="defense-heading" className="font-heading type-tagline font-semibold">
        Defense vs position
      </h2>
      <p className="mt-1 max-w-2xl type-caption text-muted-foreground">
        What each defense gives up to opposing {POSITION_NAMES[position]}, per game. Ranked by {RANKED_BY[position].label.toLowerCase()}: 1 is the
        softest matchup.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Pills label="Position" options={DEFENSE_POSITIONS} value={position} onChange={setPosition} titles={POSITION_TITLES} />
        <Pills label="Games" options={["season", "last4"] as const} value={split} onChange={setSplit} names={{ season: "Season", last4: "Last 4" }} titles={{ season: "Average over the whole season", last4: "Average over the last four games" }} />
      </div>

      {error && <p className="mt-4 type-caption text-destructive">{data ? error : `Couldn't load defenses: ${error}`}</p>}
      {!data && !error && <p className="py-16 text-center type-caption text-muted-foreground">Loading defenses…</p>}

      {data && (
        <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full type-caption tabular-nums">
            <thead className="border-b bg-card text-muted-foreground">
              <tr>
                <th scope="col" className={cn(cell, "text-right font-normal")}>
                  Rank
                </th>
                <th scope="col" className={cn(cell, "text-left font-normal")}>
                  Defense
                </th>
                {columns.map((c, i) => (
                  <th key={c.label} scope="col" className={cn(cell, "text-right font-normal whitespace-nowrap", i === 0 && "text-foreground")}>
                    {c.label}
                  </th>
                ))}
                <th scope="col" className={cn(cell, "text-right font-normal")}>
                  GP
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const s = at(d);
                return (
                  <tr key={d.abbr} className="even:bg-card hover:bg-muted/40">
                    <td className={cn(cell, "text-right font-semibold", rankTone(s.rank, rows.length))}>{s.rank}</td>
                    <td className={cn(cell, "whitespace-nowrap")}>
                      {d.abbr} <span className="text-muted-foreground">{d.name}</span>
                    </td>
                    {columns.map((c, i) => (
                      <td key={c.label} className={cn(cell, "text-right", i === 0 && "font-semibold")}>
                        {c.value(s.perGame).toFixed(1)}
                      </td>
                    ))}
                    <td className={cn(cell, "text-right text-muted-foreground")}>{s.games}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && data.problems.length > 0 && <p className="mt-2 type-fine text-muted-foreground">{data.problems.join(" ")}</p>}
    </section>
  );
}
