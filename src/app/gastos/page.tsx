import { Suspense } from "react";
import type { Metadata } from "next";
import { ExploreSpending } from "@/components/spending/ExploreSpending";

export const metadata: Metadata = { title: "Explorar gastos · MyPocket" };

export default function SpendingPage() {
  return (
    <Suspense>
      <ExploreSpending />
    </Suspense>
  );
}
