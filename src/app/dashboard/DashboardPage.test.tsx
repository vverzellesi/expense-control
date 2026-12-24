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
    totals: { expense: 123456.78, expenseToDate: 123456.78, expenseScheduled: 6543.22, income: 200000, balance: 76543.22 },
    breakdown: [],
    details: { expenses: [], incomes: [], futureExpenses: [], futureIncomes: [] },
    asOf: "2026-12-23T20:00:00Z",
    scope: "personal",
    categories: [row("uncategorized", "Sem categoria", 90, 10, 3), row("c1", LONG_NAME, 80, 70)],
    merchants: [row("Pão & Cia", "Pão & Cia", 80, 0, 2)],
    extras: {
      savingsGoal: 1000,
      budgets: [{ categoryId: "c1", categoryName: "Moradia", budgetAmount: 100, spent: 50 }],
    },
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
  key, name, label: name, color: "#ABCDEF", total: current, share: 1, count,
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

const statement = (overrides: Record<string, unknown>) => ({
  source: "bank", status: "open", startDate: null, closingDate: null, dueDate: "2026-12-10", updatedAt: null,
  totalCents: 0, paidCents: null, paidDate: null, balanceCents: null, differenceCents: null, items: [], excluded: [],
  ...overrides,
});
const CARD = "Cartão Azul";
/** A fatura de dezembro já foi paga: vale a de janeiro, do mesmo cartão. */
const paidDecember = { cards: [CARD], origin: CARD, shared: false, reason: null,
  statement: statement({ status: "paid", dueDate: "2026-12-10", totalCents: 90000 }) };
const openJanuary = { ...paidDecember,
  statement: statement({ status: "open", closingDate: "2027-01-03", dueDate: "2027-01-10", totalCents: 123400 }) };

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
    "/api/commitments": () => ({ body: commitments }),
    "statements?month=12&year=2026": () => ({ body: paidDecember }),
    "statements?month=1&year=2027&origin=Cart%C3%A3o%20Azul": () => ({ body: openJanuary }),
    "financial-score": () => ({ body: { score: 53, factors: {} } }),
    "installment-alerts": () => ({ body: { ending: [], starting: [] } }),
    // Sem categoria: 3 no mês, 1 ainda provisória e sem nome. O menu conta 2.
    "excludePendingUnnamed=true": () => ({ body: { count: 2 } }),
    "/api/transactions/count": () => ({ body: { count: 3 } }),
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

