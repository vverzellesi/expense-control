import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ pathname: "/dashboard", signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Ana Souza Lima", email: "ana@example.com" } } }),
  signOut: state.signOut,
}));
vi.mock("@/components/SpaceSwitcher", () => ({ SpaceSwitcher: () => <div>seletor de espaço</div> }));
vi.mock("@/components/PendingInvites", () => ({ PendingInvites: () => <div>convites pendentes</div> }));
vi.mock("@/components/onboarding/OnboardingModal", () => ({
  OnboardingModal: ({ open }: { open: boolean }) => (open ? <div>tutorial aberto</div> : null),
}));
vi.mock("@/components/BugReportModal", () => ({
  BugReportModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>relato aberto</div> : null),
}));

const permissions = {
  canViewTransactions: true,
  canEditTransactions: true,
  canViewAllTransactions: true,
  canViewInvestments: true,
  canViewBudgets: true,
  canManageSpace: false,
  canViewIncomes: true,
  isSpaceContext: false,
  role: null,
  loading: false,
};
vi.mock("@/lib/hooks/useSpacePermissions", () => ({ useSpacePermissions: vi.fn() }));

import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { AppNavigation } from "./AppNavigation";
import { initialsOf } from "./ProfileMenu";
import { SectionNav } from "./SectionNav";
import { ManageMenu } from "@/components/commitments/ManageMenu";

// /reports é aberta por /gastos, e o teste daquela tela cobre o link.
const ALL_ROUTES = [
  "/dashboard", "/gastos", "/transactions", "/compromissos", "/recurring", "/installments", "/bills",
  "/projection", "/simulador", "/investments", "/settings", "/categories", "/import", "/trash",
];

function setPermissions(overrides: Partial<typeof permissions> = {}) {
  vi.mocked(useSpacePermissions).mockReturnValue({ ...permissions, ...overrides });
}

function mockTransactions(count: number) {
  const fetchMock = vi.fn((_url: string) =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ count }) })
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

async function renderNavigation() {
  const view = render(<AppNavigation />);
  await act(async () => {});
  return view;
}

const hrefs = (element: HTMLElement) =>
  within(element).getAllByRole("link").map((link) => link.getAttribute("href"));

// O jsdom não aplica media queries: a primeira navegação é a do computador.
const desktopNav = () => screen.getAllByRole("navigation", { name: "Principal" })[0];
const mobileNav = () => screen.getAllByRole("navigation", { name: "Principal" })[1];

function openMore() {
  fireEvent.click(within(mobileNav()).getByRole("button", { name: "Mais" }));
  return screen.getByRole("dialog");
}

