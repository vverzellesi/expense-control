import { describe, expect, it } from "vitest";
import {
  closedMonths,
  estimateDayToDay,
  fixedIncomeMonths,
  futureIncome,
  installmentEnds,
  isDayToDay,
  median,
} from "./projection-estimate";
import type { SpendingEntry, SpendingSegment, SpendingTransaction } from "./spending";

let id = 0;
function tx(overrides: Partial<SpendingTransaction> = {}): SpendingTransaction {
  id += 1;
  return {
    id: String(id), description: "Loja Exemplo", amount: -100, date: new Date(2026, 10, 10, 12), type: "EXPENSE",
    origin: "Conta Exemplo", categoryId: null, ...overrides,
  };
}
const entry = (amount: number, date: Date, segment: SpendingSegment = "current", overrides: Partial<SpendingTransaction> = {}): SpendingEntry => ({
  transaction: tx({ amount: -amount, date, ...overrides }), amount, segment, isRefund: false,
});
const day = (year: number, month: number) => new Date(year, month - 1, 10, 12);
const now = new Date(2026, 11, 22, 12);

describe("closedMonths", () => {
  it("olha os seis meses fechados antes do atual", () => {
    const months = closedMonths(now, [entry(10, day(2025, 1))]);
    expect(months).toEqual([
      { year: 2026, month: 6 }, { year: 2026, month: 7 }, { year: 2026, month: 8 },
      { year: 2026, month: 9 }, { year: 2026, month: 10 }, { year: 2026, month: 11 },
    ]);
  });

  it("começa no primeiro mês com lançamento", () => {
    expect(closedMonths(now, [entry(10, day(2026, 10)), entry(10, day(2026, 12))])).toEqual([
      { year: 2026, month: 10 }, { year: 2026, month: 11 },
    ]);
  });

  it("sem lançamento, não há mês fechado", () => {
    expect(closedMonths(now, [])).toEqual([]);
  });

  it("atravessa a virada do ano", () => {
    const january = new Date(2027, 0, 5, 12);
    expect(closedMonths(january, [entry(10, day(2026, 11))])).toEqual([
      { year: 2026, month: 11 }, { year: 2026, month: 12 },
    ]);
  });
});

describe("median", () => {
  it("usa o valor do meio e a média dos dois do meio", () => {
    expect(median([300, 100, 200])).toBe(200);
    expect(median([100, 400, 200, 300])).toBe(250);
    expect(median([])).toBe(0);
  });

  it("um mês fora da curva não puxa a estimativa", () => {
    expect(median([1000, 1100, 9000, 1050, 1000, 1200])).toBe(1075);
  });
});

describe("estimateDayToDay", () => {
  const months = closedMonths(now, [entry(1, day(2026, 1))]);

  it("soma só o gasto corrente de cada mês fechado", () => {
    const expenses = [
      entry(1000, day(2026, 6)), entry(1000, day(2026, 7)), entry(1200, day(2026, 8)),
      entry(800, day(2026, 9)), entry(1100, day(2026, 10)), entry(900, day(2026, 11)),
      entry(5000, day(2026, 11), "fixed"),
      entry(700, day(2026, 11), "inheritedInstallments"),
      entry(90, day(2026, 11), "debtCost"),
      entry(3000, day(2026, 12)),
    ];
    const estimate = estimateDayToDay(expenses, months);
    expect(estimate.months.map(({ amount }) => amount)).toEqual([1000, 1000, 1200, 800, 1100, 900]);
    expect(estimate.amount).toBe(1000);
  });

  it("não conta de novo o que tem cadastro de recorrente ou marca de fixo", () => {
    const expenses = [
      entry(1000, day(2026, 9)), entry(1000, day(2026, 10)), entry(1000, day(2026, 11)),
      // Pagamento de fatura sem detalhe entra como corrente, mas o cadastro já projeta a fatura.
      entry(2500, day(2026, 11), "current", { recurringExpenseId: "fatura" }),
      entry(400, day(2026, 11), "current", { isFixed: true }),
    ];
    expect(estimateDayToDay(expenses, closedMonths(now, expenses)).amount).toBe(1000);
  });

  it("estorno reduz o mês", () => {
    const refund: SpendingEntry = { ...entry(-300, day(2026, 11)), isRefund: true };
    const expenses = [entry(1000, day(2026, 9)), entry(1000, day(2026, 10)), entry(1000, day(2026, 11)), refund];
    expect(estimateDayToDay(expenses, closedMonths(now, expenses)).months.at(-1)?.amount).toBe(700);
  });

  it("com menos de três meses fechados, não estima", () => {
    const expenses = [entry(1000, day(2026, 10)), entry(1000, day(2026, 11))];
    const estimate = estimateDayToDay(expenses, closedMonths(now, expenses));
    expect(estimate.amount).toBeNull();
    expect(estimate.months).toHaveLength(2);
    expect(estimate.minimumMonths).toBe(3);
  });

  it("mês sem gasto conta como zero", () => {
    const expenses = [entry(1000, day(2026, 9)), entry(1000, day(2026, 11))];
    expect(estimateDayToDay(expenses, closedMonths(now, expenses)).amount).toBe(1000);
    expect(estimateDayToDay(expenses, closedMonths(now, expenses)).months[1].amount).toBe(0);
  });

  it("identifica o gasto do dia a dia", () => {
    expect(isDayToDay(entry(10, day(2026, 11)))).toBe(true);
    expect(isDayToDay(entry(10, day(2026, 11), "fixed"))).toBe(false);
    expect(isDayToDay(entry(10, day(2026, 11), "current", { isInstallment: true, currentInstallment: 1 }))).toBe(true);
  });
});

