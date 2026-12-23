"use client";

import { Suspense, useEffect, useState } from "react";
import { MonthOverviewPage } from "@/components/month-overview/MonthOverviewPage";
import { MonthSummarySkeleton } from "@/components/month-overview/MonthSummary";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";

export default function Dashboard() {
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    async function checkOnboarding() {
      try {
        const res = await fetch("/api/settings?key=hasSeenOnboarding");
        if (!res.ok) return;
        const setting = await res.json();
        if (setting?.value == null) setShowOnboarding(true);
      } catch (error) {
        console.error("Error checking onboarding status:", error);
      }
    }

    checkOnboarding();
  }, []);

  async function handleOnboardingComplete() {
    setShowOnboarding(false);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "hasSeenOnboarding", value: "true" }),
      });
    } catch (error) {
      console.error("Error saving onboarding status:", error);
    }
  }

  return (
    <>
      <Suspense fallback={<MonthSummarySkeleton />}>
        <MonthOverviewPage />
      </Suspense>
      <OnboardingModal open={showOnboarding} onComplete={handleOnboardingComplete} />
    </>
  );
}
