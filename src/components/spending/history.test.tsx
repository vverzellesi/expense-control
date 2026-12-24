import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { buildExplore, type ExploreOptions } from "@/lib/spending-views/explore";
import { AnnualEvolutionTab } from "@/components/reports/AnnualEvolutionTab";
import { SpendingHero } from "./SpendingHero";
import { loadExplore } from "./explore-data";

vi.mock("@/components/Charts/AnnualComparisonChart", () => ({ AnnualComparisonChart: () => null }));

vi.mock("@/components/Charts/MonthlyBarChart", () => ({ MonthlyBarChart: () => null }));
afterEach(() => { vi.unstubAllGlobals(); });

const options: ExploreOptions = {
  period: [new Date(2024, 1, 1), new Date(2024, 1, 29)],
  now: new Date(2024, 1, 15),
  level: "category",
  seriesMonths: 3,
  filters: { origins: [], categoryId: null, merchant: null },
  billEvents: [
    {
      origin: "Exemplo",
      billYear: 2024,
      billMonth: 1,
      date: new Date(2024, 0, 18),
      status: "detailed",
      billTotal: 90,
      itemizedTotal: 90,
      ignoredAmount: 90,
      undetailedAmount: 0,
      interestAmount: 0,
    },
    {
      origin: "Exemplo",
      billYear: 2024,
      billMonth: 2,
      date: new Date(2024, 1, 12),
      status: "partial",
      billTotal: 90,
      itemizedTotal: 50,
      ignoredAmount: 50,
      undetailedAmount: 40,
      interestAmount: 0,
    },
  ],
};

it("limita os sinais ao período visível e não atribui eventos sem vínculo", () => {
  const none = { hasAdjustment: false, hasUndetailedBills: false };
  expect(buildExplore([], options).series).toMatchObject([
    none,
    { hasAdjustment: true, hasUndetailedBills: false },
    { hasAdjustment: true, hasUndetailedBills: true },
  ]);
  for (const change of [
    { billEvents: null },
    { filters: { ...options.filters, merchant: "Loja" } },
    { filters: { ...options.filters, categoryId: "uncategorized" } },
  ]) {
    expect(buildExplore([], { ...options, ...change }).series).toMatchObject([none, none, none]);
  }
  expect(buildExplore([], { ...options, now: new Date(2024, 1, 5) }).series.at(-1)).toMatchObject(none);
});

it("distingue o ano anterior no comparativo e abre o mês correspondente", async () => {
  const data = {
    totals: { income: 0, expense: 0, prevIncome: 0, prevExpense: 0 },
    months: [
      {
        month: 3,
        monthLabel: "Mar",
        income: 0,
        expense: 0,
        prevIncome: 0,
        prevExpense: 0,
        prevHasUndetailedBills: true,
        hasAdjustment: true,
      },
    ],
  };
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => data }));
  render(<AnnualEvolutionTab filterYear="2024" />);
  const mark = await screen.findByRole("button", { name: /março de 2023.*estimada/i });
  fireEvent.click(mark);
  expect(screen.getByRole("link", { name: /Visão do mês/ })).toHaveAttribute(
    "href",
    "/dashboard?month=3&year=2023#ajustes-fatura",
  );
  expect(screen.getByRole("button", { name: /março de 2024.*duas vezes/i })).toHaveClass("text-muted-foreground");
});

it("resume os ajustes numa linha abaixo das barras e abre os meses sob pedido", async () => {
  const period = { month: 2, year: 2024 };
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => buildExplore([], options) }));
  const data = await loadExplore(
    { period, span: "month", groupBy: "category", categoryId: null, merchant: null, transactionId: null },
    period,
  );
  const select = vi.fn();
  render(<SpendingHero data={data} size="hero" facts={[]} barsLabel="Histórico" onSelectMonth={select} />);
  // Nenhum ícone por barra: só a linha.
  expect(screen.queryByRole("button", { name: /fatura de/i })).toBeNull();
  expect(screen.getByText("2 meses têm ajuste de fatura, 1 com parte estimada")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "ver os ajustes de fatura" }));
  const links = screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);
  expect(links).toEqual([
    ["Janeiro de 2024", "/dashboard?month=1&year=2024#ajustes-fatura"],
    ["Fevereiro de 2024Com parte estimada", "/dashboard?month=2&year=2024#ajustes-fatura"],
  ]);
  expect(select).not.toHaveBeenCalled();
});

it("localiza dezembro do ano anterior na série da Visão geral", async () => {
  const { OverviewTab } = await import("@/components/reports/OverviewTab");
  const data = {
    summary: { income: 0, expense: 0, balance: 0 },
    categoryBreakdown: [],
    monthlyData: [
      { month: "dez.", year: 2023, hasUndetailedBills: true },
      { month: "jan.", year: 2024, hasAdjustment: false, hasUndetailedBills: false },
    ],
  };
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => data }));
  render(<OverviewTab filterYear="2024" filterMonth="1" />);
  fireEvent.mouseEnter(await screen.findByRole("button", { name: /dezembro de 2023.*estimada/i }));
  expect(screen.getByRole("link", { name: /Visão do mês/ })).toHaveAttribute(
    "href",
    "/dashboard?month=12&year=2023#ajustes-fatura",
  );
  expect(screen.queryByRole("button", { name: /janeiro/i })).toBeNull();
});