describe("Visão do mês", () => {
  it("mostra gasto até hoje, renda e sobra uma vez, sem abater a previsão", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Visão do mês");
    expect(screen.getByText(/01 a 23 de dezembro de 2026/)).toBeInTheDocument();
    const resumo = screen.getByRole("region", { name: "Resumo do mês" });
    expect(resumo).toHaveTextContent("Gasto registrado até hoje");
    expect(resumo).toHaveTextContent("123.456,78");
    expect(within(resumo).getByRole("link", { name: /Receitas do período/ })).toHaveTextContent("200.000,00");
    expect(within(resumo).getByRole("link", { name: /Sobra até hoje/ })).toHaveTextContent("76.543,22");
    expect(screen.getAllByText(/76\.543/)).toHaveLength(1);
    expect(screen.queryByText("Pessoal")).toBeNull();
    expect(screen.getByRole("link", { name: /Internet/ })).toHaveTextContent("1.000,00");
  });

  it("mostra até o fim do mês a fatura em uso, o que vence e a estimativa com a conta", async () => {
    await open();
    const block = screen.getByRole("region", { name: "Até o fim do mês" });
    const bill = within(block).getByRole("link", { name: /Fatura Cartão Azul/ });
    expect(bill).toHaveTextContent(/1\.234,00.*Até agora · fecha em 03\/01 · vence em 10\/01/);
    expect(bill).toHaveAttribute("href", "/bills?month=1&year=2027&origin=Cart%C3%A3o%20Azul");
    expect(calls("/api/bills/statements")).toEqual([
      "/api/bills/statements?month=12&year=2026",
      "/api/bills/statements?month=1&year=2027&origin=Cart%C3%A3o%20Azul",
    ]);
    const due = within(block).getByRole("link", { name: /Ainda vence no mês/ });
    expect(due).toHaveAttribute("href", "/compromissos");
    expect(due).toHaveTextContent(/1\.000,00.*Internet, 28\/12/);
    // 123.456,78 até hoje + 6.543,22 já lançados + 1.000,00 previstos.
    const estimate = within(block).getByRole("link", { name: /Mínimo até 31\/12/ });
    expect(estimate).toHaveTextContent(/131\.000,00/);
    expect(estimate).toHaveTextContent(/123\.456,78 até hoje \+ R\$\s6\.543,22 já lançados \+ R\$\s1\.000,00 de compromissos/);
    expect(estimate).toHaveTextContent(/Compras novas não entram\.$/);
    expect(block).not.toHaveTextContent(/estimado/i);
  });

  it("deixa em cinza o que vai vencer e em laranja só o que passou da data sem lançamento", async () => {
    const fixed = (id: string, description: string, nextChargeDate: string) =>
      ({ id, description, nextChargeDate, monthlyAmount: 100, classification: { kind: "subscription" } });
    replies["/api/commitments"] = () => ({
      body: { ...commitments, fixed: [], subscriptions: [fixed("s1", "Streaming", "2026-12-24"), fixed("s2", "Academia", "2026-12-10")] },
    });
    await open();
    const due = screen.getByRole("link", { name: /Ainda vence no mês/ });
    expect(due).toHaveTextContent("Streaming, 24/12, vence amanhã.");
    expect(within(due).getByText(/vence amanhã/)).not.toHaveClass("text-warning");
    expect(within(due).getByText("1 compromisso passou da data sem lançamento.")).toHaveClass("text-warning");
  });

  it("usa a fatura do mês enquanto ela não vence", async () => {
    replies["statements?month=12&year=2026"] = () => ({
      body: { ...paidDecember, statement: statement({ status: "closed", dueDate: "2026-12-28", totalCents: 50000 }) },
    });
    await open();
    expect(screen.getByRole("link", { name: /Fatura Cartão Azul/ })).toHaveTextContent(/500,00.*Fechada · vence em 28\/12/);
    expect(calls("/api/bills/statements")).toHaveLength(1);
  });

  it("busca o mês uma vez e deixa os demais indicadores para quando abrir", async () => {
    await open();
    // Mês, compromissos, fatura e as duas contagens de "Sem categoria".
    expect(calls()).toHaveLength(6);
    expect(new Set(calls()).size).toBe(6);
    fireEvent.click(screen.getByRole("button", { name: /Mais sobre o mês/ }));
    expect(await screen.findByRole("link", { name: /Moradia/ })).toHaveTextContent("50% do limite");
    expect(await screen.findByText("Saúde financeira: 53 de 100")).toBeInTheDocument();
    expect(screen.getByText("Meta de economia")).toBeInTheDocument();
    expect(screen.getByText("cartão de investimentos")).toBeInTheDocument();
    expect(calls()).toHaveLength(8);
    expect(calls("/api/summary")).toHaveLength(0);
  });

  it("leva categoria e estabelecimento para gastos e mostra a revisão por último", async () => {
    const { container } = await open();
    expect(screen.getByRole("link", { name: new RegExp(LONG_NAME) })).toHaveAttribute(
      "href", "/gastos?month=12&year=2026&categoryId=c1"
    );
    expect(screen.getByRole("link", { name: /Pão & Cia/ })).toHaveAttribute(
      "href", "/gastos?month=12&year=2026&merchant=P%C3%A3o+%26+Cia"
    );
    // A mesma contagem do menu: o que ainda espera o nome do banco fica à parte, em cinza.
    const review = screen.getByRole("link", { name: /Revisar 2 lançamentos · 1 aguardando o banco/ });
    expect(review.getAttribute("href")).toContain("/transactions?categoryId=uncategorized");
    expect(within(review).getByText(/1 aguardando o banco/).closest(".text-muted-foreground")).not.toBeNull();
    // A cor cadastrada aparece só na tela Categorias.
    expect(container.innerHTML).not.toMatch(/ABCDEF/i);
  });

  it("mostra o nome do servidor nos estabelecimentos e filtra pela chave", async () => {
    const key = "emporio exemplo campinas";
    replies["/api/spending/month"] = () => ({ body: month({ merchants: [{ ...row(key, key, 80, 0), label: "Emporio Exemplo" }] }) });
    await open();
    const link = screen.getByRole("link", { name: /Emporio Exemplo/ });
    expect(link).toHaveAttribute("href", "/gastos?month=12&year=2026&merchant=emporio+exemplo+campinas");
    expect(link).not.toHaveTextContent(/campinas/i);
  });

  it("mostra as seis maiores categorias, mantém Sem categoria e abre as demais", async () => {
    const many = Array.from({ length: 8 }, (_, index) => row("c" + index, "Categoria " + index, 80 - index, 0));
    replies["/api/spending/month"] = () => ({ body: month({ categories: [row("uncategorized", "Sem categoria", 90, 0, 2), ...many] }) });
    await open();
    const section = screen.getByRole("heading", { name: "Para onde foi" }).closest("section")!;
    const names = () => within(section).getAllByRole("link").map((link) => link.textContent);
    expect(names()).toHaveLength(7);
    expect(names().at(-1)).toMatch(/Sem categoria/);
    expect(names().join()).not.toMatch(/Categoria 6/);
    fireEvent.click(within(section).getByRole("button", { name: "Ver todas (9)" }));
    expect(names()).toHaveLength(9);
    expect(within(section).getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("separa pessoal e empresa sem mudar o total", async () => {
    replies["/api/spending/month"] = () => ({
      body: month({ categories: [row("emp", "Empresa", 23456.78, 0), row("c1", "Moradia", 100000, 0)] }),
    });
    await open();
    const resumo = screen.getByRole("region", { name: "Resumo do mês" });
    expect(resumo).toHaveTextContent("123.456,78");
    expect(resumo).toHaveTextContent(/Pessoal R\$\s?100\.000,00 · Empresa R\$\s?23\.456,78/);
  });

  it("mostra três alertas e abre os demais", async () => {
    await open();
    const section = screen.getByRole("heading", { name: "Vale conferir" }).closest("section")!;
    expect(within(section).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(within(section).getByRole("button", { name: "Ver todos (4)" }));
    expect(within(section).getAllByRole("listitem")).toHaveLength(4);
    expect(within(section).getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  });

  it("põe a possível duplicidade de compromisso em Vale conferir, pela ordem do impacto", async () => {
    replies["/api/commitments"] = () => ({
      body: {
        ...commitments,
        forecast: {
          asOf: "2026-12-23", minimum: 0, maximum: 35, cashBills: [],
          reviews: [{ recurringId: "r1", recordedDate: "2026-12-05", recordedAmount: 35, method: "boleto", amount: 35, reason: "Coincidem." }],
        },
      },
    });
    await open();
    const section = screen.getByRole("heading", { name: "Vale conferir" }).closest("section")!;
    const rows = within(section).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent(/Internet.*Pode ser o boleto de R\$\s35,00 de 05\/12, já no gasto.*35,00.*talvez já pago/);
    expect(within(rows[1]).getByRole("link")).toHaveAttribute("href", "/compromissos");
    expect(screen.queryByText(/possível duplicidade/)).toBeNull();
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
        totals: { ...month().totals, expense: 130000, expenseToDate: 130000, expenseScheduled: 0, balance: 70000 },
        comparison: { ...month().comparison, basis: "fullMonth", throughDay: 30, previousMonth: { month: 10, year: 2026, expense: 1 } },
      }),
    });
    await open();
    const resumo = screen.getByRole("region", { name: "Resumo do mês" });
    expect(resumo).toHaveTextContent("Gasto registrado no mês");
    expect(resumo).toHaveTextContent("130.000,00");
    expect(within(resumo).getByRole("link", { name: /Sobra do mês/ })).toHaveTextContent("70.000,00");
    expect(screen.queryByText("Até o fim do mês")).toBeNull();
    expect(calls().filter((url) => !url.includes("/api/transactions/count"))).toHaveLength(1);
  });

  it("diz quando faltou, com o valor sem sinal", async () => {
    replies["/api/spending/month"] = () => ({ body: month({ totals: { ...month().totals, balance: -12.5 } }) });
    await open();
    const resumo = screen.getByRole("region", { name: "Resumo do mês" });
    expect(within(resumo).getByRole("link", { name: /Faltou até hoje/ })).toHaveTextContent(/R\$\s?12,50/);
    expect(resumo).not.toHaveTextContent("−");
  });
});

