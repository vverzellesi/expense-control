import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildSpendingLedger } from "@/lib/spending";
import { buildMonthOverview } from "@/lib/spending-views/month";
import { MonthSummary } from "./MonthSummary";
import { MonthDetails } from "./MonthDetails";

vi.mock("@/components/common", async (original) => ({
  ...(await original<typeof import("@/components/common")>()),
  CumulativeLineChart: ({ previous }: { previous?: { values: number[] } }) => (
    <div>Comparação até {previous?.values.length}</div>
  ),
}));

const base = {
  origin: "Conta PF",
  categoryId: null,
  date: new Date(2026, 11, 10, 12),
  type: "EXPENSE",
};
function overview(payment: number) {
  const card = "Cartão A & B";
  const transactions = [
    { ...base, id: "1", description: "Salário", type: "INCOME", amount: 200 },
    { ...base, id: "2", description: "Estorno da loja", type: "INCOME", amount: 10 },
    { ...base, id: "3", description: "Loja", amount: -60, origin: card },
    {
      ...base,
      id: "4",
      description: "Compra provisória",
      amount: -2,
      pluggyLinks: [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }],
    },
    { ...base, id: "5", description: "Pagamento Fatura", amount: -payment, origin: card },
    { ...base, id: "6", description: "Outra renda", amount: 85, type: "INCOME", date: new Date(2026, 11, 26, 12) },
    { ...base, id: "7", description: "Anterior", amount: -40, date: new Date(2026, 10, 12, 12) },
  ];
  return buildMonthOverview(
    buildSpendingLedger({
      transactions,
      cardActivity: transactions,
      origins: [{ name: card, type: "CREDIT_CARD", billingCycleDay: 13 }],
    }),
    [],
    { year: 2026, month: 12, now: new Date("2026-12-23T18:00:00Z") }
  );
}

describe("resumo do calendário", () => {
  it("abre as receitas líquidas sem estorno ou receita futura e compara o mesmo intervalo", () => {
    const data = overview(60);
    render(
      <>
        <MonthSummary overview={data} />
        <MonthDetails overview={data} />
      </>
    );
    const summary = screen.getByRole("region", { name: "Resumo do mês" });
    expect(summary).toHaveTextContent("Receitas menos gastos");
    expect(summary).toHaveTextContent("148,00");
    expect(summary).toHaveTextContent("Comparação até 23");
    expect(summary).toHaveTextContent(/Confirmado.*50,00.*Provisório.*2,00/);
    expect(summary).not.toHaveTextContent("Livre");
    expect(within(summary).getByRole("link", { name: /Ajuste de fatura/ })).toHaveAttribute("href", "#ajustes-fatura");
    expect(document.getElementById("ajustes-fatura")).toHaveTextContent("Fatura sem detalhe");
    const provisional = within(summary).getByRole("link", { name: /Provisório/ });
    expect(provisional).toHaveAttribute("href", "#gastos-provisorios");
    const pending = screen.getByRole("region", { name: "Gastos provisórios" });
    expect(pending).toHaveTextContent("Compra provisória");
    expect(pending).not.toHaveTextContent("Estorno da loja");
    expect(within(summary).getByRole("link", { name: /contas/ })).toHaveAttribute(
      "href",
      "/caixa?month=12&year=2026"
    );
    fireEvent.click(within(summary).getByRole("link", { name: /Receitas do período/ }));
    const incomes = screen.getByRole("region", { name: "Receitas do período" });
    expect(incomes).toHaveTextContent("Salário");
    expect(incomes).not.toHaveTextContent(/Estorno da loja|Outra renda/);
    expect(document.querySelector('[href*="type=INCOME"]')).toBeNull();
    expect(screen.getByText("Outra renda")).toBeInTheDocument();
  });

  it.each([60, 75])("explica a fatura de %i mesmo quando tudo foi desconsiderado", (payment) => {
    render(<MonthDetails overview={overview(payment)} />);
    const info = screen.getByRole("region", { name: "Ajustes de fatura" });
    expect(info).toHaveTextContent(/Desconsiderado.*60,00/);
    expect(info).toHaveTextContent(payment === 60 ? /Fatura sem detalhe.*0,00/ : /Fatura sem detalhe.*15,00/);
    expect(info).toHaveTextContent(/Ciclo histórico incerto/);
    expect(within(info).getByRole("link")).toHaveAttribute(
      "href",
      "/bills?month=12&year=2026&origin=Cart%C3%A3o%20A%20%26%20B"
    );
  });
});

it("foca o ajuste quando a seção chega depois da navegação pelo histórico", () => {
  history.replaceState(null, "", "#ajustes-fatura");
  try {
    render(<MonthDetails overview={overview(60)} />);
    expect(screen.getByRole("region", { name: "Ajustes de fatura" })).toHaveFocus();
  } finally {
    history.replaceState(null, "", location.pathname);
  }
});
