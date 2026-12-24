import { describe, expect, it } from "vitest";
import { futureRecurringAmount } from "./recurring-amount";
import { reconstructRecurringPayments, recognizedPayments, type PaymentCandidate } from "./recurring-payments";

let id = 0;
const day = (month: number, date = 10) => new Date(2026, month - 1, date, 12);
function row(month: number, amount: number, overrides: Partial<PaymentCandidate> = {}): PaymentCandidate {
  id += 1;
  return {
    id: "t" + id, date: day(month), amount: -amount, origin: "Extrato", categoryId: "moradia", description: "Pagamento Boleto BANCO EXEMPLO S.A.",
    recurringExpenseId: null, isExcluded: false, isRefund: false, ...overrides,
  };
}
const rent = { id: "aluguel", origin: "Extrato", categoryId: "moradia", defaultAmount: -2700 };

/** O caso da revisão: pagamentos vinculados em outra conta, depois boletos sem vínculo. */
function rentCase(): PaymentCandidate[] {
  return [
    row(3, 2500, { origin: "Boleto", description: "Aluguel", recurringExpenseId: "aluguel" }),
    row(4, 2480, { origin: "Boleto", description: "Aluguel", recurringExpenseId: "aluguel" }),
    row(6, 2700, { description: "Imobiliaria Exemplo Ltda" }),
    row(7, 2710, { description: "Imobiliaria Exemplo Ltda", recurringExpenseId: "aluguel" }),
    row(8, 2750), row(9, 2775), row(10, 1950), row(11, 2695), row(12, 2645),
    // Compras pequenas em Moradia no mesmo Extrato, todo mês.
    ...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => row(month, 150, { description: "Loja Material Exemplo" })),
  ];
}

describe("reconstructRecurringPayments", () => {
  it("reconhece os boletos do aluguel, inclusive o de valor diferente pela descrição", () => {
    const payments = reconstructRecurringPayments([rent], rentCase()).get("aluguel")!;
    expect(payments.map(({ date, amount, source }) => [date.getMonth() + 1, amount, source])).toEqual([
      [3, 2500, "linked"], [4, 2480, "linked"], [6, 2700, "amount"], [7, 2710, "linked"], [8, 2750, "amount"],
      [9, 2775, "amount"], [10, 1950, "description"], [11, 2695, "amount"], [12, 2645, "amount"],
    ]);
    expect(futureRecurringAmount(payments, rent.defaultAmount)).toEqual({ amount: 2645, method: "last" });
  });

  it("compra parecida num mês só, com outra descrição, não vira histórico pela descrição", () => {
    const candidates = [
      row(9, 2700, { description: "Loja Moveis Exemplo" }),
      row(10, 900, { description: "Loja Moveis Exemplo" }),
      row(11, 2700, { description: "Imobiliaria Exemplo Ltda" }),
    ];
    const payments = reconstructRecurringPayments([rent], candidates).get("aluguel")!;
    expect(payments.map(({ date, source }) => [date.getMonth() + 1, source])).toEqual([[9, "amount"], [11, "amount"]]);
  });

  it("outra conta, outra categoria, estorno, parcela e outra fixa ficam de fora", () => {
    const candidates = [
      row(6, 2700, { origin: "Cartão Exemplo" }),
      row(7, 2700, { categoryId: "eletronicos" }),
      row(8, 2700, { isRefund: true }),
      row(9, 2700, { isExcluded: true }),
      row(10, 2700, { recurringExpenseId: "condominio" }),
    ];
    expect(reconstructRecurringPayments([rent], candidates).get("aluguel")).toEqual([]);
  });

  it("mês com cobrança vinculada não recebe outro lançamento, e cada mês fica com um só", () => {
    const candidates = [
      row(9, 2700, { recurringExpenseId: "aluguel" }), row(9, 2690),
      row(10, 2600), row(10, 2705),
    ];
    const payments = reconstructRecurringPayments([rent], candidates).get("aluguel")!;
    expect(payments.map(({ date, amount }) => [date.getMonth() + 1, amount])).toEqual([[9, 2700], [10, 2705]]);
  });

  it("a fixa de maior valor escolhe primeiro e um lançamento não serve a duas", () => {
    const fee = { id: "taxa", origin: "Extrato", categoryId: "moradia", defaultAmount: -2600 };
    const candidates = [row(10, 2650)];
    const payments = reconstructRecurringPayments([fee, rent], candidates);
    expect(payments.get("aluguel")!.map(({ amount }) => amount)).toEqual([2650]);
    expect(payments.get("taxa")).toEqual([]);
    expect(Array.from(recognizedPayments(payments).keys())).toEqual([candidates[0].id]);
  });

  it("sem categoria no cadastro, usa só as cobranças vinculadas", () => {
    const candidates = [row(9, 2700, { recurringExpenseId: "aluguel" }), row(10, 2700)];
    const payments = reconstructRecurringPayments([{ ...rent, categoryId: null }], candidates).get("aluguel")!;
    expect(payments.map(({ source }) => source)).toEqual(["linked"]);
  });
});
