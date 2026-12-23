"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PendingInvites } from "@/components/PendingInvites";
import { SpaceSwitcher } from "@/components/SpaceSwitcher";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { cn } from "@/lib/utils";
import {
  allowedDestinations,
  isDestinationActive,
  primaryDestinations,
  secondaryDestinations,
  settingsDestination,
  type Destination,
} from "./destinations";
import { ProfileMenu } from "./ProfileMenu";

interface SidebarProps {
  /** Lançamentos sem categoria, mostrados ao lado de Transações. */
  reviewCount: number;
  onOpenHelp: () => void;
  onOpenBugReport: () => void;
}

/** Menu lateral do computador. No celular, veja BottomNav. */
export function Sidebar({ reviewCount, onOpenHelp, onOpenBugReport }: SidebarProps) {
  const pathname = usePathname();
  const permissions = useSpacePermissions();
  const secondary = allowedDestinations(secondaryDestinations, permissions);

  const renderItem = (destination: Destination) => {
    const active = isDestinationActive(pathname, destination);
    const showCount = destination.key === "transactions" && reviewCount > 0;
    return (
      <li key={destination.key}>
        <Link
          href={destination.pages[0].href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "mb-0.5 flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            active
              ? "bg-foreground/[0.06] text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <destination.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{destination.name}</span>
          {showCount && (
            <span className="text-xs" aria-label={`${reviewCount} para revisar`}>
              {reviewCount}
            </span>
          )}
        </Link>
      </li>
    );
  };

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col overflow-y-auto border-r bg-sidebar px-3 pb-3 pt-5 md:flex">
      <Link
        href="/dashboard"
        className="mb-5 flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-[15px] font-semibold tracking-[-0.01em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Logo />
        MyPocket
      </Link>
      <SpaceSwitcher />
      <nav aria-label="Principal">
        <ul>{primaryDestinations.map(renderItem)}</ul>
        {secondary.length > 0 && (
          <ul className="mx-0 mt-3 pt-3 [background:linear-gradient(hsl(var(--border)),hsl(var(--border)))_center_top/calc(100%-20px)_1px_no-repeat]">
            {secondary.map(renderItem)}
          </ul>
        )}
      </nav>
      <div className="mt-auto pt-6">
        <PendingInvites />
        <ul>{renderItem(settingsDestination)}</ul>
        <ProfileMenu onOpenHelp={onOpenHelp} onOpenBugReport={onOpenBugReport} />
      </div>
    </aside>
  );
}

function Logo() {
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-sm bg-primary text-primary-foreground" aria-hidden="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
        <rect x="3" y="13" width="4.5" height="8" rx="1" />
        <rect x="9.75" y="8" width="4.5" height="13" rx="1" />
        <rect x="16.5" y="3" width="4.5" height="18" rx="1" />
      </svg>
    </span>
  );
}
