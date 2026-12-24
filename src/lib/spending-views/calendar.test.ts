import { describe, expect, it } from "vitest";
import { buildSpendingLedger, type SpendingTransaction } from "@/lib/spending";
import { getMonthBoundaries } from "@/lib/date-utils";
import { buildMonthOverview } from "./month";
import { buildExplore } from "./explore";

const now = new Date("2026-12-24T02:59:59Z");
const pending = [{ sourceStatus: "PENDING", disposition: "created", creditKind: null }];
function row(
  id: string,
  day: number,
  amount: number,
  changes: Partial<SpendingTransaction> = {}
): SpendingTransaction {
  return {
    id,
    description: id,
    type: amount > 0 ? "INCOME" : "EXPENSE",
    origin: "Conta PF",
    categoryId: null,
    amount,
    date: new Date(2026, 11, day, 12),
    ...changes,
  };
}

describe("calendário de lançamentos", () => {
  const ledger = buildSpendingLedger({
    transactions: [
      row("Compra", 23, -40.01),
      row("Estorno da compra", 22, 10.02),
      row("Salário", 23, 200.03),
      row("Receita futura", 24, 399.99),
      row("Compra provisória", 20, -0.12, { pluggyLinks: pending }),
      row("Parcela futura", 24, -0.13, { isInstallment: true, currentInstallment: 2 }),
      row("Compra anterior", -7, -19.99),
      row("Depois do corte anterior", -6, -50),
    ],
  });
  const month = buildMonthOverview(ledger, [], { year: 2026, month: 12, now });

  it("inclui provisórios uma vez e usa o dia civil de São Paulo para todas as linhas", () => {
    expect(month.totals).toMatchObject({
      expense: 30.11,
      expenseToDate: 30.11,
      income: 200.03,
      balance: 169.92,
      expenseScheduled: 0.13,
      incomeScheduled: 399.99,
      expenseConfirmed: 29.99,
      expensePending: 0.12,
    });
    expect(month.details.incomes?.map((item) => item.id)).toEqual(["Salário"]);
    expect(month.details.expenses).toContainEqual(expect.objectContaining({ amount: -10.02, kind: "refund" }));
    expect(month.details.expenses).toContainEqual(expect.objectContaining({ amount: 0.12, pending: true }));
    expect(month.details.futureExpenses[0]).toMatchObject({ id: "Parcela futura", installmentNumber: 2 });
    expect(month.details.futureIncomes?.[0].id).toBe("Receita futura");
    expect(month.daily.at(-1)).toEqual({ day: 23, current: 30.11, previous: 19.99 });
    expect(month.comparison.expense.difference).toBe(10.12);
    expect(month.alerts.find((a) => a.type === "uncategorized")?.impact).toBe(30.11);
  });

  it.each(["transaction", "category", "origin", "merchant"] as const)(
    "fecha Explorar por %s com o mês",
    (level) => {
      const data = buildExplore(ledger.expenses, {
        period: getMonthBoundaries(2026, 12),
        level,
        now,
        seriesMonths: 2,
        filters: { categoryId: null, merchant: null, origins: [] },
      });
      expect(data).toMatchObject({ total: 30.11, confirmed: 29.99, pending: 0.12, scheduled: 0.13, count: 2 });
      expect(data.comparison).toEqual(month.comparison.expense);
      if (level === "category") expect(month.categories).toEqual(data.rows);
      // label é só o nome de exibição: o resto da linha é o mesmo de Explorar gastos.
      if (level === "merchant") expect(month.merchants.map(({ label: _label, ...row }) => row)).toEqual(data.rows);
      expect(data.series.at(-1)?.total).toBe(30.11);
      expect(data.rows.reduce((sum, item) => sum + Math.round(item.total * 100), 0)).toBe(3011);
      expect(JSON.stringify(data.rows)).not.toContain("Parcela futura");
    }
  );

  it("oculta renda em todos os recortes e não serializa vínculos", () => {
    const limited = buildMonthOverview({ ...ledger, incomes: null, billEvents: null }, [], {
      year: 2026,
      month: 12,
      now,
    });
    expect(limited.totals).toMatchObject({ income: null, balance: null, incomeScheduled: null });
    expect(limited.details).toMatchObject({ incomes: null, futureIncomes: null });
    expect(JSON.stringify(limited)).not.toMatch(/Salário|Receita futura|pluggyLinks|sourceStatus/);
  });

  it("exclui estorno e fatura futuros dos ajustes realizados", () => {
    const future = buildSpendingLedger({
      transactions: [row("Estorno loja", 25, 10), row("Pagamento Fatura", 26, -50)],
    });
    const result = buildMonthOverview(future, [], { year: 2026, month: 12, now });
    expect(result.refunds.count).toBe(0);
    expect(result.billEvidence?.bills).toEqual([]);
    expect(result.totals.expenseScheduled).toBe(40);
    expect(result.alerts).toEqual([]);
  });
});

it("separa juros da parte sem detalhe e conserva o valor líquido no detalhe da compra", () => {
  const rollover = row("Saldo anterior", 10, -66);
  const input = buildSpendingLedger({
    transactions: [rollover],
    billPayments: [
      {
        billMonth: 11,
        billYear: 2026,
        origin: "Cartão",
        totalBillAmount: 100,
        amountPaid: 40,
        amountCarried: 60,
        interestAmount: 6,
        paymentType: "PARTIAL",
        carryoverTransactionId: rollover.id,
      },
    ],
  });
  const view = buildMonthOverview(input, [], { year: 2026, month: 12, now });
  expect(view.totals.expense).toBe(66);
  expect(view.billEvidence?.undetailedTotal).toBe(60);
  expect(view.details.expenses.map((item) => [item.kind, item.amount])).toEqual([
    ["expense", 60],
    ["interest", 6],
  ]);
  const result = buildExplore(input.expenses, {
    period: getMonthBoundaries(2026, 12),
    level: "transaction",
    now,
    seriesMonths: 0,
    filters: { categoryId: null, merchant: null, origins: [] },
  });
  expect(result.rows).toMatchObject([{ total: 66, entries: [{ id: rollover.id, amount: 66 }] }]);
});
