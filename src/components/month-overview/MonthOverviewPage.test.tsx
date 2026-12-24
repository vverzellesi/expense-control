import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildSpendingLedger } from "@/lib/spending";
import { buildMonthOverview } from "@/lib/spending-views/month";
import { MonthOverviewPage } from "./MonthOverviewPage";

vi.mock("@/components/common", async (original) => ({
  ...(await original<typeof import("@/components/common")>()),
  CumulativeLineChart: () => <div>Gráfico</div>,
}));
const now = new Date("2026-12-24T02:35:00Z");
const tx = {
  id: "p",
  description: "Parcela",
  amount: -12,
  date: new Date(2026, 11, 24, 12),
  type: "EXPENSE",
  origin: "Conta PJ",
  categoryId: null,
  isInstallment: true,
  currentInstallment: 2,
};

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("mantém o fim do mês e os lançamentos futuros em mês sem gasto realizado e só usa leituras", async () => {
  const data = buildMonthOverview(buildSpendingLedger({ transactions: [tx] }), [], { month: 12, year: 2026, now });
  const mock = vi.fn(async (url: string, options?: RequestInit) => {
    expect(options?.method ?? "GET").toBe("GET");
    const json = url.startsWith("/api/spending/month")
      ? data
      : url.startsWith("/api/bills/statements")
        ? { cards: [], origin: null, statement: null, reason: "no_cards", shared: false }
        : url.startsWith("/api/insights/installment-alerts")
        ? { starting: [], ending: [] }
        : url.startsWith("/api/insights/financial-score")
          ? { score: 50, factors: {} }
          : url.startsWith("/api/investments")
            ? { byCategory: [] }
            : {
                currentMonth: "2026-12",
                months: [],
                installments: [],
                subscriptions: [],
                fixed: [],
                unlinkedCharges: [],
                forecast: {},
              };
    return { ok: true, json: async () => json };
  });
  vi.stubGlobal("fetch", mock);
  render(<MonthOverviewPage />);
  expect(await screen.findByRole("heading", { name: "Visão do mês" })).toBeInTheDocument();
  expect(screen.getByText(/01 a 23 de dezembro/)).toBeInTheDocument();
  expect(await screen.findByText("Nenhum cartão cadastrado.")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Até o fim do mês" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Conferência do cálculo/ }));
  expect(screen.getByRole("region", { name: "Lançamentos futuros" })).toHaveTextContent("Parcela");
  fireEvent.click(screen.getByText("Mais sobre o mês"));
  await waitFor(() => expect(screen.getByText("Meta de economia")).toBeInTheDocument());
  expect(mock.mock.calls.map(([url]) => url)).not.toContainEqual(expect.stringMatching(/^\/api\/summary/));
});
