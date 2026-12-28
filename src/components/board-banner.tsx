import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { DayGroup } from "@/lib/days";
import { DesignSwitcher, useDesign } from "./design";
import { SidebarTrigger, useSidebar } from "./ui/sidebar";

// Oversized two-tone print. The seams, halftone and speed lines share the design's ink.
function GameArt({ football }: { football: boolean }) {
  const id = useId();
  const design = useDesign();
  if (design === "press") {
    return (
      <svg className="game-art" viewBox="0 0 360 160" fill="currentColor" aria-hidden="true">
        <path id={id} d="M0 -40 9 -13 38 -13 15 5 24 33 0 16 -24 33 -15 5 -38 -13 -9 -13Z" transform="translate(180 80)"/>
        <use href={`#${id}`} transform="translate(20 35) scale(.56)" />
        <use href={`#${id}`} transform="translate(139 35) scale(.56)" />
        <path stroke="currentColor" strokeWidth="3" d="M15 75h70m-70 9h70m190 -9h70m-70 9h70" />
      </svg>
    );
  }
  return (
    <svg className="game-art" viewBox={design === "orbit" ? "0 -50 480 300" : "0 0 480 180"} aria-hidden="true">
      <defs>
        <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
          <circle cx="2" cy="2" r="1.5" fill="currentColor" />
        </pattern>
        <radialGradient id={id + "light"} cx="72%" cy="24%" r="79%">
          <stop stopColor="currentColor" />
          <stop offset=".55" stopColor="currentColor" stopOpacity=".58" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="speed-lines" transform="skewX(-32) translate(36)" fill="currentColor">
        <path opacity=".12" d="M82 0h34v180H82zM138 0h174v180H138zM326 0h7v180h-7zM353 0h23v180h-23z"/>
        <path opacity=".55" d="M124 0h2v180h-2zM390 0h2v180h-2z"/>
        <path fill={`url(#${id})`} d="M38 78h149v102H38zM321 0h110v92H321z"/>
      </g>
      <g transform="translate(244 99) rotate(-28)" fill="var(--ink)">
        {football ? (
          <>
            {/* Spin about the tip-to-tip axis. The back halves disappear behind the ball. */}
            <path fill="none" stroke="currentColor" strokeWidth="2"
              d="M-85 -12Q-88 -100 -65 -100M-96 -12Q-96 -90 -78 -90
                 M85 12Q88 100 65 100M96 12Q96 90 78 90" />
            <path id={id + "ball"} d="M-146 0Q0 -167 146 0Q0 167 -146 0" />
            <use href={`#${id}ball`} fill={`url(#${id})`} />
            <use href={`#${id}ball`} fill={`url(#${id}light)`} />
            <path fill="none" stroke="var(--ink)" strokeWidth="15" d="M-89 -50Q-74 0 -89 50M89 -50Q74 0 89 50" />
            <path fill="none" stroke="var(--ink)" strokeWidth="2.5" d="M-142 0Q0 -52 142 0" />
            <path stroke="var(--ink)" strokeWidth="6" strokeLinecap="round"
              d="M-38 -34v22m15 -24v22m15 -23v22m16 -22v22m15 -21v22m15 -20v22" />
            <path fill="currentColor"
              d="M-65 -101Q-45 -101 -47 -12Q-50 -99 -65 -99Z M-78 -91Q-63 -91 -62 -44Q-67 -89 -78 -89Z
                 M65 101Q45 101 47 12Q50 99 65 99Z M78 91Q63 91 62 44Q67 89 78 89Z" />
          </>
        ) : (
          <>
            <circle r="113" />
            <circle r="112" fill={`url(#${id})`} />
            <circle r="112" fill={`url(#${id}light)`} />
            <path stroke="var(--ink)" strokeWidth="6" fill="none"
              d="M-112 2Q0 -30 112 2M-9 -112Q37 0 -9 112M-92 -65C13 -87 1 79 -92 65M90 -65C23 -79 20 72 90 65" />
          </>
        )}
      </g>
      {!football && (
        <g fill="none" stroke="currentColor" transform="rotate(-21 245 90)">
          <ellipse cx="245" cy="90" rx="203" ry="53" strokeWidth="2" strokeDasharray="493 440" />
          <ellipse cx="245" cy="90" rx="218" ry="59" strokeDasharray="391 600" />
        </g>
      )}
      <path fill="currentColor" d="m375 72 4 17 16 4-16 4-4 17-4-17-16-4 16-4zM108 37l3 10 10 3-10 3-3 10-3-10-10-3 10-3z" />
    </svg>
  );
}

export function BoardBanner({ day, days }: { day: DayGroup | null; days: DayGroup[] }) {
  const slips = day?.parlays ?? [];
  const legs = slips.flatMap((p) => p.legs);
  const hits = legs.filter((l) => l.status === "hit").length;
  const dates = [...days].sort((a, b) => a.key.localeCompare(b.key));
  const index = dates.findIndex((d) => d.key === day?.key);
  const football = slips.some((p) => p.sports.includes("nfl"));
  const dateLink = (offset: number) => {
    const target = dates[index + offset];
    const icon = offset < 0 ? <ChevronLeft /> : <ChevronRight />;
    return target ? (
      <Link href={`/?day=${target.key}`} aria-label={`Show ${target.label}`} title={`Show ${target.label}`}>{icon}</Link>
    ) : <span title={offset < 0 ? "No earlier day" : "No later day"}>{icon}</span>;
  };

  return (
    <SportsBanner
      label="Parlay board"
      title={day?.label ?? "Parlays"}
      football={football}
      navigation={day && <div className="date-links">{dateLink(-1)}{dateLink(1)}</div>}
    >
      {day && (
        <dl className="day-totals">
          <div><dt>Slips</dt><dd>{slips.length}</dd></div>
          <div><dt>Legs hit</dt><dd>{hits}<span>/{legs.length}</span></dd></div>
          <div><dt>Won</dt><dd>{slips.filter((p) => p.status === "won").length}</dd></div>
        </dl>
      )}
    </SportsBanner>
  );
}

export function SportsBanner({ label, title, football, navigation, children }: {
  label: string;
  title: string;
  football: boolean;
  navigation: ReactNode;
  children: ReactNode;
}) {
  const { open, isMobile } = useSidebar();
  return (
    <header className="board-banner">
      <GameArt football={football} />
      <div className="board-date">
        <div className="board-kicker">
          <SidebarTrigger />
          {label}
          {navigation}
          {(!open || isMobile) && <DesignSwitcher />}
        </div>
        <h1>{title}</h1>
      </div>
      {children}
    </header>
  );
}
