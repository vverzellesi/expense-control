import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ query: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));
vi.mock("@/lib/date-utils", async (original) => ({
  ...(await original<typeof import("@/lib/date-utils")>()),
  getBusinessToday: () => ({ year: 2026, month: 12, day: 23 }),
}));
vi.mock("@/components/onboarding/OnboardingModal", () => ({
  OnboardingModal: ({ open, onComplete }: { open: boolean; onComplete: () => void }) =>
    open ? <button onClick={onComplete}>fechar tutorial</button> : null,
}));
vi.mock("@/components/InvestmentDashboardCard", () => ({
  InvestmentDashboardCard: () => <div>cartão de investimentos</div>,
}));
vi.mock("@/lib/hooks/useSpacePermissions", () => ({ useSpacePermissions: vi.fn() }));

import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import Dashboard from "./page";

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

const LONG_NAME = "Reforma e manutenção do apartamento com um nome bem comprido";

function month(overrides: Record<string, unknown> = {}) {
  return {
    period: { month: 12, year: 2026, status: "current" },
    totals: { expense: 130000, expenseToDate: 123456.78, expenseScheduled: 6543.22, income: 200000, balance: 70000 },
    comparison: {
      basis: "sameDay",
      throughDay: 23,
      previousThroughDay: 23,
      expense: { current: 123456.78, previous: 100000, difference: 23456.78, change: 23.46 },
      previousMonth: { month: 11, year: 2026, expense: 110000 },
    },
    daily: [{ day: 1, current: 123456.78, previous: 100000 }],
    drivers: [],
    alerts: [40, 30, 20, 10].map((impact) => ({
      type: "overBudget",
      id: "o" + impact,
      impact,
      categoryId: "c" + impact,
      categoryName: "Categoria " + impact,
      categoryColor: "#123456",
      budgetAmount: 100,
      spent: 100 + impact,
      unusualTransactions: [],
    })),
    refunds: { total: 0, count: 0 },
    billEvidence: null,
    ...overrides,
  };
}

const row = (key: string, name: string, current: number, previous: number, count = 1) => ({
  key, name, color: "#ABCDEF", total: current, share: 1, count,
  comparison: { current, previous, difference: current - previous, change: null },
});

const commitments = {
  currentMonth: "2026-12",
  months: [{ month: "2026-12", total: 5000, charged: 4000 }],
  installments: [],
  subscriptions: [],
  fixed: [{ id: "r1", description: "Internet", nextChargeDate: "2026-12-28", monthlyAmount: 1000, classification: { kind: "fixed" } }],
  unlinkedCharges: [],
};

const summary = {
  summary: { income: 200000, expense: 130000 },
  savingsGoal: { goal: 1000, current: 500, percentage: 50, isAchieved: false },
  allBudgets: [{ categoryId: "c1", categoryName: "Moradia", budgetAmount: 100, spent: 50, percentage: 50, isOver: false }],
  fixedExpensesTotal: 10,
  installmentsTotal: 10,
};

type Reply = { status?: number; body?: unknown };
let replies: Record<string, () => Reply>;
const requested: string[] = [];

/** Endereços pedidos, sem a leitura do tutorial. */
const calls = (part = "") => requested.filter((url) => url.includes(part) && !url.includes("settings"));

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
});

beforeEach(() => {
  nav.query = "";
  nav.push.mockClear();
  requested.length = 0;
  vi.mocked(useSpacePermissions).mockReturnValue(permissions);
  replies = {
    "/api/settings": () => ({ body: { value: "true" } }),
    "/api/spending/month": () => ({ body: month() }),
    "level=category": () => ({
      body: { rows: [row("uncategorized", "Sem categoria", 90, 10, 3), row("c1", LONG_NAME, 80, 70)] },
    }),
    "level=merchant": () => ({ body: { rows: [row("Pão & Cia", "Pão & Cia", 80, 0, 2)] } }),
    "/api/commitments": () => ({ body: commitments }),
    "/api/summary": () => ({ body: summary }),
    "financial-score": () => ({ body: { score: 53, factors: {} } }),
    "installment-alerts": () => ({ body: { ending: [], starting: [] } }),
  };
  global.fetch = vi.fn((url: string) => {
    requested.push(url);
    const key = Object.keys(replies).find((part) => url.includes(part));
    const { status = 200, body } = key ? replies[key]() : { status: 404 };
    return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  }) as unknown as typeof fetch;
});

async function open() {
  const view = render(<Dashboard />);
  await waitFor(() => expect(screen.queryAllByRole("status")).toHaveLength(0));
  return view;
}

const line = (label: string) => screen.queryByText(label)?.closest("div");

