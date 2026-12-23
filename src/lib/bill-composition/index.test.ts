import { describe, expect, it } from "vitest";
import { buildSpendingLedger } from "../spending";
import { composeBill, type BillInput, type BillItem } from ".";

const bill: BillInput = {
  cardId: "exemplo",
  dueDate: "2026-12-10",
  bankTotalCents: 12000,
  items: [
    { id: "1", description: "Loja", kind: "expense", segment: "current", cents: 8001 },
    { id: "2", description: "Saldo", kind: "balance", cents: 4000 },
    { id: "3", description: "Estorno", kind: "refund", originalSegment: "current", cents: -101 },
    { id: "4", description: "Estorno", kind: "refund", cents: -300 },
    { id: "5", description: "Crédito", kind: "credit", cents: -50 },
    { id: "6", description: "Juros", kind: "expense", segment: "debtCost", cents: 449 },
  ],
};

describe("Composição da fatura", () => {
  it.each([12000, 11998, 0, -1])("preserva o resíduo com sinal para total %i", (bankTotalCents) => {
    const result = composeBill({ ...bill, bankTotalCents });
    expect(result.amounts).toEqual({
      current: 7900,
      inheritedInstallments: 0,
      fixed: 0,
      debtCost: 449,
      refund: -300,
      balance: 4000,
      credit: -50,
    });
    expect(result.unexplainedCents).toBe(bankTotalCents - 11999);
    expect(Object.values(result.amounts).reduce((a, b) => a + b, result.unexplainedCents!)).toBe(
      bankTotalCents
    );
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
    const items: BillItem[] = expenses.map(({ transaction, amount, segment }) => ({
      kind: "expense",
      id: transaction.id,
      description: transaction.description,
      segment,
      cents: amount * 100,
      installment: { current: transaction.currentInstallment!, total: 3 },
    }));
    const result = composeBill({ ...bill, items, bankTotalCents: null });
    expect(result.amounts).toMatchObject({ fixed: 100, inheritedInstallments: 500, current: 0 });
    expect(result.installments).toEqual({ ending: 1, releasedCents: 300, continuingCents: 300 });
    expect(result.totalCents).toBe(600);
    expect(result.unexplainedCents).toBeNull();
  });

  it("compara apenas o cartão selecionado com vencimento anterior e itens disponíveis", () => {
    const previous = { ...bill, dueDate: "2026-11-10", items: bill.items.slice(0, 1) };
    expect(composeBill(bill, previous).parts.map((p) => p.differenceCents)).toEqual([-101, 0, 0, 449]);
    for (const invalid of [bill, { ...previous, cardId: "outro" }, { ...previous, items: [] }]) {
      expect(composeBill(bill, invalid).prior).toBeNull();
    }
    expect(composeBill({ ...bill, items: [], bankTotalCents: null }).totalCents).toBeNull();
  });
});
