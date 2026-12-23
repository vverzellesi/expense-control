"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { Bug, CircleHelp, LogOut, Menu, type LucideIcon } from "lucide-react";
import { DetailPanel } from "@/components/common";
import { PendingInvites } from "@/components/PendingInvites";
import { SpaceSwitcher } from "@/components/SpaceSwitcher";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { cn } from "@/lib/utils";
import {
  allDestinations,
  allowedDestinations,
  isDestinationActive,
  isPathActive,
  type Destination,
} from "./destinations";

interface BottomNavProps {
  reviewCount: number;
  onOpenHelp: () => void;
  onOpenBugReport: () => void;
}

const tabClass =
  "relative flex h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-md text-[11px] font-medium leading-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const rowClass =
  "flex min-h-11 w-full items-center gap-3 text-left text-[15px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const iconClass = "h-[18px] w-[18px] shrink-0 text-muted-foreground";

/** Barra inferior do celular, com o painel "Mais" para o que não cabe nela. */
export function BottomNav({ reviewCount, onOpenHelp, onOpenBugReport }: BottomNavProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const permissions = useSpacePermissions();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const allowed = allowedDestinations(allDestinations, permissions);
  const tabs = allowed.filter((destination) => destination.shortName);
  const more = allowed.filter((destination) => !destination.shortName);
  const close = () => setIsMoreOpen(false);
  const isMoreActive = more.some((destination) => isDestinationActive(pathname, destination));

  function action(run: () => void) {
    return () => {
      close();
      run();
    };
  }

  return (
    <>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background px-1 pb-[calc(8px+env(safe-area-inset-bottom))] pt-1.5 md:hidden"
      >
        {tabs.map((destination) => {
          const active = isDestinationActive(pathname, destination);
          return (
            <Link
              key={destination.key}
              href={destination.pages[0].href}
              aria-current={active ? "page" : undefined}
              className={cn(tabClass, active ? "text-primary" : "text-muted-foreground")}
            >
              <destination.icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              {destination.shortName}
              {destination.key === "transactions" && reviewCount > 0 && (
                <span
                  aria-label={`${reviewCount} para revisar`}
                  className="absolute left-[calc(50%+8px)] top-0 min-w-3.5 rounded-full bg-muted px-[3px] text-center text-[10px] leading-[14px] text-foreground"
                >
                  {reviewCount > 99 ? "99+" : reviewCount}
                </span>
              )}
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isMoreOpen}
          onClick={() => setIsMoreOpen(true)}
          className={cn(tabClass, isMoreActive ? "text-primary" : "text-muted-foreground")}
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          Mais
        </button>
      </nav>

      <DetailPanel
        open={isMoreOpen}
        onOpenChange={setIsMoreOpen}
        title={session?.user?.name || "Mais"}
        description={session?.user?.email}
        className="md:hidden"
      >
        <SpaceSwitcher />
        <PendingInvites />
        <nav aria-label="Mais telas">
          {more.map((destination) => (
            <MoreGroup key={destination.key} destination={destination} pathname={pathname} onNavigate={close} />
          ))}
        </nav>
        <div className="border-t py-1">
          <ThemeToggle />
          <MoreAction icon={CircleHelp} onClick={action(onOpenHelp)}>Ajuda</MoreAction>
          <MoreAction icon={Bug} onClick={action(onOpenBugReport)}>Relatar erro</MoreAction>
          <MoreAction icon={LogOut} onClick={() => signOut({ callbackUrl: "/auth/login" })}>Sair</MoreAction>
        </div>
      </DetailPanel>
    </>
  );
}

interface MoreGroupProps {
  destination: Destination;
  pathname: string;
  onNavigate: () => void;
}

function MoreGroup({ destination, pathname, onNavigate }: MoreGroupProps) {
  const [first, ...others] = destination.pages;
  const isGroup = others.length > 0;

  return (
    <div className="border-t py-1">
      <Link
        href={first.href}
        onClick={onNavigate}
        aria-current={!isGroup && isPathActive(pathname, first.href) ? "page" : undefined}
        className={cn(rowClass, !isGroup && isDestinationActive(pathname, destination) && "text-primary")}
      >
        <destination.icon className={iconClass} strokeWidth={1.75} aria-hidden="true" />
        {destination.name}
      </Link>
      {isGroup && (
        <div className="-mt-1 mb-1 flex flex-wrap gap-x-1 pl-[22px]">
          {destination.pages.map((page) => {
            const active = isPathActive(pathname, page.href);
            return (
              <Link
                key={page.href}
                href={page.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center rounded-md px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active ? "font-medium text-primary" : "text-muted-foreground"
                )}
              >
                {page.name}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MoreAction({
  icon: Icon,
  onClick,
  children,
}: {
  icon: LucideIcon;
  onClick: () => void;
  children: string;
}) {
  return (
    <button type="button" onClick={onClick} className={rowClass}>
      <Icon className={iconClass} strokeWidth={1.75} aria-hidden="true" />
      {children}
    </button>
  );
}
