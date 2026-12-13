import type { BoardParlay } from "./board";

export type DayGroup = { key: string; label: string; past: boolean; parlays: BoardParlay[] };

const DAY_MS = 24 * 60 * 60 * 1000;

// Days are the viewer's local calendar days, so a Sunday-night game that kicks off
// after midnight UTC still files under Sunday.
function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localMidnight(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// A slip belongs to the day its first game kicks off, which is when it starts to matter.
function firstGame(parlay: BoardParlay): Date {
  const kickoffs = parlay.legs.map((leg) => Date.parse(leg.game.date)).filter(Number.isFinite);
  return new Date(kickoffs.length > 0 ? Math.min(...kickoffs) : parlay.createdAt);
}

function label(key: string, todayKey: string): string {
  const offset = Math.round((localMidnight(key).getTime() - localMidnight(todayKey).getTime()) / DAY_MS);
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  if (offset === -1) return "Yesterday";
  return localMidnight(key).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
}

/** Older past days rolled up into one sidebar entry: a month of this year, or a whole earlier year. */
export type DayRollup = { key: string; label: string; days: DayGroup[] };

/**
 * Splits the days for the board's side panel: today and upcoming days, then yesterday on its own,
 * then every older day rolled up by month ("November") while it's this year and by year ("2025")
 * before that, latest first. `days` comes from groupByDay, so past days are already latest first.
 */
export function panelDays(days: DayGroup[], now: Date): { upcoming: DayGroup[]; yesterday: DayGroup | null; rollups: DayRollup[] } {
  const todayKey = dayKey(now);
  const yesterdayKey = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const rollups: DayRollup[] = [];
  for (const day of days) {
    if (!day.past || day.key === yesterdayKey) continue;
    const date = localMidnight(day.key);
    const thisYear = date.getFullYear() === now.getFullYear();
    const key = thisYear ? day.key.slice(0, 7) : day.key.slice(0, 4);
    const last = rollups.at(-1);
    if (last?.key === key) last.days.push(day);
    else rollups.push({ key, label: thisYear ? date.toLocaleDateString([], { month: "long" }) : key, days: [day] });
  }
  return {
    upcoming: days.filter((d) => d.key >= todayKey),
    yesterday: days.find((d) => d.key === yesterdayKey) ?? null,
    rollups,
  };
}

/** Groups slips by game day: today first, then upcoming days soonest first, then past days latest first. */
export function groupByDay(parlays: BoardParlay[], now: Date): DayGroup[] {
  const todayKey = dayKey(now);
  const byDay = new Map<string, { first: number; parlay: BoardParlay }[]>();
  for (const parlay of parlays) {
    const first = firstGame(parlay);
    const key = dayKey(first);
    byDay.set(key, [...(byDay.get(key) ?? []), { first: first.getTime(), parlay }]);
  }

  const keys = [...byDay.keys()];
  const upcoming = keys.filter((k) => k >= todayKey).sort();
  const past = keys.filter((k) => k < todayKey).sort().reverse();

  return [...upcoming, ...past].map((key) => ({
    key,
    label: label(key, todayKey),
    past: key < todayKey,
    parlays: byDay
      .get(key)!
      .sort((a, b) => a.first - b.first)
      .map((entry) => entry.parlay),
  }));
}