describe("boleto de fixa cadastrada sem vínculo", () => {
  const rent = { id: "aluguel", description: "Aluguel Exemplo", origin: "Conta Exemplo", categoryId: "moradia", amount: 3000 };
  const boleto = (amount: number, date: Date, overrides: Partial<SpendingTransaction> = {}) =>
    entry(amount, date, "current", { description: "PAGAMENTO BOLETO BANCO EXEMPLO", origin: "Conta Exemplo", categoryId: "moradia", ...overrides });
  const sixMonths = [6, 7, 8, 9, 10, 11];

  it("sai do dia a dia, uma vez por mês, e a fixa continua contando uma vez", () => {
    const expenses = sixMonths.flatMap((month, i) => [
      boleto([3000, 2990, 3050, 3000, 2980, 3010][i], day(2026, month)),
      entry(2500, day(2026, month), "current", { categoryId: "mercado" }),
    ]);
    const estimate = estimateDayToDay(expenses, closedMonths(now, expenses), [rent]);
    expect(estimate.amount).toBe(2500);
    expect(estimate.excluded).toHaveLength(6);
    expect(estimate.excluded[0]).toMatchObject({ recurringDescription: "Aluguel Exemplo", year: 2026, month: 6, amount: 3000 });
  });

  it("compra parecida em valor, mas de outra categoria ou conta, continua no dia a dia", () => {
    const expenses = [9, 10, 11].flatMap((month) => [
      boleto(3000, day(2026, month), { categoryId: "eletronicos" }),
      boleto(2950, day(2026, month), { origin: "Cartão Exemplo" }),
    ]);
    const estimate = estimateDayToDay(expenses, closedMonths(now, expenses), [rent]);
    expect(estimate.amount).toBe(5950);
    expect(estimate.excluded).toEqual([]);
  });

  it("tira só o de valor mais próximo e nada quando a fixa já tem cobrança vinculada no mês", () => {
    const expenses = [
      boleto(2900, day(2026, 9)), boleto(3010, day(2026, 9)),
      boleto(3000, day(2026, 10)), entry(3000, day(2026, 10), "fixed", { recurringExpenseId: "aluguel" }),
      boleto(2000, day(2026, 11)),
    ];
    const estimate = estimateDayToDay(expenses, closedMonths(now, expenses), [rent]);
    expect(estimate.excluded.map(({ month, amount }) => [month, amount])).toEqual([[9, 3010]]);
    expect(estimate.months.map(({ amount }) => amount)).toEqual([2900, 3000, 2000]);
  });

  it("sem categoria no cadastro, não arrisca", () => {
    const expenses = [9, 10, 11].map((month) => boleto(3000, day(2026, month)));
    expect(estimateDayToDay(expenses, closedMonths(now, expenses), [{ ...rent, categoryId: null }]).excluded).toEqual([]);
  });
});

describe("futureIncome", () => {
  const income = (amount: number, date: Date, overrides: Partial<SpendingTransaction> = {}) => ({
    transaction: tx({ type: "INCOME", amount, date, ...overrides }), amount,
  });
  const months = [{ year: 2026, month: 9 }, { year: 2026, month: 10 }, { year: 2026, month: 11 }];

  it("prefere a receita recorrente cadastrada", () => {
    expect(futureIncome(8000, [])).toEqual({ amount: 8000, source: "recurring", months: [] });
  });

  it("sem cadastro, usa a mediana das receitas fixas e ignora entradas únicas", () => {
    const incomes = [
      income(5000, day(2026, 9), { isFixed: true }), income(5000, day(2026, 10), { isFixed: true }),
      income(10000, day(2026, 11), { isFixed: true }), income(3000, day(2026, 11)),
      income(5000, day(2026, 11), { isFixed: true, recurringExpenseId: "salario" }),
    ];
    const fixed = fixedIncomeMonths(incomes, months);
    expect(fixed.map(({ amount }) => amount)).toEqual([5000, 5000, 10000]);
    expect(futureIncome(0, fixed)).toMatchObject({ amount: 5000, source: "fixed" });
  });

  it("sem receita que se repete, a renda prevista é zero", () => {
    expect(futureIncome(0, fixedIncomeMonths([income(3000, day(2026, 11))], months))).toEqual({
      amount: 0, source: "none", months: [],
    });
  });
});

describe("installmentEnds", () => {
  it("lista a última parcela de cada compra, na ordem em que termina", () => {
    const ends = installmentEnds([
      { year: 2027, month: 1, installments: [
        { description: "Notebook Exemplo 10/10", amount: 450, currentInstallment: 10, totalInstallments: 10 },
        { description: "Sofá Exemplo (3/6)", amount: 300, currentInstallment: 3, totalInstallments: 6 },
      ] },
      { year: 2026, month: 12, installments: [
        { description: "Curso Exemplo (4/4)", amount: 120, currentInstallment: 4, totalInstallments: 4 },
      ] },
      { year: 2027, month: 4, installments: [
        { description: "Sofá Exemplo", amount: 300, currentInstallment: 6, totalInstallments: 6 },
      ] },
    ]);
    expect(ends).toEqual([
      { description: "Curso Exemplo", year: 2026, month: 12, amount: 120 },
      { description: "Notebook Exemplo", year: 2027, month: 1, amount: 450 },
      { description: "Sofá Exemplo", year: 2027, month: 4, amount: 300 },
    ]);
  });
});