/** Rotas de /compromissos abertas por "Gerenciar". */
async function manageRoutes() {
  const { unmount } = render(<ManageMenu />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Gerenciar" }), { key: "Enter" });
  const items = await screen.findAllByRole("menuitem");
  const found = items.map((item) => item.getAttribute("href"));
  unmount();
  return found;
}

beforeEach(() => {
  state.pathname = "/dashboard";
  setPermissions();
  mockTransactions(0);
});

describe("menu lateral", () => {
  it("mostra os destinos na ordem combinada", async () => {
    await renderNavigation();
    expect(within(desktopNav()).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Visão do mês", "Explorar gastos", "Transações", "Compromissos", "Faturas",
      "Planejamento", "Investimentos",
    ]);
    expect(screen.getByRole("link", { name: "Configurações" })).toHaveAttribute("href", "/settings");
    expect(screen.getByText("seletor de espaço")).toBeInTheDocument();
    expect(screen.getByText("convites pendentes")).toBeInTheDocument();
  });

  it("Faturas abre /bills e continua marcado para quem chega pelo endereço antigo de Cartões", async () => {
    for (const pathname of ["/bills", "/cartoes"]) {
      state.pathname = pathname;
      const { unmount } = await renderNavigation();
      const current = within(desktopNav()).getByRole("link", { current: "page" });
      expect(current).toHaveTextContent("Faturas");
      expect(current).toHaveAttribute("href", "/bills");
      unmount();
    }
  });

  it("mantém Explorar gastos marcado em Outros relatórios", async () => {
    state.pathname = "/reports";
    await renderNavigation();
    const current = within(desktopNav()).getByRole("link", { current: "page" });
    expect(current).toHaveTextContent("Explorar gastos");
    expect(current).toHaveAttribute("href", "/gastos");
  });

  it("esconde destinos sem permissão", async () => {
    setPermissions({ canViewInvestments: false, canViewBudgets: false });
    await renderNavigation();
    expect(screen.queryByText("Planejamento")).toBeNull();
    expect(screen.queryByText("Investimentos")).toBeNull();
    const dialog = openMore();
    expect(within(dialog).queryByText("Projeção")).toBeNull();
    expect(within(dialog).queryByText("Investimentos")).toBeNull();
  });

  it("reúne tema, ajuda, relato de erro e saída no menu do perfil", async () => {
    await renderNavigation();
    const trigger = screen.getByRole("button", { name: "Perfil de Ana Souza Lima" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(await screen.findByRole("menuitemcheckbox", { name: "Tema escuro" })).not.toBeChecked();
    expect(screen.getByRole("menuitem", { name: "Ajuda" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sair" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Relatar erro" }));
    expect(await screen.findByText("relato aberto")).toBeInTheDocument();
  });
});

describe("todas as rotas continuam acessíveis", () => {
  it("no computador, pelo menu e pela navegação de cada destino", async () => {
    await renderNavigation();
    const found = new Set<string | null>([...hrefs(desktopNav()), "/settings", ...(await manageRoutes())]);
    for (const pathname of ["/projection", "/settings"]) {
      state.pathname = pathname;
      const { container, unmount } = render(<SectionNav />);
      hrefs(container).forEach((href) => found.add(href));
      unmount();
    }
    expect(Array.from(found).sort()).toEqual([...ALL_ROUTES].sort());
  });

  it("no celular, pela barra, por Mais e pela navegação de cada destino", async () => {
    await renderNavigation();
    const found = new Set(hrefs(mobileNav()));
    expect(found.size).toBe(4);
    hrefs(openMore()).forEach((href) => found.add(href));
    (await manageRoutes()).forEach((href) => found.add(href));
    expect(Array.from(found).sort()).toEqual([...ALL_ROUTES].sort());
  });

  it("mantém Compromissos marcado nas telas abertas por Gerenciar", async () => {
    state.pathname = "/installments";
    await renderNavigation();
    expect(within(desktopNav()).getByRole("link", { current: "page" })).toHaveTextContent("Compromissos");
  });
});

describe("barra inferior", () => {
  it("abre Mais com espaço, convites, tema e ajuda, e fecha ao navegar", async () => {
    await renderNavigation();
    const dialog = openMore();
    expect(within(dialog).getByText("seletor de espaço")).toBeInTheDocument();
    expect(within(dialog).getByText("convites pendentes")).toBeInTheDocument();
    expect(within(dialog).getByRole("switch", { name: "Tema escuro" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("link", { name: "Faturas" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(within(openMore()).getByRole("button", { name: "Ajuda" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("tutorial aberto")).toBeInTheDocument();
  });
});

describe("contador de Transações", () => {
  it("conta os gastos do mês sem categoria", async () => {
    const fetchMock = mockTransactions(3);
    await renderNavigation();
    await waitFor(() => expect(screen.getAllByLabelText("3 para revisar")).toHaveLength(2));
    const url = fetchMock.mock.calls[0][0];
    expect(url).toMatch(/^\/api\/transactions\/count\?/);
    expect(url).toContain("categoryId=uncategorized");
    expect(url).toContain("type=EXPENSE");
  });

  it("não aparece quando não há nada a revisar", async () => {
    await renderNavigation();
    expect(screen.queryByLabelText(/para revisar/)).toBeNull();
  });

  it("não busca sem permissão de ver transações", async () => {
    const fetchMock = mockTransactions(3);
    setPermissions({ canViewTransactions: false });
    await renderNavigation();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("não faz polling e respeita o intervalo mínimo, para o banco poder suspender", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = mockTransactions(0);
      await renderNavigation();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        vi.advanceTimersByTime(30 * 60 * 1000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("SectionNav", () => {
  it("não aparece em destinos de uma tela só", () => {
    state.pathname = "/transactions";
    const { container } = render(<SectionNav />);
    expect(container).toBeEmptyDOMElement();
  });

  it("marca a tela atual", () => {
    state.pathname = "/categories";
    render(<SectionNav />);
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Categorias");
  });
});

it("usa a primeira e a última inicial do nome", () => {
  expect(initialsOf("Ana Souza Lima")).toBe("AL");
  expect(initialsOf("ana")).toBe("A");
  expect(initialsOf(null)).toBe("?");
});
