"use client";

import Image from "next/image";
import { useSession } from "next-auth/react";
import { Menu, User } from "lucide-react";

interface MobileHeaderProps {
  isMenuOpen: boolean;
  onMenuToggle: () => void;
}

export function MobileHeader({ isMenuOpen, onMenuToggle }: MobileHeaderProps) {
  const { data: session } = useSession();

  return (
    <header className="flex h-14 items-center shrink-0 justify-between border-b bg-card px-4 md:hidden">
      <button
        type="button"
        onClick={onMenuToggle}
        className="-ml-2 flex h-11 w-11 items-center justify-center rounded-md text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Abrir menu"
        aria-haspopup="dialog"
        aria-expanded={isMenuOpen}
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      <div className="flex items-center gap-2">
        <Image src="/logo-icon.svg" alt="" width={24} height={24} />
        <span className="text-lg font-semibold tracking-tight">MyPocket</span>
      </div>

      {/* User avatar */}
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft">
        {session?.user?.image ? (
          <img
            src={session.user.image}
            alt={session.user.name || ""}
            className="h-8 w-8 rounded-full"
          />
        ) : (
          <User className="h-4 w-4 text-primary" />
        )}
      </div>
    </header>
  );
}