describe("Visão do mês", () => {
  it("mostra gasto até hoje, renda, o que vence e o que fica livre", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("dezembro 2026");
    const resumo = screen.getByRole("region", { name: "Resumo do mês" });
    expect(resumo).toHaveTextContent("Gasto até hoje, 23 de dezembro");
    expect(resumo).toHaveTextContent("123.456,78");
    expect(line("Ainda vence até 31/12")).toHaveTextContent("1.000,00");
    // 200.000,00 − 123.456,78 − 1.000,00
    expect(line("Livre até o fim do mês")).toHaveTextContent("75.543,22");
  });

  it("faz cinco buscas no mês atual, sem repetir, e deixa o resto para quando abrir", async () => {
    await open();
    expect(calls()).toHaveLength(5);
    expect(new Set(calls()).size).toBe(5);
    fireEvent.click(screen.getByRole("button", { name: /Mais sobre o mês/ }));
    expect(await screen.findByRole("link", { name: /Moradia/ })).toHaveTextContent("50% do limite");
    expect(await screen.findByText("Saúde financeira: 53 de 100")).toBeInTheDocument();
    expect(screen.getByText("Meta de economia")).toBeInTheDocument();
    expect(screen.getByText("cartão de investimentos")).toBeInTheDocument();
    expect(calls()).toHaveLength(8);
  });

  it("leva categoria e estabelecimento para gastos e mostra a revisão por último", async () => {
    const { container } = await open();
    expect(screen.getByRole("link", { name: new RegExp(LONG_NAME) })).toHaveAttribute(
      "href", "/gastos?month=12&year=2026&categoryId=c1"
    );
    expect(screen.getByRole("link", { name: /Pão & Cia/ })).toHaveAttribute(
      "href", "/gastos?month=12&year=2026&merchant=P%C3%A3o+%26+Cia"
    );
    expect(screen.getByRole("link", { name: /Revisar 3 lançamentos/ }).getAttribute("href")).toContain(
      "/transactions?categoryId=uncategorized"
    );
    expect(screen.getByRole("link", { name: "Ver tudo" })).toHaveAttribute("href", "/compromissos");
    // A cor cadastrada aparece só na tela Categorias.
    expect(container.innerHTML).not.toMatch(/ABCDEF/i);
  });

  it("mostra três alertas e abre os demais", async () => {
    await open();
    const section = screen.getByRole("heading", { name: "Vale conferir" }).closest("section")!;
    expect(within(section).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(within(section).getByRole("button", { name: "Ver todos (4)" }));
    expect(within(section).getAllByRole("listitem")).toHaveLength(4);
    expect(within(section).getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("troca o mês pelo endereço e não deixa passar do atual", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(nav.push).toHaveBeenCalledWith("/dashboard?month=11&year=2026", { scroll: false });
  });

  it("em mês fechado usa o total e não busca compromissos", async () => {
    nav.query = "month=11&year=2026";
    replies["/api/spending/month"] = () => ({
      body: month({
        period: { month: 11, year: 2026, status: "closed" },
        comparison: { ...month().comparison, basis: "fullMonth", previousMonth: { month: 10, year: 2026, expense: 1 } },
      }),
    });
    await open();
    const resumo = screen.getByRole("region", { name: "Resumo do mês" });
    expect(resumo).toHaveTextContent("Gasto no mês");
    expect(resumo).toHaveTextContent("130.000,00");
    expect(line("Saldo do mês")).toHaveTextContent("70.000,00");
    expect(screen.queryByText("Ainda vence")).toBeNull();
    expect(calls()).toHaveLength(3);
  });
});

describe("permissões", () => {
  it("sem ver renda, esconde Entrou, Livre, meta e saúde financeira", async () => {
    vi.mocked(useSpacePermissions).mockReturnValue({
      ...permissions, canViewIncomes: false, canViewBudgets: false, canViewInvestments: false, canEditTransactions: false,
    });
    replies["/api/spending/month"] = () => ({
      body: month({ totals: { ...month().totals, income: null, balance: null } }),
    });
    await open();
    expect(screen.queryByText("Entrou no mês")).toBeNull();
    expect(screen.queryByText("Livre até o fim do mês")).toBeNull();
    expect(line("Ainda vence até 31/12")).toHaveTextContent("1.000,00");
    expect(screen.queryByRole("link", { name: "Adicionar" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Mais sobre o mês/ }));
    await screen.findByText("Nenhuma parcela começa ou termina neste mês");
    for (const hidden of ["Orçamentos", "Meta de economia", "Divisão da renda", "cartão de investimentos"]) {
      expect(screen.queryByText(hidden)).toBeNull();
    }
    expect(calls("financial-score")).toHaveLength(0);
  });
});

describe("estados", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("anuncia o carregamento", () => {
    global.fetch = vi.fn(() => new Promise(() => {})) as unknown as typeof fetch;
    render(<Dashboard />);
    expect(screen.getByText("Carregando o mês")).toBeInTheDocument();
  });

  it("falha do mês oferece nova tentativa", async () => {
    let broken = true;
    const answer = replies["/api/spending/month"];
    replies["/api/spending/month"] = () => (broken ? { status: 500 } : answer());
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar o mês");
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("region", { name: "Resumo do mês" })).toBeInTheDocument();
  });

  it("falha dos compromissos não derruba o resto nem inventa o valor livre", async () => {
    replies["/api/commitments"] = () => ({ status: 500 });
    await open();
    expect(line("Livre até o fim do mês")).toHaveTextContent("Indisponível");
    expect(screen.getByRole("alert")).toHaveTextContent("compromissos");
    expect(screen.getByRole("link", { name: /Pão & Cia/ })).toBeInTheDocument();
  });

  it("mês vazio mostra o próximo passo e mantém o que vence", async () => {
    replies["/api/spending/month"] = () => ({
      body: month({
        totals: { expense: 0, expenseToDate: 0, expenseScheduled: 0, income: 0, balance: 0 },
        comparison: { ...month().comparison, expense: { current: 0, previous: 0, difference: 0, change: null } },
        alerts: [],
      }),
    });
    await open();
    expect(screen.getByText("Nenhum lançamento em dezembro de 2026")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Importar extrato" })).toHaveAttribute("href", "/import");
    expect(screen.getByRole("link", { name: /Internet/ })).toBeInTheDocument();
    expect(screen.queryByText("Para onde foi")).toBeNull();
  });
});

describe("tutorial inicial", () => {
  it("abre para quem ainda não viu e grava ao fechar", async () => {
    replies["/api/settings"] = () => ({ body: { value: null } });
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "fechar tutorial" }));
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "fechar tutorial" })).toBeNull();
    expect(global.fetch).toHaveBeenCalledWith("/api/settings", expect.objectContaining({ method: "POST" }));
  });
});
