"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { cn } from "@/lib/utils";
import {
  allDestinations,
  allowedDestinations,
  isDestinationActive,
  isPathActive,
} from "./destinations";

/** Telas do destino atual, quando ele reúne mais de uma. */
export function SectionNav() {
  const pathname = usePathname();
  const permissions = useSpacePermissions();
  const destination = allowedDestinations(allDestinations, permissions).find((item) =>
    isDestinationActive(pathname, item)
  );

  if (!destination || destination.pages.length < 2) return null;

  return (
    <nav
      aria-label={destination.name}
      className="scrollbar-none -mx-5 -mt-2 mb-5 flex gap-5 overflow-x-auto border-b px-5 md:mx-0 md:mb-6 md:px-0"
    >
      {destination.pages.map((page) => {
        const active = isPathActive(pathname, page.href);
        return (
          <Link
            key={page.href}
            href={page.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-11 shrink-0 items-center border-b-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:h-10",
              active
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {page.name}
          </Link>
        );
      })}
    </nav>
  );
}
