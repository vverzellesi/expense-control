"use client";

import Image from "next/image";
import { useSession } from "next-auth/react";
import { User } from "lucide-react";

interface MobileHeaderProps {
  onMenuToggle: () => void;
}

export function MobileHeader({ onMenuToggle }: MobileHeaderProps) {
  const { data: session } = useSession();

  return (
    <header className="flex h-14 items-center justify-between border-b bg-card px-4 md:hidden">
      {/* Hamburger menu button */}
      <button
        onClick={onMenuToggle}
        className="flex h-10 w-10 flex-col items-center justify-center gap-1.5 rounded-lg hover:bg-muted"
        aria-label="Abrir menu"
      >
        <div className="h-0.5 w-5 bg-foreground" />
        <div className="h-0.5 w-5 bg-foreground" />
        <div className="h-0.5 w-5 bg-foreground" />
      </button>

      {/* App name */}
      <div className="flex items-center gap-2">
        <Image src="/logo-icon.svg" alt="MyPocket" width={24} height={24} />
        <h1 className="page-title">MyPocket</h1>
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
