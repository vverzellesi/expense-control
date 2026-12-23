import { describe, it, expect } from "vitest";
import {
  billEvidenceOf,
  buildSpendingLedger,
  entriesBetween,
  isRefundTransaction,
  isPendingCardEntry,
  countPurchases,
  perTransaction,
  refundsOf,
  segmentsOf,
  totalOf,
  totalsByCategory,
  type BillPaymentRecord,
  type SpendingTransaction,
} from "./spending";
import { getMonthBoundaries } from "./date-utils";

let sequence = 0;
const day = (year: number, month: number, date: number) => new Date(year, month - 1, date, 12);

function tx(overrides: Partial<SpendingTransaction> = {}): SpendingTransaction {
  return {
    id: `tx-${++sequence}`,
    description: "Loja Exemplo",
    amount: -100,
    date: day(2026, 3, 10),
    type: "EXPENSE",
    origin: "Cartão Exemplo",
    categoryId: "cat-1",
    category: { name: "Compras", color: "#111111" },
    ...overrides,
  };
}

function bill(overrides: Partial<BillPaymentRecord> = {}): BillPaymentRecord {
  return {
    billMonth: 3,
    billYear: 2026,
    origin: "Cartão Exemplo",
    totalBillAmount: 1000,
    amountPaid: 400,
    amountCarried: 600,
    paymentType: "PARTIAL",
    interestAmount: 60,
    entryTransactionId: "entry",
    carryoverTransactionId: "carry",
    linkedTransactionId: null,
    installmentId: null,
    ...overrides,
  };
}

const entry = () =>
  tx({ id: "entry", description: "Pagamento Fatura Março/2026 - Cartão Exemplo", amount: -400, date: day(2026, 3, 15), categoryId: null, category: null });
const carry = () =>
  tx({ id: "carry", description: "Saldo Anterior Fatura Março/2026 - Cartão Exemplo", amount: -660, date: day(2026, 4, 15), categoryId: null, category: null });

function monthTotal(ledger: ReturnType<typeof buildSpendingLedger>, year: number, month: number) {
  const [start, end] = getMonthBoundaries(year, month);
  return totalOf(entriesBetween(ledger.expenses, start, end));
}

describe("isRefundTransaction", () => {
  const credit = (overrides: Partial<SpendingTransaction>) => tx({ type: "INCOME", amount: 50, ...overrides });

  it("usa o creditKind da Pluggy mesmo quando a descrição não fala em estorno", () => {
    expect(isRefundTransaction(credit({ pluggyLinks: [{ creditKind: "refund" }] }))).toBe(true);
  });

  it("respeita a Pluggy quando ela diz que o crédito é outra coisa", () => {
    expect(isRefundTransaction(credit({ description: "ESTORNO", pluggyLinks: [{ creditKind: "other" }] }))).toBe(false);
  });

  it("cai para a descrição quando não há creditKind", () => {
    expect(isRefundTransaction(credit({ description: "ESTORNO Loja Exemplo" }))).toBe(true);
    expect(isRefundTransaction(credit({ description: "Devolução compra", pluggyLinks: [{ creditKind: null }] }))).toBe(true);
  });

  it.each([
    { description: "Salário Empresa Exemplo" },
    { description: "Pix recebido" },
    { description: "Restituição Imposto de Renda - devolução" },
    { description: "Reembolso mensal", isFixed: true },
    { description: "Cashback", category: { name: "Salário", color: "#000000" } },
  ])("não transforma receita comum em estorno: $description", (overrides) => {
    expect(isRefundTransaction(credit(overrides))).toBe(false);
  });

  it("nunca trata despesa como estorno", () => {
    expect(isRefundTransaction(tx({ description: "ESTORNO" }))).toBe(false);
  });
});

