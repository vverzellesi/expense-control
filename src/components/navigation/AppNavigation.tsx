"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { BugReportModal } from "@/components/BugReportModal";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { BottomNav } from "./BottomNav";
import { Sidebar } from "./Sidebar";
import { useReviewCount } from "./useReviewCount";

/** Menu do computador, barra do celular e as janelas que os dois abrem. */
export function AppNavigation() {
  const pathname = usePathname();
  const { canViewTransactions, loading } = useSpacePermissions();
  const reviewCount = useReviewCount(pathname, canViewTransactions && !loading);
  const [showHelp, setShowHelp] = useState(false);
  const [showBugReport, setShowBugReport] = useState(false);

  const props = {
    reviewCount,
    onOpenHelp: () => setShowHelp(true),
    onOpenBugReport: () => setShowBugReport(true),
  };

  return (
    <>
      <Sidebar {...props} />
      <BottomNav {...props} />
      <OnboardingModal open={showHelp} onComplete={() => setShowHelp(false)} />
      <BugReportModal isOpen={showBugReport} onClose={() => setShowBugReport(false)} />
    </>
  );
}
