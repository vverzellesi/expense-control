"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Receipt,
  Upload,
  CreditCard,
  Tags,
  BarChart3,
  Settings,
  RefreshCw,
  TrendingUp,
  Trash2,
  FileText,
  LogOut,
  User,
  X,
  HelpCircle,
  PieChart,
  Calculator,
  Bug,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { SpaceSwitcher } from "@/components/SpaceSwitcher";
import { PendingInvites } from "@/components/PendingInvites";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { BugReportModal } from "@/components/BugReportModal";

type PermissionKey = "canViewInvestments" | "canViewBudgets" | "canViewIncomes";

interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  requiredPermission?: PermissionKey;
}

const navigationGroups: { name: string; items: NavItem[] }[] = [
  {
    name: "Visão geral",
    items: [
      { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { name: "Relatórios", href: "/reports", icon: PieChart },
    ],
  },
  {
    name: "Compromissos",
    items: [
      { name: "Faturas", href: "/bills", icon: FileText },
      { name: "Cartões", href: "/cartoes", icon: Wallet },
      { name: "Parcelas", href: "/installments", icon: CreditCard },
      { name: "Recorrentes", href: "/recurring", icon: RefreshCw },
    ],
  },
  {
    name: "Planejamento",
    items: [
      { name: "Projeção", href: "/projection", icon: BarChart3, requiredPermission: "canViewBudgets" },
      { name: "Simulador", href: "/simulador", icon: Calculator, requiredPermission: "canViewBudgets" },
    ],
  },
  {
    name: "Movimentações",
    items: [
      { name: "Transações", href: "/transactions", icon: Receipt },
      { name: "Investimentos", href: "/investments", icon: TrendingUp, requiredPermission: "canViewInvestments" },
    ],
  },
];

const utilityItems: NavItem[] = [
  { name: "Importar", href: "/import", icon: Upload },
  { name: "Categorias", href: "/categories", icon: Tags },
  { name: "Lixeira", href: "/trash", icon: Trash2 },
  { name: "Configurações", href: "/settings", icon: Settings },
];

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

const utilityClasses = cn(
  "flex min-h-9 w-full items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-8",
  focusRing
);

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const [alertCount, setAlertCount] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showBugReport, setShowBugReport] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // Debounce: só refetcha se passou mais de 30s desde a última chamada.
    // Evita manter a DB acordada com polling em background — ela pode
    // suspender livremente enquanto a aba está oculta.
    let lastFetchAt = 0;
    const MIN_INTERVAL_MS = 30_000;

    async function fetchAlerts() {
      lastFetchAt = Date.now();
      try {
        const res = await fetch("/api/alerts/count");
        const data = await res.json();
        setAlertCount(data.alertCount ?? 0);
      } catch (error) {
        console.error("Error fetching alerts:", error);
      }
    }

    fetchAlerts();

    function handleVisibilityChange() {
      if (!document.hidden && Date.now() - lastFetchAt > MIN_INTERVAL_MS) {
        fetchAlerts();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const contentProps = {
    alertCount,
    onNavigate: () => onClose?.(),
    onOpenHelp: () => {
      setShowOnboarding(true);
      onClose?.();
    },
    onOpenBugReport: () => {
      setShowBugReport(true);
      onClose?.();
    },
  };

  return (
    <>
      {/* Desktop */}
      <aside className="hidden w-64 shrink-0 border-r bg-card md:block">
        <SidebarContent {...contentProps} />
      </aside>

      {/* Celular: o Dialog cuida de foco preso, Esc e bloqueio da rolagem */}
      <DialogPrimitive.Root open={isOpen} onOpenChange={(open) => !open && onClose?.()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 animate-fade-in bg-black/50 md:hidden" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // O botão que abre o menu fica no MobileHeader, fora deste Dialog,
            // então o foco precisa ser devolvido a ele manualmente.
            onOpenAutoFocus={() => {
              returnFocusRef.current = document.activeElement as HTMLElement | null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              returnFocusRef.current?.focus();
            }}
            className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] animate-drawer-in bg-card shadow-lg focus:outline-none md:hidden"
          >
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            <SidebarContent {...contentProps} showClose />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Onboarding Modal - opened via Help button */}
      <OnboardingModal
        open={showOnboarding}
        onComplete={() => setShowOnboarding(false)}
      />

      {/* Bug Report Modal - opened via Reportar bug button */}
      <BugReportModal
        isOpen={showBugReport}
        onClose={() => setShowBugReport(false)}
      />
    </>
  );
}

