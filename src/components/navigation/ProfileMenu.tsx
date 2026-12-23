"use client";

import type { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bug, ChevronsUpDown, CircleHelp, LogOut, Moon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { setTheme, useTheme } from "@/components/theme/ThemeToggle";

export function initialsOf(name?: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const last = words.length > 1 ? words[words.length - 1] : "";
  return (words[0][0] + (last[0] ?? "")).toUpperCase();
}

export function Avatar({ name, image }: { name?: string | null; image?: string | null }) {
  if (image) return <img src={image} alt="" className="h-6 w-6 shrink-0 rounded-full" />;
  return (
    <span
      aria-hidden="true"
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.08] text-[10px] font-semibold"
    >
      {initialsOf(name)}
    </span>
  );
}

const itemClass =
  "flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-muted";

function Item({ onSelect, icon, children }: { onSelect: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <DropdownMenu.Item onSelect={onSelect} className={itemClass}>
      {icon}
      {children}
    </DropdownMenu.Item>
  );
}

interface ProfileMenuProps {
  onOpenHelp: () => void;
  onOpenBugReport: () => void;
}

export function ProfileMenu({ onOpenHelp, onOpenBugReport }: ProfileMenuProps) {
  const { data: session } = useSession();
  const theme = useTheme();
  const name = session?.user?.name || "Usuário";
  const iconClass = "h-4 w-4 text-muted-foreground";

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={`Perfil de ${name}`}
        className="flex h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-sm font-medium transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Avatar name={name} image={session?.user?.image} />
        <span className="min-w-0 flex-1 truncate text-left">{name}</span>
        <ChevronsUpDown className="h-[15px] w-[15px] shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={4}
          className="z-50 w-[208px] rounded-lg border bg-popover p-1 text-popover-foreground shadow-float"
        >
          {session?.user?.email && (
            <DropdownMenu.Label className="truncate px-2.5 py-2 text-xs text-muted-foreground">
              {session.user.email}
            </DropdownMenu.Label>
          )}
          <DropdownMenu.CheckboxItem
            checked={theme === "dark"}
            onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
            onSelect={(event) => event.preventDefault()}
            className={itemClass}
          >
            <Moon className={iconClass} aria-hidden="true" />
            <span className="flex-1">Tema escuro</span>
            <Switch checked={theme === "dark"} tabIndex={-1} aria-hidden="true" className="pointer-events-none" />
          </DropdownMenu.CheckboxItem>
          <Item onSelect={onOpenHelp} icon={<CircleHelp className={iconClass} aria-hidden="true" />}>
            Ajuda
          </Item>
          <Item onSelect={onOpenBugReport} icon={<Bug className={iconClass} aria-hidden="true" />}>
            Relatar erro
          </Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <Item
            onSelect={() => signOut({ callbackUrl: "/auth/login" })}
            icon={<LogOut className={iconClass} aria-hidden="true" />}
          >
            Sair
          </Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
