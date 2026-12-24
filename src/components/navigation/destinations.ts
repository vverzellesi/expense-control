import {
  ArrowLeftRight,
  BarChartHorizontal,
  CalendarClock,
  CalendarDays,
  CreditCard,
  Landmark,
  LineChart,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { Permissions } from "@/contexts/SpacePermissionsContext";

export interface Page {
  name: string;
  href: string;
}

export interface Destination {
  key: string;
  name: string;
  /** Nome na barra inferior do celular. Quem não tem fica em "Mais". */
  shortName?: string;
  icon: LucideIcon;
  /** Telas de hoje que pertencem ao destino. A primeira é a que o menu abre. */
  pages: Page[];
  /** Outras rotas em que o destino fica marcado como atual. */
  alsoActiveOn?: string[];
  requiredPermission?: "canViewInvestments" | "canViewBudgets";
}

/**
 * Destinos do menu. Visão do mês, Explorar gastos e Compromissos ainda apontam
 * para as telas atuais: quem criar cada tela nova troca `pages` aqui.
 */
export const primaryDestinations: Destination[] = [
  {
    key: "month",
    name: "Visão do mês",
    shortName: "Mês",
    icon: CalendarDays,
    pages: [{ name: "Visão do mês", href: "/dashboard" }],
    alsoActiveOn: ["/caixa"],
  },
  {
    key: "spending",
    name: "Explorar gastos",
    shortName: "Gastos",
    icon: BarChartHorizontal,
    // "Outros relatórios" é aberto pela própria tela, sem ocupar o topo dela com abas.
    pages: [{ name: "Explorar gastos", href: "/gastos" }],
    alsoActiveOn: ["/reports"],
  },
  {
    key: "transactions",
    name: "Transações",
    shortName: "Transações",
    icon: ArrowLeftRight,
    pages: [{ name: "Transações", href: "/transactions" }],
  },
  {
    key: "commitments",
    name: "Compromissos",
    shortName: "Compromissos",
    icon: CalendarClock,
    pages: [{ name: "Compromissos", href: "/compromissos" }],
    // Abertas por "Gerenciar", em /compromissos.
    alsoActiveOn: ["/recurring", "/installments"],
  },
  {
    key: "cards",
    name: "Faturas",
    icon: CreditCard,
    // Saúde e taxas dos cartões ficam em Faturas. /cartoes redireciona para cá.
    pages: [{ name: "Faturas", href: "/bills" }],
    alsoActiveOn: ["/cartoes"],
  },
];

export const secondaryDestinations: Destination[] = [
  {
    key: "planning",
    name: "Planejamento",
    icon: LineChart,
    pages: [
      { name: "Projeção", href: "/projection" },
      { name: "Simulador", href: "/simulador" },
    ],
    requiredPermission: "canViewBudgets",
  },
  {
    key: "investments",
    name: "Investimentos",
    icon: Landmark,
    pages: [{ name: "Investimentos", href: "/investments" }],
    requiredPermission: "canViewInvestments",
  },
];

export const settingsDestination: Destination = {
  key: "settings",
  name: "Configurações",
  icon: Settings,
  pages: [
    { name: "Geral", href: "/settings" },
    { name: "Categorias", href: "/categories" },
    { name: "Importar", href: "/import" },
    { name: "Lixeira", href: "/trash" },
  ],
  alsoActiveOn: ["/spaces"],
};

export const allDestinations = [
  ...primaryDestinations,
  ...secondaryDestinations,
  settingsDestination,
];

export function isPathActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}

export function isDestinationActive(pathname: string, destination: Destination): boolean {
  return [...destination.pages.map((page) => page.href), ...(destination.alsoActiveOn ?? [])].some(
    (href) => isPathActive(pathname, href)
  );
}

export function allowedDestinations(
  destinations: Destination[],
  permissions: Permissions
): Destination[] {
  return destinations.filter(
    ({ requiredPermission }) => !requiredPermission || permissions[requiredPermission]
  );
}
