import type { Metadata } from "next";
import { Suspense } from "react";
import { Draft } from "@/components/draft";

export const metadata: Metadata = { title: "Draft" };

export default function DraftPage() {
  return (
    // The season comes from the URL, which is only known at request time.
    <Suspense fallback={null}>
      <Draft />
    </Suspense>
  );
}
