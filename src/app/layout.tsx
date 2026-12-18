import type { Metadata } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DesignProvider } from "@/components/design";
import "@fontsource/anton/latin-400.css";
import "@fontsource-variable/space-grotesk";
import "./globals.css";
import "./designs.css";
import "./scores.css";

// Anything not built on Vercel (`pnpm dev`, or a local `pnpm build`) says so at the front of the
// tab title, where a narrow tab still shows it, so it isn't mistaken for the live site.
const dev = process.env.VERCEL ? "" : "dev · ";

export const metadata: Metadata = {
  // Pages give just their own name; the template adds the site name after it.
  title: { default: `${dev}ptx`, template: `${dev}%s · ptx` },
  description: "Track NFL and NBA player-prop parlays leg by leg against the live box score.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-design="volt" className="dark h-full antialiased">
      <body className="min-h-full">
        <DesignProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </DesignProvider>
      </body>
    </html>
  );
}
