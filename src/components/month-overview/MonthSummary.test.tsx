import { buildExplore } from "@/lib/spending-views/explore";
import { getMonthBoundaries } from "@/lib/date-utils";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildSpendingLedger } from "@/lib/spending";
import { buildMonthOverview } from "@/lib/spending-views/month";
import { MonthSummary } from "./MonthSummary";
import { MonthCheck, MonthDetails } from "./MonthDetails";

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

const openCheck = () => fireEvent.click(screen.getByRole("button", { name: /Conferência do cálculo/ }));

describe("resumo do calendário", () => {
  it("abre as receitas líquidas sem estorno ou receita futura e compara o mesmo intervalo", () => {
    const data = overview(60);
    render(
      <>
        <MonthSummary overview={data} />
        <MonthDetails overview={data} />
        <MonthCheck overview={data} />
      </>
    );
    const summary = screen.getByRole("region", { name: "Resumo do mês" });
    expect(within(summary).getByRole("link", { name: /Sobra até hoje/ })).toHaveTextContent("148,00");
    expect(summary).not.toHaveTextContent("Receitas menos gastos");
    expect(summary).toHaveTextContent("Comparação até 23");
    expect(summary).not.toHaveTextContent(/Confirmado|Provisório/);
    expect(summary).not.toHaveTextContent("Livre");
    // Nota cinza, sem nada a fazer no topo: o detalhe fica na conferência.
    const bill = within(summary).getByRole("link", { name: /fatura/ });
    expect(bill).toHaveAttribute("href", "#ajustes-fatura");
    expect(bill).toHaveClass("text-muted-foreground");
    expect(summary).not.toHaveTextContent(/ciclo incerto|Ajuste de fatura:/);
    // A conferência começa recolhida e abre pelo link do resumo.
    expect(document.getElementById("ajustes-fatura")).toBeNull();
    const provisional = within(summary).getByRole("link", { name: /^Inclui R\$\s2,00 ainda não confirmados pelo banco\.$/ });
    expect(provisional).toHaveAttribute("href", "#gastos-provisorios");
    fireEvent.click(provisional);
    expect(screen.getByRole("button", { name: /Conferência do cálculo/ })).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("ajustes-fatura")).toHaveTextContent("Fatura sem detalhe");
    const pending = screen.getByRole("region", { name: "Gastos provisórios" });
    expect(pending).toHaveTextContent("Compra provisória");
    expect(pending).not.toHaveTextContent("Estorno da loja");
    expect(screen.getByRole("region", { name: "Gastos confirmados" })).toHaveTextContent("50,00");
    expect(screen.getByRole("region", { name: "Receitas menos gastos" })).toHaveTextContent(
      /R\$\s200,00 de receitas menos R\$\s52,00 de gasto/
    );
    expect(within(summary).getByRole("link", { name: /contas/ })).toHaveAttribute(
      "href",
      "/caixa?month=12&year=2026"
    );
    fireEvent.click(within(summary).getByRole("link", { name: /Receitas do período/ }));
    const incomes = screen.getByRole("region", { name: "Receitas do período" });
    expect(incomes).toHaveTextContent("Salário");
    expect(incomes).not.toHaveTextContent(/Estorno da loja|Outra renda/);
    expect(incomes).not.toHaveTextContent("Total de receitas");
    expect(document.querySelector('[href*="type=INCOME"]')).toBeNull();
    expect(screen.getByRole("region", { name: "Lançamentos futuros" })).toHaveTextContent("Outra renda");
  });

  it.each([60, 75])("explica a fatura de %i mesmo quando tudo foi desconsiderado", (payment) => {
    render(<MonthCheck overview={overview(payment)} />);
    openCheck();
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

it("divide o líquido até o mesmo dia sem duplicar parcelas fixas nem revelar renda", () => {
  const transactions = [
    { ...base, id: "1", description: "Loja", amount: -40.01, isInstallment: true, currentInstallment: 1 },
    { ...base, id: "2", description: "Estorno da loja", type: "INCOME", amount: 10.01 },
    { ...base, id: "3", description: "Curso", amount: -20, isFixed: true, isInstallment: true, currentInstallment: 2 },
    { ...base, id: "4", description: "Internet", amount: -50, isFixed: true },
    { ...base, id: "5", description: "Antes", amount: -15, date: new Date(2026, 10, 23, 12) },
    { ...base, id: "6", description: "Depois", amount: -10, date: new Date(2026, 10, 24, 12) },
    { ...base, id: "7", description: "Futuro", amount: -12, date: new Date(2026, 11, 24, 12) },
  ];
  const data = buildMonthOverview(
    { ...buildSpendingLedger({ transactions }), incomes: null, billEvents: null },
    [],
    { year: 2026, month: 12, now: new Date("2026-12-23T18:00:00Z"), scope: "own" }
  );
  expect(data.totals.income).toBeNull();
  expect(data.breakdown.map(part => [part.segment, part.current, part.difference])).toEqual([
    ["current", 30, 15], ["fixed", 50, 50], ["inheritedInstallments", 20, 20],
  ]);
  expect(data.breakdown.reduce((sum, part) => sum + part.current, 0)).toBe(data.totals.expense);
  render(<MonthDetails overview={data} />);
  expect(screen.queryByRole("button", { name: /Encargos/ })).toBeNull();
  const button = screen.getByRole("button", { name: /Compras novas/ });
  expect(button).toHaveTextContent(/30%.*30,00.*\+.*15,00/);
  fireEvent.click(button);
  const panel = screen.getByRole("dialog", { name: "Compras novas" });
  expect(panel).toHaveTextContent("40,01");
  expect(panel).toHaveTextContent("− R$10,01");
  expect(panel).not.toHaveTextContent(/Internet|Curso|Futuro/);
});

it("mantém os centavos e separa encargos do principal do mesmo lançamento", () => {
  const rollover = { ...base, id: "saldo", description: "Saldo anterior", amount: -66.03 };
  const ledger = buildSpendingLedger({
    transactions: [rollover],
    billPayments: [{
      billMonth: 11, billYear: 2026, origin: base.origin, totalBillAmount: 100,
      amountPaid: 40, amountCarried: 60, interestAmount: 6.03,
      paymentType: "PARTIAL", carryoverTransactionId: rollover.id,
    }],
  });
  const data = buildMonthOverview(ledger, [], { year: 2026, month: 12, now: new Date(2027, 0, 5) });
  expect(data.totals.expense).toBe(66.03);
  expect(data.breakdown.map(part => part.current)).toEqual([60, 6.03]);
  for (const part of data.breakdown) {
    const rows = data.details.expenses.filter(item => item.segment === part.segment);
    expect(rows.reduce((sum, item) => sum + Math.round(item.amount * 100), 0)).toBe(Math.round(part.current * 100));
  }
  render(<MonthDetails overview={data} />);
  fireEvent.click(screen.getByRole("button", { name: /Encargos/ }));
  const panel = screen.getByRole("dialog");
  expect(panel).toHaveTextContent(/Saldo anterior.*6,03/);
  expect(panel).not.toHaveTextContent("60,00");
});

it("foca o ajuste quando a seção chega depois da navegação pelo histórico", () => {
  history.replaceState(null, "", "#ajustes-fatura");
  try {
    render(<MonthCheck overview={overview(60)} />);
    expect(screen.getByRole("region", { name: "Ajustes de fatura" })).toHaveFocus();
  } finally {
    history.replaceState(null, "", location.pathname);
  }
});

it.each([60, 75])("confere a divisão e o histórico no mesmo corte com estorno e fatura de %i", (payment) => {
  const now = new Date("2026-12-23T18:00:00Z");
  const transactions = [
    { ...base, id: "compra", description: "Loja", origin: "Cartão", amount: -60 },
    { ...base, id: "pago", description: "Pagamento Fatura", origin: "Cartão", amount: -payment },
    { ...base, id: "fixa", description: "Internet", amount: -20.45, isFixed: true },
    { ...base, id: "estorno", description: "Estorno da loja", type: "INCOME", amount: 5.12 },
    { ...base, id: "futuro", description: "Curso", amount: -90, date: new Date(2026, 11, 24, 12) },
  ];
  const ledger = buildSpendingLedger({
    transactions, cardActivity: transactions,
    origins: [{ name: "Cartão", type: "CREDIT_CARD", billingCycleDay: 13 }],
  });
  const month = buildMonthOverview(ledger, [], { year: 2026, month: 12, now });
  const explore = buildExplore(ledger.expenses, {
    now, period: getMonthBoundaries(2026, 12), seriesMonths: 12, level: "category",
    filters: { categoryId: null, merchant: null, origins: [] }, billEvents: ledger.billEvents,
  });
  const cents = month.breakdown.reduce((sum, part) => sum + Math.round(part.current * 100), 0);
  expect(cents).toBe(payment * 100 + 2045 - 512);
  expect(month.totals.expense).toBe(cents / 100);
  expect(explore.total).toBe(month.totals.expense);
  expect(explore.comparison.current).toBe(month.totals.expense);
  expect(explore.series.at(-1)).toMatchObject({
    total: month.totals.expense, hasAdjustment: true, hasUndetailedBills: payment > 60,
  });
  render(<><MonthSummary overview={month} /><MonthDetails overview={month} /></>);
  expect(screen.getByText("Divisão do gasto")).toBeVisible();
  const note = screen.getByRole("link", {
    name: payment > 60 ? /^Inclui R\$\s15,00 estimados de fatura sem detalhe\.$/ : "O pagamento da fatura não entra de novo no gasto.",
  });
  expect(note).toHaveClass("text-muted-foreground");
  expect(note).not.toHaveClass("text-warning");
});

it("mostra o nome limpo, a descrição do banco na conferência e só espera o banco na compra provisória", () => {
  const unnamed = "Compra a Vista sem Juros MasterCard";
  const transactions = [
    { ...base, id: "a", description: unnamed, amount: -30, pluggyLinks: [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }] },
    { ...base, id: "b", description: unnamed, amount: -20, date: new Date(2026, 11, 11, 12) },
    { ...base, id: "c", description: "PAYPAL *LOJA X LOS ANGELES USA", amount: -10, date: new Date(2026, 11, 12, 12) },
  ];
  const data = buildMonthOverview(buildSpendingLedger({ transactions }), [], {
    year: 2026, month: 12, now: new Date("2026-12-23T18:00:00Z"),
  });
  render(<MonthCheck overview={data} />);
  openCheck();
  const pending = screen.getByRole("region", { name: "Gastos provisórios" });
  expect(pending).toHaveTextContent("Compra no cartão sem nome");
  expect(pending).toHaveTextContent("Provisório, nome aguardando o banco");
  const confirmed = screen.getByRole("region", { name: "Gastos confirmados" });
  expect(confirmed).toHaveTextContent(/Compra no cartão sem nome.*Compra a Vista sem Juros MasterCard/);
  expect(confirmed).not.toHaveTextContent("aguardando o banco");
  expect(confirmed).toHaveTextContent(/Loja X.*PAYPAL \*LOJA X LOS ANGELES USA/);
});

it.each([
  [75, "A comparação com novembro usa uma parte estimada da fatura daquele mês."],
  [50, "Em novembro, o pagamento da fatura também não entra de novo no gasto, porque as compras já contam."],
])("leva o aviso da fatura de novembro, de %i, para a conferência", (payment, sentence) => {
  const card = "Cartão Exemplo";
  const november = new Date(2026, 10, 20, 12);
  const transactions = [
    { ...base, id: "n1", description: "Loja", amount: -60, origin: card, date: new Date(2026, 9, 20, 12) },
    { ...base, id: "n2", description: "Pagamento Fatura", amount: -payment, origin: card, date: november },
    { ...base, id: "d1", description: "Mercado", amount: -30 },
  ];
  const data = buildMonthOverview(
    buildSpendingLedger({ transactions, cardActivity: transactions, origins: [{ name: card, type: "CREDIT_CARD", billingCycleDay: 13 }] }),
    [],
    { year: 2026, month: 12, now: new Date("2026-12-23T18:00:00Z") }
  );
  expect(data.cycleUncertain?.previous).toBe(true);
  render(<><MonthSummary overview={data} /><MonthCheck overview={data} /></>);
  expect(screen.getByRole("region", { name: "Resumo do mês" })).not.toHaveTextContent(/ciclo incerto|fatura/i);
  openCheck();
  expect(screen.getByRole("region", { name: "Comparação com novembro" })).toHaveTextContent(sentence);
});
