import { cn } from "@/lib/utils";

// A player's name, linking to their ESPN page in a new tab. It keeps the surrounding text's look with a
// faint underline that firms up on hover. Without a page to link to (the simulated game's players)
// it's plain text.
export function PlayerLink({ href, className, children }: { href: string | null; className?: string; children: React.ReactNode }) {
  if (!href) return <span className={className}>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title="Open on ESPN"
      className={cn(
        "underline decoration-muted-foreground/50 underline-offset-2 transition-colors hover:decoration-current",
        className,
      )}
    >
      {children}
    </a>
  );
}