describe("buildSpendingLedger", () => {
  it("estorno reduz o gasto da categoria e não entra na renda", () => {
    const ledger = buildSpendingLedger({
      transactions: [
        tx({ amount: -500 }),
        tx({ type: "INCOME", amount: 200, description: "ESTORNO Loja Exemplo" }),
        tx({ type: "INCOME", amount: 3000, description: "Salário", categoryId: "sal", category: { name: "Salário", color: "#0" } }),
      ],
    });
    expect(totalOf(ledger.expenses)).toBe(300);
    expect(totalOf(ledger.incomes)).toBe(3000);
    expect(totalsByCategory(ledger.expenses)).toEqual([
      { categoryId: "cat-1", categoryName: "Compras", categoryColor: "#111111", total: 300 },
    ]);
    expect(refundsOf(ledger.expenses)).toEqual({ total: 200, count: 1 });
  });

  it("estorno maior que o gasto deixa o total negativo em vez de esconder", () => {
    const ledger = buildSpendingLedger({ transactions: [tx({ type: "INCOME", amount: 80, description: "ESTORNO" })] });
    expect(totalOf(ledger.expenses)).toBe(-80);
  });

  it("ignora transferência e movimentação de investimento", () => {
    const ledger = buildSpendingLedger({
      transactions: [tx({ type: "TRANSFER" }), tx({ investmentTransaction: { id: "inv" } }), tx({ amount: -10 })],
    });
    expect(totalOf(ledger.expenses)).toBe(10);
  });

  it("gasto sem categoria entra com o identificador uncategorized", () => {
    const ledger = buildSpendingLedger({ transactions: [tx({ categoryId: null, category: null, amount: -30 }), tx({ amount: -70 })] });
    const categories = totalsByCategory(ledger.expenses);
    expect(categories).toContainEqual({
      categoryId: "uncategorized", categoryName: "Sem categoria", categoryColor: "#9CA3AF", total: 30,
    });
    expect(categories.reduce((sum, c) => sum + c.total, 0)).toBe(totalOf(ledger.expenses));
  });

  describe("partes do gasto", () => {
    it.each([
      ["compra à vista", {}, "current"],
      ["parcela 1 do mês", { isInstallment: true, currentInstallment: 1 }, "current"],
      ["parcela de compra anterior", { isInstallment: true, currentInstallment: 4 }, "inheritedInstallments"],
      ["parcela herdada que também é fixa", { isInstallment: true, currentInstallment: 4, isFixed: true }, "inheritedInstallments"],
      ["parcela sem número com início em mês anterior", { isInstallment: true, installment: { startDate: day(2025, 12, 31), totalInstallments: 6 } }, "inheritedInstallments"],
      ["fixa", { isFixed: true }, "fixed"],
      ["vinculada a recorrente", { recurringExpenseId: "rec" }, "fixed"],
      ["juros de rotativo, mesmo marcado como fixo", { description: "JUROS ROTATIVO", isFixed: true }, "debtCost"],
      ["compra parcelada sem juros", { description: "Loja PARCELADO SEM JUROS" }, "current"],
      ["multa de trânsito", { description: "MULTA DETRAN" }, "current"],
      ["IOF de compra internacional", { description: "IOF COMPRA INTERNACIONAL" }, "current"],
    ] as const)("%s", (_name, overrides, segment) => {
      const ledger = buildSpendingLedger({ transactions: [tx(overrides as Partial<SpendingTransaction>)] });
      const parts = segmentsOf(ledger.expenses);
      expect(parts[segment]).toBe(100);
      expect(parts.current + parts.fixed + parts.inheritedInstallments + parts.debtCost).toBe(parts.total);
    });
  });

  describe("fatura lançada como gasto com o nome do cartão", () => {
    const cards = [
      { name: "Cartão Exemplo", type: "CREDIT_CARD", billingCycleDay: 28 },
      { name: "Banco Norte Visa", type: "CREDIT_CARD", billingCycleDay: 5 },
      { name: "Banco Norte Master", type: "CREDIT_CARD", billingCycleDay: 5 },
    ];
    /** Paga em 5 de abril a fatura que fechou em 28 de março. */
    const paid = (overrides: Partial<SpendingTransaction> = {}) =>
      tx({ description: "Fatura Exemplo", amount: -870, date: day(2026, 4, 5), origin: "Conta Exemplo", isFixed: true, ...overrides });
    const inCycle = (amount: number) => tx({ amount: -amount, date: day(2026, 3, 20) });
    const april = (payment: SpendingTransaction, cardActivity: SpendingTransaction[]) =>
      buildSpendingLedger({ transactions: [payment], cardActivity, origins: cards });

    it.each(["Fatura Exemplo", "Pagamento Fatura Exemplo", "FATURA CARTAO EXEMPLO"])("%s não soma sobre as compras do ciclo", (description) => {
      const ledger = april(paid({ description }), [inCycle(870)]);
      expect(ledger.expenses).toEqual([]);
      expect(ledger.billEvents).toMatchObject([
        { origin: "Cartão Exemplo", billMonth: 3, billYear: 2026, status: "detailed", ignoredAmount: 870, undetailedAmount: 0 },
      ]);
    });

    it("mantém só a parte sem compra gravada, no mesmo grupo de antes", () => {
      expect(april(paid(), [inCycle(600)]).expenses).toMatchObject([{ amount: 270, segment: "fixed", isRefund: false }]);
    });

    it("sem compras no ciclo conta inteira", () => {
      const outside = [tx({ amount: -500, date: day(2026, 2, 20) }), tx({ amount: -500, date: day(2026, 4, 2) })];
      const ledger = april(paid(), outside);
      expect(totalOf(ledger.expenses)).toBe(870);
      expect(ledger.billEvents[0]).toMatchObject({ status: "missing" });
    });

    it.each([
      ["conta de internet", { description: "Fatura de internet" }],
      ["dois cartões possíveis", { description: "Fatura Banco Norte" }],
      ["cartão não identificado", { description: "Fatura do cartão" }],
      ["parcela", { isInstallment: true }],
      ["receita", { type: "INCOME", amount: 870 }],
    ])("%s não muda", (_name, overrides) => {
      const ledger = april(paid(overrides), [inCycle(870), tx({ amount: -870, date: day(2026, 3, 20), origin: "Banco Norte Visa" })]);
      expect(totalOf([...ledger.expenses, ...ledger.incomes])).toBe(870);
      expect(ledger.billEvents).toEqual([]);
    });

    it("lançada no próprio cartão não vira compra da fatura", () => {
      const inCard = paid({ origin: "Cartão Exemplo", date: day(2026, 3, 25), amount: -500 });
      const ledger = april(paid(), [inCycle(400), inCard]);
      expect(totalOf(ledger.expenses)).toBe(470);
    });
  });

  describe("fatura com pagamento parcial", () => {
    const purchase = () => tx({ id: "purchase", amount: -1000, date: day(2026, 3, 5) });

    it("com as compras no banco, pagamento e saldo rolado não são consumo novo e os juros são custo de dívida", () => {
      const ledger = buildSpendingLedger({
        transactions: [purchase(), entry(), carry()],
        billPayments: [bill()],
        cardActivity: [purchase(), entry()],
      });
      expect(monthTotal(ledger, 2026, 3)).toBe(1000);
      expect(monthTotal(ledger, 2026, 4)).toBe(60);
      expect(segmentsOf(ledger.expenses).debtCost).toBe(60);
      expect(billEvidenceOf(ledger.billEvents)).toMatchObject({
        hasAdjustment: true, hasUndetailedBills: false, ignoredTotal: 1000, undetailedTotal: 0,
      });
    });

    it("saldo rolado com juros é um lançamento só nas listas", () => {
      const ledger = buildSpendingLedger({ transactions: [carry()], billPayments: [bill()] });
      expect(ledger.expenses.map((e) => [e.amount, e.segment])).toEqual([[600, "inheritedInstallments"], [60, "debtCost"]]);
      expect(perTransaction(ledger.expenses)).toEqual([expect.objectContaining({ amount: 660, isRefund: false })]);
      expect(countPurchases(ledger.expenses)).toBe(1);
    });

    it("sem as compras no banco, o pagamento é mantido e sinalizado", () => {
      const ledger = buildSpendingLedger({ transactions: [entry(), carry()], billPayments: [bill()], cardActivity: [entry()] });
      expect(monthTotal(ledger, 2026, 3)).toBe(400);
      expect(monthTotal(ledger, 2026, 4)).toBe(660);
      const evidence = billEvidenceOf(ledger.billEvents);
      expect(evidence).toMatchObject({ hasUndetailedBills: true, undetailedTotal: 1000, ignoredTotal: 0 });
      expect(evidence.bills[0]).toMatchObject({ status: "missing", billTotal: 1000, itemizedTotal: 0 });
    });

    it("com parte das compras, só a diferença sem detalhe continua no gasto", () => {
      const partial = tx({ amount: -700, date: day(2026, 3, 5) });
      const ledger = buildSpendingLedger({
        transactions: [partial, entry(), carry()], billPayments: [bill()], cardActivity: [partial, entry()],
      });
      expect(monthTotal(ledger, 2026, 3)).toBe(1000);
      expect(monthTotal(ledger, 2026, 4)).toBe(60);
      expect(billEvidenceOf(ledger.billEvents).bills[0].status).toBe("partial");
    });

    it("parcelamento da fatura: cada parcela conta só a sua parte de juros", () => {
      const parcels = [1, 2, 3].map((n) =>
        tx({ description: `Financiamento Fatura (${n}/3)`, amount: -220, date: day(2026, 3 + n, 15), isInstallment: true, installmentId: "group", currentInstallment: n })
      );
      const ledger = buildSpendingLedger({
        transactions: [purchase(), entry(), ...parcels],
        billPayments: [bill({ paymentType: "FINANCED", installmentId: "group", carryoverTransactionId: null, installment: { totalInstallments: 3 } })],
        cardActivity: [purchase(), entry()],
      });
      expect(monthTotal(ledger, 2026, 3)).toBe(1000);
      expect(monthTotal(ledger, 2026, 5)).toBe(20);
      expect(totalOf(ledger.expenses)).toBe(1060);
    });

    it("duas faturas sem detalhe em sequência não contam o saldo rolado duas vezes", () => {
      const entry2 = tx({ id: "entry-2", amount: -500, date: day(2026, 4, 15) });
      const carry2 = tx({ id: "carry-2", amount: -700, date: day(2026, 5, 15) });
      // A segunda fatura (1.200) tem dentro dela os 660 que vieram da primeira.
      const ledger = buildSpendingLedger({
        transactions: [entry(), carry(), entry2, carry2],
        billPayments: [bill(), bill({ billMonth: 4, totalBillAmount: 1200, amountPaid: 500, amountCarried: 700, interestAmount: 0, entryTransactionId: "entry-2", carryoverTransactionId: "carry-2" })],
        cardActivity: [],
      });
      expect(totalOf(ledger.expenses)).toBe(1000 + 60 + 540);
    });

    it("saldo rolado importado sem registro de pagamento segue a mesma regra", () => {
      const rolled = tx({ description: "SALDO ANTERIOR", amount: -300, date: day(2026, 4, 2) });
      const covered = buildSpendingLedger({ transactions: [rolled], cardActivity: [purchase()] });
      const alone = buildSpendingLedger({ transactions: [rolled], cardActivity: [] });
      expect(totalOf(covered.expenses)).toBe(0);
      expect(totalOf(alone.expenses)).toBe(300);
      expect(billEvidenceOf(alone.billEvents).hasUndetailedBills).toBe(true);
    });

    it("mantém o pagamento parcial de março e só os juros do saldo em abril após a troca", () => {
      const card = { name: "Cartão Exemplo", type: "CREDIT_CARD", billingCycleDay: 7, dueDateDay: 11,
        cycleHistory: { base: { billingCycleDay: 16, dueDateDay: 23 },
          changes: [{ from: "2026-04", billingCycleDay: 7, dueDateDay: 11 }] } };
      const ledger = buildSpendingLedger({
        transactions: [purchase(), entry(), carry()], billPayments: [bill()],
        cardActivity: [purchase()], origins: [card],
      });
      expect(monthTotal(ledger, 2026, 3)).toBe(1000);
      expect(monthTotal(ledger, 2026, 4)).toBe(60);
    });

    it("respeita o dia de fechamento do cartão ao procurar as compras", () => {
      const late = tx({ amount: -1000, date: day(2026, 3, 20) });
      const build = (closingDay: number) =>
        buildSpendingLedger({
          transactions: [entry()], billPayments: [bill()], cardActivity: [late],
          origins: [{ name: "Cartão Exemplo", type: "CREDIT_CARD", billingCycleDay: closingDay }],
        });
      expect(totalOf(build(25).expenses)).toBe(0);
      expect(totalOf(build(13).expenses)).toBe(400);
    });

    it("vira o ano: fatura de dezembro com saldo em janeiro", () => {
      const december = tx({ amount: -1000, date: day(2025, 12, 5) });
      const rolled = { ...carry(), date: day(2026, 1, 15) };
      const ledger = buildSpendingLedger({
        transactions: [december, { ...entry(), date: day(2025, 12, 15) }, rolled],
        billPayments: [bill({ billMonth: 12, billYear: 2025 })],
        cardActivity: [december],
      });
      expect(monthTotal(ledger, 2025, 12)).toBe(1000);
      expect(monthTotal(ledger, 2026, 1)).toBe(60);
    });
  });

  it("mês sem dados devolve zeros", () => {
    const ledger = buildSpendingLedger({ transactions: [] });
    expect(totalOf(ledger.expenses)).toBe(0);
    expect(segmentsOf(ledger.expenses)).toEqual({ current: 0, fixed: 0, inheritedInstallments: 0, debtCost: 0, total: 0 });
    expect(totalsByCategory(ledger.expenses)).toEqual([]);
  });
});

describe("confirmação no cartão", () => {
  const pending = { creditKind: null, sourceStatus: "PENDING", disposition: "created" };
  it("só destaca pendência ativa e sem confirmação posterior", () => {
    expect(isPendingCardEntry(tx())).toBe(false);
    expect(isPendingCardEntry(tx({ pluggyLinks: [pending] }))).toBe(true);
    expect(isPendingCardEntry(tx({ pluggyLinks: [{ ...pending, disposition: "superseded" }] }))).toBe(false);
    expect(isPendingCardEntry(tx({ pluggyLinks: [pending, { ...pending, sourceStatus: "POSTED" }] }))).toBe(false);
  });
});
