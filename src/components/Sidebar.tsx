"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { cn } from "@/lib/utils";
import { useScrollLock } from "@/lib/hooks";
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
} from "lucide-react";
import { OnboardingModal } from "@/components/onboarding/OnboardingModal";
import { SpaceSwitcher } from "@/components/SpaceSwitcher";
import { PendingInvites } from "@/components/PendingInvites";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { BugReportModal } from "@/components/BugReportModal";

type PermissionKey = "canViewInvestments" | "canViewBudgets" | "canViewIncomes";

const navigation: {
  name: string;
  href: string;
  icon: typeof LayoutDashboard;
  requiredPermission?: PermissionKey;
}[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Transações", href: "/transactions", icon: Receipt },
  { name: "Cartões", href: "/cartoes", icon: Wallet },
  { name: "Investimentos", href: "/investments", icon: TrendingUp, requiredPermission: "canViewInvestments" },
  { name: "Faturas", href: "/bills", icon: FileText },
  { name: "Recorrentes", href: "/recurring", icon: RefreshCw },
  { name: "Parcelas", href: "/installments", icon: CreditCard },
  { name: "Projeção", href: "/projection", icon: BarChart3, requiredPermission: "canViewBudgets" },
  { name: "Simulador", href: "/simulador", icon: Calculator, requiredPermission: "canViewBudgets" },
  { name: "Importar", href: "/import", icon: Upload },
  { name: "Categorias", href: "/categories", icon: Tags },
  { name: "Relatórios", href: "/reports", icon: PieChart },
  { name: "Lixeira", href: "/trash", icon: Trash2 },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const permissions = useSpacePermissions();
  const [alertCount, setAlertCount] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showBugReport, setShowBugReport] = useState(false);

  const filteredNavigation = navigation.filter((item) => {
    if (!item.requiredPermission) return true;
    return permissions[item.requiredPermission];
  });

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

  // Prevent body scroll when mobile drawer is open
  useScrollLock(isOpen);

  const handleNavClick = () => {
    if (onClose) {
      onClose();
    }
  };

  const sidebarContent = (
    <div className="flex h-full w-64 flex-col border-r bg-card">
      {/* Header with close button on mobile */}
      <div className="flex h-16 items-center justify-between border-b px-6">
        <div className="flex items-center gap-2">
          <Image src="/logo-icon.svg" alt="MyPocket" width={28} height={28} />
          <h1 className="page-title">MyPocket</h1>
        </div>
        {/* Close button - only visible in mobile drawer */}
        {onClose && (
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-muted md:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5 text-muted-foreground" />
          </button>
        )}
      </div>
      <SpaceSwitcher />
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {filteredNavigation.map((item) => {
          const isActive =
            pathname === item.href ||
            pathname.startsWith(item.href + "/");
          const showAlertBadge = item.href === "/dashboard" && alertCount > 0;

          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={handleNavClick}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary-soft text-primary border-l-2 border-primary -ml-[2px]"
                  : "text-muted-foreground hover:bg-primary-soft hover:text-foreground"
              )}
            >
              <item.icon className="h-5 w-5" />
              <span className="flex-1">{item.name}</span>
              {showAlertBadge && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-warning text-xs font-bold text-white">
                  {alertCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t px-3 py-2">
        <PendingInvites />
      </div>
      <div className="border-t p-3">
        <button
          onClick={() => {
            setShowBugReport(true);
            handleNavClick();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-primary-soft hover:text-foreground"
          title="Reportar um bug"
        >
          <Bug className="h-5 w-5" />
          Reportar Bug
        </button>
        <button
          onClick={() => {
            setShowOnboarding(true);
            handleNavClick();
          }}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-primary-soft hover:text-foreground"
          title="Ver tutorial"
        >
          <HelpCircle className="h-5 w-5" />
          Ajuda
        </button>
        <Link
          href="/settings"
          onClick={handleNavClick}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-primary-soft hover:text-foreground"
        >
          <Settings className="h-5 w-5" />
          Configurações
        </Link>
        <ThemeToggle />
      </div>

      {/* User section */}
      {session?.user && (
        <div className="border-t p-3">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-soft">
              {session.user.image ? (
                <img
                  src={session.user.image}
                  alt={session.user.name || ""}
                  className="h-8 w-8 rounded-full"
                />
              ) : (
                <User className="h-4 w-4 text-primary" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">
                {session.user.name || "Usuário"}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {session.user.email}
              </p>
            </div>
          </div>
          <button
            onClick={() => signOut({ callbackUrl: "/auth/login" })}
            className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-primary-soft hover:text-foreground"
          >
            <LogOut className="h-5 w-5" />
            Sair
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar - always visible, hidden on mobile */}
      <aside className="hidden md:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      <div className="md:hidden">
        {/* Overlay */}
        <div
          className={cn(
            "fixed inset-0 z-40 bg-black/50 transition-opacity duration-300",
            isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
          )}
          onClick={onClose}
          aria-hidden="true"
        />

        {/* Drawer */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 ease-in-out",
            isOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {sidebarContent}
        </aside>
      </div>

      {/* Onboarding Modal - opened via Help button */}
      <OnboardingModal
        open={showOnboarding}
        onComplete={() => setShowOnboarding(false)}
      />

      {/* Bug Report Modal - opened via Reportar Bug button */}
      <BugReportModal
        isOpen={showBugReport}
        onClose={() => setShowBugReport(false)}
      />
    </>
  );
}
