import { describe, expect, it, vi } from "vitest";
import { buildSpendingLedger, type SpendingTransaction } from "@/lib/spending";
import { buildCommitments, type CommitmentRecurring } from "./commitments";

vi.mock("@/lib/db", () => ({ default: {} }));

const date = (day: number, month = 12) => new Date(2026, month - 1, day, 12);
const rent: CommitmentRecurring = {
  id: "rent", description: "Aluguel", defaultAmount: 2200, origin: "Conta",
  categoryId: "home", category: { name: "Moradia", color: "#000" }, dayOfMonth: 5,
};
const ticket: SpendingTransaction = {
  id: "one", description: "Pagamento de boleto · Aluguel", amount: -2200,
  type: "EXPENSE", date: date(5), origin: "Conta", categoryId: "home", isFixed: false,
};

function calculate(transactions: SpendingTransaction[], recurrings = [rent]) {
  return buildCommitments({
    ledger: buildSpendingLedger({ transactions }), purchases: [], recurrings,
    cards: [{ name: "Cartão Azul", billingCycleDay: null, dueDateDay: null }], endOfToday: date(23), ledgerEnd: date(31, 13), canViewIncome: false,
  });
}

describe("previsão de consumo", () => {
  it("não projeta de novo uma recorrência já incluída como provisória no calendário", () => {
    const result = calculate([{ ...ticket, recurringExpenseId: rent.id, amount: -2100,
      pluggyLinks: [{ creditKind: null, disposition: "created", sourceStatus: "PENDING" }] }]);
    expect(result.forecast).toMatchObject({ minimum: 0, maximum: 0, reviews: [] });
    expect(result.months[0].charged).toBe(2100);
    expect(result.fixed[0].monthlyAmount).toBe(2200);
    expect(result.fixed[0].nextChargeDate).toBe("2027-01-05");
  });

  it("separa a hipótese de aluguel sem alterar o boleto nem o histórico de cobranças", () => {
    const energy = { ...rent, id: "power", description: "Energia", defaultAmount: 120.01, dayOfMonth: 27 };
    const result = calculate([Object.freeze({ ...ticket })], [rent, energy]);
    expect(result.forecast).toMatchObject({
      asOf: "2026-12-23", minimum: 120.01, maximum: 2320.01,
      reviews: [{ recurringId: "rent", recordedDate: "2026-12-05", amount: 2200, method: "boleto" }],
    });
    expect(result.fixed[0].lastChargeDate).toBeNull();
    expect(result.months[0].charged).toBe(0);
    expect(result.priceIncreases).toEqual([]);
  });

  it("usa o beneficiário de boleto vinculado em mês anterior e o valor atualizado", () => {
    const previous = { ...ticket, id: "past", description: "Boleto Imobiliária Sol", date: date(5, 11), recurringExpenseId: rent.id };
    const current = { ...ticket, description: "PGTO BOLETO IMOBILIARIA SOL" };
    const old = { ...rent, defaultAmount: 2000 };
    expect(calculate([current, previous], [old]).forecast?.reviews[0]?.reason).toMatch(/beneficiário/);
    expect(calculate([{ ...current, description: "Boleto Imobiliária Lua" }, previous], [old]).forecast?.reviews).toEqual([]);
  });

  it.each([
    { origin: "PJ" }, { categoryId: "other" }, { amount: -2200.01 }, { date: date(4, 11) },
    { date: date(25) }, { description: "Boleto Condomínio" }, { description: "Mercado" },
    { isInstallment: true }, { recurringExpenseId: "another" }, { type: "INCOME" },
    { pluggyLinks: [{ creditKind: null, disposition: "pending", sourceStatus: "PENDING" }] },
    { description: "Boleto Aluguel de carro" }, { description: "Boleto" },
  ])("não confunde outra despesa com a recorrência (%o)", (override) => {
    expect(calculate([{ ...ticket, ...override }]).forecast).toMatchObject({ minimum: 2200, maximum: 2200, reviews: [] });
  });

  const oldRent = { ...rent, description: "Aluguel · Unidade Norte", defaultAmount: 1500 };
  const bankTicket = (month: number, amount = 1560.05): SpendingTransaction => ({
    ...ticket, id: `boleto-${month}`, date: date(8, month), amount: -amount, description: "Pagamento de boleto Banco Exemplo S.A.",
  });

  it("reconhece aluguel pelo histórico de boletos sem vínculo, com reajuste e só o banco descrito", () => {
    const result = calculate([bankTicket(12), bankTicket(11), bankTicket(10, 1500)], [oldRent]);
    expect(result.forecast).toMatchObject({
      minimum: 0, maximum: 1500,
      reviews: [{ recurringId: "rent", recordedAmount: 1560.05, amount: 1500, reason: expect.stringMatching(/2 meses/) }],
    });
    expect(result.fixed[0]).toMatchObject({ monthlyAmount: 1500, lastChargeDate: null });
    expect(result.forecast?.reviews[0].reason).not.toContain("Banco Exemplo");
  });

  it.each([
    { origin: "Outra" }, { categoryId: null }, { description: "Boleto Banco Diferente" },
    { amount: -1800 }, { recurringExpenseId: "another" }, { date: date(10, 11) },
    { isInstallment: true }, { description: "PIX Banco Exemplo S.A." },
  ])("exige histórico compatível em dois meses distintos (%o)", (override) => {
    const result = calculate([bankTicket(12), bankTicket(11), { ...bankTicket(10), ...override }], [oldRent]);
    expect(result.forecast).toMatchObject({ minimum: 1500, maximum: 1500, reviews: [] });
  });

  it("mantém na previsão quando a despesa tem outra finalidade ou o valor diverge", () => {
    const history = [bankTicket(11), bankTicket(10)];
    const condo = [10, 11, 12].map((month) => ({ ...bankTicket(month), description: "Boleto Condomínio" }));
    expect(calculate(condo, [oldRent]).forecast?.reviews).toEqual([]);
    expect(calculate([...history, bankTicket(12, 1800)], [oldRent]).forecast?.reviews).toEqual([]);
    expect(calculate([...history, bankTicket(12)], [{ ...oldRent, description: "Condomínio" }]).forecast?.reviews).toEqual([]);
  });

  it("não escolhe arbitrariamente entre dois boletos ou dois cadastros", () => {
    expect(calculate([ticket, { ...ticket, id: "two" }]).forecast?.reviews).toEqual([]);
    expect(calculate([ticket], [rent, { ...rent, id: "other" }]).forecast?.reviews).toEqual([]);
  });

  it("prioriza vínculos e mantém duas despesas legítimas de mesmo valor", () => {
    const result = calculate([ticket, { ...ticket, id: "two", recurringExpenseId: rent.id }]);
    expect(result.forecast).toMatchObject({ minimum: 0, maximum: 0, reviews: [] });
    expect(result.months[0].charged).toBe(2200);
    expect(result.fixed[0].lastChargeDate).toBe("2026-12-05");
    const independent = calculate([{ ...ticket, isFixed: true, description: "Condomínio" }]);
    expect(independent.months[0]).toMatchObject({ total: 4400, charged: 2200 });
    expect(independent.forecast?.minimum).toBe(2200);
  });

  it("projeta um pagamento no caixa sem somar a fatura às parcelas do cartão", () => {
    const bill = { ...rent, id: "card", description: "Fatura Azul", dayOfMonth: 28, defaultAmount: 300 };
    const purchase = { ...ticket, origin: "Cartão Azul", description: "Loja", amount: -90 };
    const parcel = { ...purchase, id: "future", isInstallment: true, date: date(29) };
    const data = calculate([purchase, parcel], [bill, { ...bill, id: "copy" }]);
    expect(data.forecast).toMatchObject({ minimum: 90, maximum: 90, cashBills: [{ card: "Cartão Azul", amount: 300, date: "2026-12-28" }] });
    expect(data.excluded).toHaveLength(2);
    expect(calculate([purchase, { ...ticket, recurringExpenseId: bill.id }], [bill]).forecast?.cashBills).toEqual([]);
    const scheduled = { ...ticket, date: date(27), amount: -307.01, recurringExpenseId: bill.id };
    expect(calculate([purchase, scheduled], [bill]).forecast?.cashBills).toEqual([
      { card: "Cartão Azul", amount: 307.01, date: "2026-12-27", confirmed: true },
    ]);
  });
});

it("projeta a recorrente na data de vencimento da nova regra", () => {
  const next = { billingCycleDay: 7, dueDateDay: 28 };
  const card = { name: "Cartão Lua", ...next, cycleHistory: {
    base: { billingCycleDay: 16, dueDateDay: 23 }, changes: [{ ...next, from: "2026-12" }],
  } };
  const result = buildCommitments({
    endOfToday: date(23), ledgerEnd: date(31, 13), canViewIncome: false, cards: [card], purchases: [],
    ledger: buildSpendingLedger({ transactions: [{ ...ticket, origin: card.name, description: "Loja", date: date(2) }] }),
    recurrings: [{ ...rent, description: "Fatura Lua", dayOfMonth: 20, defaultAmount: 300 }],
  });
  expect(result.forecast?.cashBills).toEqual([{ card: card.name, amount: 300, date: "2026-12-28" }]);
});
