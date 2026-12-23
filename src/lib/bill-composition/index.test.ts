import { describe, expect, it } from "vitest";
import { buildSpendingLedger } from "../spending";
import { amountsByType, composeBill, itemType, type BillInput } from ".";

const bill: BillInput = {
  differenceCents: 1,
  dueDate: "2026-12-10",
  totalCents: 12000,
  items: [
    { date: null, id: "1", description: "Loja", kind: "purchase", segment: "current", cents: 8001 },
    { date: null, id: "2", description: "Saldo", kind: "previous", cents: 4000 },
    {
      date: null,
      id: "3",
      description: "Estorno",
      kind: "credit",
      refund: true,
      segment: "current",
      cents: -101,
    },
    { date: null, id: "4", description: "Estorno", kind: "credit", refund: true, cents: -300 },
    { date: null, id: "5", description: "Crédito", kind: "credit", cents: -50 },
    { date: null, id: "6", description: "Juros", kind: "purchase", segment: "debtCost", cents: 449 },
  ],
};

describe("Composição da fatura", () => {
  it.each([12000, 11998, 0, -1])("preserva o resíduo com sinal para total %i", (bankTotalCents) => {
    const result = composeBill({
      ...bill,
      totalCents: bankTotalCents,
      differenceCents: bankTotalCents - 11999,
    });
    expect(result.parts.map((p) => p.cents)).toEqual([7900, 0, 0, 449]);
    expect(bill.items.map(itemType)).toEqual([
      "current",
      "previous",
      "current",
      "refund",
      "credit",
      "debtCost",
    ]);
    const typed = result.parts.reduce((sum, part) => sum + part.cents, 0);
    const adjustments = 4000 - 300 - 50;
    expect(typed + adjustments + (bankTotalCents - 11999)).toBe(bankTotalCents);
    expect(result.parts[0].share).toBe(bankTotalCents > 0 ? 7900 / bankTotalCents : null);
  });

  it("respeita a precedência do livro de gastos e projeta só parcelas que continuam", () => {
    const { expenses } = buildSpendingLedger({
      transactions: [1, 2, 3].map((n) => ({
        id: String(n),
        description: "Curso",
        amount: -n,
        date: new Date(2026, 11, 1),
        type: "EXPENSE",
        origin: "Cartão",
        categoryId: null,
        isInstallment: true,
        currentInstallment: n,
        totalInstallments: 3,
        recurringExpenseId: "curso",
      })),
    });
    const items: BillInput["items"] = expenses.map(({ transaction, amount, segment }) => ({
      kind: "installment",
      date: null,
      id: transaction.id,
      description: transaction.description,
      segment,
      cents: amount * 100,
      installment: { current: transaction.currentInstallment!, total: 3 },
    }));
    const result = composeBill({ ...bill, items, totalCents: 600 });
    expect(amountsByType(items)).toMatchObject({ fixed: 100, inheritedInstallments: 500, current: 0 });
    expect(result.installments).toEqual({ ending: 1, releasedCents: 300, continuingCents: 300 });
  });

  it("usa apenas os totais por tipo da fatura anterior selecionada pelo servidor", () => {
    const previous = { amounts: amountsByType(bill.items.slice(0, 1)), partial: false };
    expect(composeBill(bill, previous).parts.map((p) => p.differenceCents)).toEqual([-101, 0, 0, 449]);
    expect(composeBill(bill).parts.every((p) => p.previousCents === null)).toBe(true);
  });
});