describe("permissões", () => {
  it("sem ver renda, esconde receitas, resultado, meta e saúde financeira", async () => {
    vi.mocked(useSpacePermissions).mockReturnValue({
      ...permissions, canViewIncomes: false, canViewBudgets: false, canViewInvestments: false, canEditTransactions: false,
    });
    replies["/api/spending/month"] = () => ({
      body: month({
        scope: "own", totals: { ...month().totals, income: null, balance: null },
        details: { ...month().details, incomes: null, futureIncomes: null },
      }),
    });
    await open();
    expect(screen.queryByText("Receitas do período")).toBeNull();
    expect(screen.queryByText("Receitas menos gastos")).toBeNull();
    expect(screen.getByRole("link", { name: /Internet/ })).toHaveTextContent("1.000,00");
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

  it("falha dos compromissos preserva o resultado registrado", async () => {
    replies["/api/commitments"] = () => ({ status: 500 });
    await open();
    expect(screen.getByRole("link", { name: /Sobra até hoje/ })).toHaveTextContent("76.543,22");
    expect(screen.getByRole("alert")).toHaveTextContent("Ainda vence no mês");
    expect(screen.queryByText(/Mínimo até/)).toBeNull();
    expect(screen.getByRole("link", { name: /Fatura Cartão Azul/ })).toBeInTheDocument();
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
