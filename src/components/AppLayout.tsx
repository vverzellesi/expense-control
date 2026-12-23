"use client"

import { Suspense } from "react"
import { FinancialViews } from "@/components/navigation/FinancialViews"
import { usePathname } from "next/navigation"
import { AppNavigation } from "@/components/navigation/AppNavigation"
import { SectionNav } from "@/components/navigation/SectionNav"
import { SpacePermissionsProvider } from "@/contexts/SpacePermissionsContext"

export function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isAuthPage = pathname.startsWith("/auth")
  const isInvitePage = pathname.startsWith("/invite")
  const isLandingPage = pathname === "/"

  // Landing page and auth pages render without navigation
  if (isLandingPage || isAuthPage || isInvitePage) {
    return <>{children}</>
  }

  return (
    <SpacePermissionsProvider>
      <AppNavigation />
      <main className="min-h-dvh pb-[calc(88px+env(safe-area-inset-bottom))] text-sm md:pb-16 md:pl-[232px]">
        <div className="mx-auto max-w-[1208px] px-5 pt-4 md:px-12 md:pt-6">
          {["/dashboard", "/caixa", "/bills"].includes(pathname) ? (
            <Suspense fallback={<div className="mb-7 h-11" />}>
              <FinancialViews />
            </Suspense>
          ) : <SectionNav />}
          {children}
        </div>
      </main>
    </SpacePermissionsProvider>
  )
}
