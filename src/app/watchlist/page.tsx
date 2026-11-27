import type { Metadata } from "next";
import { Watchlist } from "@/components/watchlist";

export const metadata: Metadata = { title: "Watchlist · ptx" };

export default function WatchlistPage() {
  return <Watchlist />;
}