interface SidebarContentProps {
  alertCount: number;
  showClose?: boolean;
  onNavigate: () => void;
  onOpenHelp: () => void;
  onOpenBugReport: () => void;
}

function SidebarContent({
  alertCount,
  showClose = false,
  onNavigate,
  onOpenHelp,
  onOpenBugReport,
}: SidebarContentProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const permissions = useSpacePermissions();
  const headingId = useId();

  const groups = navigationGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.requiredPermission || permissions[item.requiredPermission]
      ),
    }))
    .filter((group) => group.items.length > 0);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-3 md:h-16">
        <div className="flex items-center gap-2">
          <Image src="/logo-icon.svg" alt="" width={26} height={26} />
          <span className="text-lg font-semibold tracking-tight">MyPocket</span>
        </div>
        {showClose && (
          <DialogPrimitive.Close
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground",
              focusRing
            )}
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>
        )}
      </div>

      <SpaceSwitcher />

      {/* Em telas baixas, grupos e rodapé rolam juntos */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-2">
        <nav aria-label="Principal" className="space-y-3 pb-1 pt-1 md:space-y-4 md:py-2">
          {groups.map((group, index) => (
            <div key={group.name}>
              <h2
                id={`${headingId}-${index}`}
                className="px-2 pb-1 text-xs font-medium text-muted-foreground"
              >
                {group.name}
              </h2>
              <ul aria-labelledby={`${headingId}-${index}`} className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-10 items-center gap-3 rounded-md px-2 text-sm font-medium transition-colors md:min-h-9",
                          focusRing,
                          active
                            ? "bg-primary-soft text-primary"
                            : "text-foreground/80 hover:bg-muted hover:text-foreground"
                        )}
                      >
                        <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                        <span className="flex-1">{item.name}</span>
                        {item.href === "/dashboard" && alertCount > 0 && (
                          <span
                            className="flex h-5 min-w-5 items-center justify-center rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning"
                            aria-label={`${alertCount} ${alertCount === 1 ? "alerta" : "alertas"}`}
                          >
                            {alertCount}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="mt-auto space-y-1 pt-2">
          <PendingInvites />
          <nav aria-label="Utilitários" className="border-t pt-1.5">
            <ul className="grid grid-cols-[5fr_6fr]">
              {utilityItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={isActive(item.href) ? "page" : undefined}
                    className={cn(
                      utilityClasses,
                      isActive(item.href) && "bg-primary-soft font-medium text-primary"
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.name}
                  </Link>
                </li>
              ))}
              <li>
                <button type="button" onClick={onOpenHelp} title="Ver tutorial" className={utilityClasses}>
                  <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Ajuda
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenBugReport} className={utilityClasses}>
                  <Bug className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Reportar bug
                </button>
              </li>
            </ul>
          </nav>
          <ThemeToggle />
        </div>
      </div>

      {/* User section */}
      {session?.user && (
        <div className="flex shrink-0 items-center gap-2 border-t py-2 pl-5 pr-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft">
            {session.user.image ? (
              <img
                src={session.user.image}
                alt=""
                className="h-8 w-8 rounded-full"
              />
            ) : (
              <User className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {session.user.name || "Usuário"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {session.user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/auth/login" })}
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              focusRing
            )}
            aria-label="Sair"
            title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
