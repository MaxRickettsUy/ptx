"use client";

import { ChartColumn, ClipboardList, Eye, LayoutList, Trophy, UsersRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { DesignSwitcher, useDesign } from "./design";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/", label: "Parlays", icon: LayoutList },
  { href: "/scores", label: "Scores", icon: Trophy },
  { href: "/stats", label: "Stats", icon: ChartColumn },
  { href: "/lineups", label: "Lineups", icon: UsersRound },
  { href: "/draft", label: "Draft", icon: ClipboardList },
  { href: "/watchlist", label: "Watchlist", icon: Eye },
];

/** The app name and when the page's data was last fetched, at the top of each left panel. */
export function PanelHeader({ live, fetchedAt }: { live: boolean; fetchedAt: string | null }) {
  const design = useDesign();
  return (
    // Safari on the Mac lays a translucent strip of its toolbar over the top ~40px of the page,
    // so on desktop the panel's content starts below that, level with the main column's padding.
    <SidebarHeader className="gap-1 px-4 pt-5 pb-3 md:pt-14">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" title="PTX home" className="ptx-brand font-heading type-tagline font-semibold" aria-label="PTX home">
          {design === "classic" ? "ptx" : "PTX"}
        </Link>
        <DesignSwitcher />
      </div>
      <p className="flex items-center gap-2 type-fine text-muted-foreground">
        {live && (
          <span className="flex items-center gap-1.5 text-primary">
            <span className="size-1.5 animate-pulse-soft rounded-full bg-primary" />
            Live
          </span>
        )}
        {fetchedAt
          ? `Updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
          : "Loading…"}
      </p>
    </SidebarHeader>
  );
}

/** The app's top-level sections, at the top of each page's left panel. */
export function SectionNav() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarGroup className="sections">
      <SidebarGroupContent>
        <SidebarMenu>
          {SECTIONS.map(({ href, label, icon: Icon }) => (
            <SidebarMenuItem key={href}>
              <SidebarMenuButton isActive={pathname === href} title={`Go to ${label}`} render={<Link href={href} />} onClick={() => setOpenMobile(false)}>
                <Icon />
                <span>{label}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/**
 * A page's title row and the controls under it, pinned to the top while the page scrolls. It owns
 * the page's top padding (the section keeps the rest), so it sits where the title always did until
 * it sticks; once stuck it keeps ~48px of room on desktop for Safari's translucent toolbar.
 */
export function PageHeader({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("sticky top-0 z-20 -mx-5 bg-background px-5 pt-4 pb-4 md:pt-12", className)}>{children}</div>;
}
