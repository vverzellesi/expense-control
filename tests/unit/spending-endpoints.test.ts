import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Row } from "../mocks/memory-db";

/**
 * Garantias entre endpoints: o mesmo mês tem o mesmo gasto em todas as telas. O banco é
 * um arquivo em memória que aplica os filtros de verdade (datas, dono, exclusão).
 */

const { db, context } = vi.hoisted(() => ({
  db: {
    transaction: [] as Record<string, unknown>[],
    billPayment: [] as Record<string, unknown>[],
    installment: [] as Record<string, unknown>[],
    recurringExpense: [] as Record<string, unknown>[],
    origin: [] as Record<string, unknown>[],
    budget: [] as Record<string, unknown>[],
    category: [] as Record<string, unknown>[],
    settings: [] as Record<string, unknown>[],
    investmentSnapshot: [] as Record<string, unknown>[],
  } as Record<string, Record<string, unknown>[]>,
  context: { userId: "user-1", spaceId: null as string | null },
}));

vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getAuthContext: vi.fn(async () => ({
      userId: context.userId,
      spaceId: context.spaceId,
      permissions: null,
      ownerFilter: context.spaceId ? { spaceId: context.spaceId } : { userId: context.userId },
    })),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse: () => NextResponse.json({}, { status: 403 }),
    handleApiError: (error: unknown) => {
      throw error;
    },
  };
});

vi.mock("@/lib/db", async () => ({ default: (await import("../mocks/memory-db")).createMemoryPrisma(db) }));

import { GET as summary } from "@/app/api/summary/route";
import { GET as annual } from "@/app/api/reports/annual/route";
import { GET as origins } from "@/app/api/reports/origins/route";
import { GET as fixedVariable } from "@/app/api/reports/fixed-variable/route";
import { GET as calendar } from "@/app/api/spending/calendar/route";
import { GET as topMerchants } from "@/app/api/reports/top-merchants/route";
import { GET as categoryTrends } from "@/app/api/reports/category-trends/route";
import { GET as netWorth } from "@/app/api/reports/net-worth/route";
import { GET as installmentsReport } from "@/app/api/reports/installments/route";
import { GET as financialScore } from "@/app/api/insights/financial-score/route";
import { GET as insightProjection } from "@/app/api/insights/projection/route";
import { GET as projection } from "@/app/api/projection/route";
import { GET as pendingRecurring } from "@/app/api/recurring/pending/route";
import { GET as simulationData } from "@/app/api/simulation/data/route";
import { GET as commitments } from "@/app/api/commitments/route";
import { GET as unusual } from "@/app/api/transactions/unusual/route";
import { GET as transactionsRoute } from "@/app/api/transactions/route";
import { GET as alerts } from "@/app/api/alerts/count/route";

const compras = { name: "Compras", color: "#111111" };
const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);

function add(overrides: Row = {}): Row {
  const row = {
    id: `t${db.transaction.length + 1}`, description: "Loja Exemplo", amount: -100, date: noon(2026, 11, 10), type: "EXPENSE",
    origin: "Conta Exemplo", categoryId: "compras", category: compras, isFixed: false, isInstallment: false, installmentId: null,
    currentInstallment: null, totalInstallments: null, recurringExpenseId: null, installment: null, investmentTransaction: null,
    pluggyLinks: [], deletedAt: null, isPrivate: false, userId: "user-1", spaceId: null, ...overrides,
  };
  db.transaction.push(row);
  return row;
}

async function get(handler: unknown, query = "") {
  const request = new NextRequest(`http://localhost/api?${query}`);
  const response = await (handler as (request: NextRequest) => Promise<Response>)(request);
  expect(response.status).toBe(200);
  return response.json();
}

const sum = (rows: Row[], key: string) => rows.reduce((total, row) => total + (row[key] as number), 0);

async function expectSameTotal(year: number, month: number, expected: number) {
  const query = `month=${month}&year=${year}`;
  const data = await get(summary, query);
  expect(data.summary.expense).toBeCloseTo(expected, 2);
  expect(sum(data.categoryBreakdown, "total")).toBeCloseTo(expected, 2);
  expect(sum(data.weeklyBreakdown.weeks, "total")).toBeCloseTo(expected, 2);
  const { current, fixed, inheritedInstallments, debtCost, total } = data.expenseBreakdown;
  expect(current + fixed + inheritedInstallments + debtCost).toBeCloseTo(expected, 2);
  expect(total).toBeCloseTo(expected, 2);
  expect(data.monthlyData[5].expense).toBeCloseTo(expected, 2);
  expect((await get(annual, `year=${year}`)).months[month - 1].expense).toBeCloseTo(expected, 2);
  expect((await get(origins, query)).totalExpense).toBeCloseTo(expected, 2);
  expect((await get(fixedVariable, query)).currentMonth.total).toBeCloseTo(expected, 2);
  expect(sum((await get(calendar, query)).days, "total")).toBeCloseTo(expected, 2);
  expect((await get(topMerchants, query)).totalExpenses).toBeCloseTo(expected, 2);
  expect((await get(netWorth, `year=${year}`)).months[month - 1].expense).toBeCloseTo(expected, 2);
  const trends = await get(categoryTrends, `year=${year}`);
  expect(trends.categories.reduce((t: number, c: { monthlyTotals: number[] }) => t + c.monthlyTotals[month - 1], 0)).toBeCloseTo(expected, 2);
  return data;
}

function addPartialBill(year: number, month: number, detailed: boolean) {
  if (detailed) add({ amount: -1000, origin: "Cartão Exemplo", date: noon(year, month, 5) });
  const next = new Date(year, month, 15, 12);
  const entry = add({ description: "Pagamento Fatura - Cartão Exemplo", amount: -400, origin: "Cartão Exemplo", date: noon(year, month, 15), categoryId: null, category: null });
  const carry = add({ description: "Saldo Anterior Fatura - Cartão Exemplo", amount: -660, origin: "Cartão Exemplo", date: next, categoryId: null, category: null });
  db.billPayment.push({
    billYear: year, billMonth: month, origin: "Cartão Exemplo", totalBillAmount: 1000, amountPaid: 400, amountCarried: 600, interestAmount: 60,
    paymentType: "PARTIAL", entryTransactionId: entry.id, carryoverTransactionId: carry.id, linkedTransactionId: null, installmentId: null, installment: null, userId: "user-1",
  });
}

function addPurchase(id: string, firstMonth: number, total: number, amount = 100) {
  const installment = { id, description: `Compra ${id}`, totalInstallments: total, installmentAmount: amount, startDate: noon(2026, firstMonth, 10), userId: "user-1", spaceId: null };
  db.installment.push(installment);
  for (let n = 1; n <= total; n++) {
    add({ description: `Compra ${id} ${n}/${total}`, amount: -amount, date: noon(2026, firstMonth + n - 1, 10), isInstallment: true, installmentId: id, currentInstallment: n, totalInstallments: total, installment });
  }
}

/** Parcelas avulsas (sem grupo) de uma compra que começou em out/2026. */
function addLooseParcels(numbers: number[], total: number, amounts: Record<number, number> = {}) {
  for (const n of numbers) {
    add({
      description: `Loja Exemplo ${n}/${total}`, amount: -(amounts[n] ?? 100), date: new Date(2026, 8 + n, 10, 12), isInstallment: true,
      currentInstallment: n, totalInstallments: total,
    });
  }
}

/** Parcelas de cada mês, a partir de dez/2026, nos três endpoints que projetam. */
async function upcomingParcels() {
  const { months } = await get(projection, "months=6");
  const simulated = (await get(simulationData)).months.slice(0, 6);
  const { upcomingInstallments } = await get(summary, "month=12&year=2026");
  return {
    projection: months.map((month: Row) => month.installmentsTotal),
    simulation: simulated.map((month: Row) => month.installmentsTotal),
    // Próximos três meses, sem o mês corrente.
    summary: upcomingInstallments.map((parcel: Row) => [
      new Date(parcel.date as string).getMonth() + 1, parcel.currentInstallment, parcel.amount,
    ]),
    numbers: months.map((month: { installments: Row[] }) => month.installments.map((item) => `${item.currentInstallment}/${item.totalInstallments}`)),
  };
}

describe("gasto igual em todos os endpoints", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    for (const rows of Object.values(db)) rows.length = 0;
    context.spaceId = null;
  });
  afterEach(() => vi.useRealTimers());

  it("sem categoria, estorno, último dia do mês e parcela em andamento", async () => {
    add({ amount: -500 });
    add({ amount: 200, type: "INCOME", description: "ESTORNO Loja Exemplo", date: noon(2026, 11, 20) });
    add({ amount: 5000, type: "INCOME", description: "Salário", isFixed: true });
    add({ amount: -80, categoryId: null, category: null });
    add({ amount: -90, date: noon(2026, 11, 30) });
    add({ amount: -70, isFixed: true });
    addPurchase("a", 6, 12);
    const data = await expectSameTotal(2026, 11, 500 - 200 + 80 + 90 + 70 + 100);
    expect(data.summary.income).toBe(5000);
    expect(data.refunds).toEqual({ total: 200, count: 1 });
    expect(data.expenseBreakdown).toMatchObject({ current: 470, fixed: 70, inheritedInstallments: 100, debtCost: 0 });
    expect(data.categoryBreakdown).toContainEqual(expect.objectContaining({ categoryId: "uncategorized", categoryName: "Sem categoria", total: 80 }));
  });

  it("pagamento parcial com as compras no banco", async () => {
    addPartialBill(2026, 10, true);
    const october = await expectSameTotal(2026, 10, 1000);
    expect(october.billEvidence).toMatchObject({ hasAdjustment: true, hasUndetailedBills: false });
    const november = await expectSameTotal(2026, 11, 60);
    expect(november.expenseBreakdown.debtCost).toBe(60);
  });

  it("pagamento parcial sem as compras no banco é mantido e sinalizado", async () => {
    addPartialBill(2026, 10, false);
    const october = await expectSameTotal(2026, 10, 400);
    expect(october.billEvidence).toMatchObject({ hasUndetailedBills: true, undetailedTotal: 400 });
    expect(october.monthlyData[5].hasUndetailedBills).toBe(true);
    await expectSameTotal(2026, 11, 660);
  });

  it("fatura lançada como gasto, com o nome do cartão, conta só o que não tem compra gravada", async () => {
    db.origin.push({ name: "Cartão Exemplo", type: "CREDIT_CARD", billingCycleDay: 28, userId: "user-1", spaceId: null });
    add({ amount: -600, origin: "Cartão Exemplo", date: noon(2026, 10, 20) });
    add({ description: "Fatura Exemplo", amount: -870, date: noon(2026, 11, 5), isFixed: true });
    add({ amount: -40, date: noon(2026, 11, 6) });
    await expectSameTotal(2026, 10, 600);
    const november = await expectSameTotal(2026, 11, 270 + 40);
    expect(november.billEvidence).toMatchObject({ hasAdjustment: true, hasUndetailedBills: true, ignoredTotal: 600, undetailedTotal: 270 });
  });

  it("virada de ano", async () => {
    addPartialBill(2025, 12, true);
    add({ amount: -30, date: noon(2025, 12, 31) });
    await expectSameTotal(2025, 12, 1030);
    const january = await expectSameTotal(2026, 1, 60);
    expect(january.comparison.previousMonth.expense).toBe(1030);
  });

  it("mês sem dados", async () => {
    const data = await expectSameTotal(2026, 11, 0);
    expect(data.categoryBreakdown).toEqual([]);
    expect(data.refunds).toEqual({ total: 0, count: 0 });
  });

  it("espaço compartilhado só enxerga os lançamentos do espaço", async () => {
    add({ amount: -999 });
    addPartialBill(2026, 11, true);
    add({ amount: -40, spaceId: "space-1", userId: "user-2" });
    add({ amount: -25, spaceId: "space-1", date: noon(2026, 11, 30), categoryId: null, category: null });
    context.spaceId = "space-1";
    await expectSameTotal(2026, 11, 65);
  });

  it("ignora lançamentos excluídos", async () => {
    add({ amount: -40 });
    add({ amount: -60, deletedAt: new Date() });
    await expectSameTotal(2026, 11, 40);
  });

  describe("projeção de parcelas avulsas", () => {
    const expected = {
      projection: [100, 100, 100, 100, 0, 0],
      simulation: [100, 100, 100, 100, 0, 0],
      summary: [[1, 4, -100], [2, 5, -100], [3, 6, -100]],
      numbers: [["3/6"], ["4/6"], ["5/6"], ["6/6"], [], []],
    };

    it("projeta uma vez por compra, com várias parcelas gravadas", async () => {
      addLooseParcels([1, 2, 3], 6);
      expect(await upcomingParcels()).toEqual(expected);
    });

    it("não repete nem perde parcela futura já gravada", async () => {
      addLooseParcels([1, 2, 3, 4, 5], 6);
      expect(await upcomingParcels()).toEqual(expected);
    });

    it("tem o mesmo resultado que a compra com grupo", async () => {
      addPurchase("a", 10, 6);
      expect(await upcomingParcels()).toEqual(expected);
    });

    it("com uma parcela só, continua projetando o restante", async () => {
      addLooseParcels([3], 6);
      expect(await upcomingParcels()).toEqual(expected);
    });

    it("centavo de arredondamento não vira outra projeção", async () => {
      addLooseParcels([1, 2, 3], 6, { 1: 100.02 });
      expect(await upcomingParcels()).toEqual(expected);
    });

    it("duas compras iguais contam duas vezes", async () => {
      addLooseParcels([1, 2, 3], 6);
      addLooseParcels([1, 2, 3], 6);
      const result = await upcomingParcels();
      expect(result.projection).toEqual([200, 200, 200, 200, 0, 0]);
      expect(result.simulation).toEqual([200, 200, 200, 200, 0, 0]);
      expect(result.summary).toHaveLength(6);
    });

    it("compra quitada não projeta nada", async () => {
      addLooseParcels([1, 2], 2);
      const result = await upcomingParcels();
      expect(result.projection).toEqual([0, 0, 0, 0, 0, 0]);
      expect(result.summary).toEqual([]);
    });

    it("a projeção traz o nome da compra sem o número da parcela anterior", async () => {
      addLooseParcels([3], 6);
      const { upcomingInstallments } = await get(summary, "month=12&year=2026");
      expect(upcomingInstallments.map((parcel: Row) => parcel.description)).toEqual([
        "Loja Exemplo (4/6)", "Loja Exemplo (5/6)", "Loja Exemplo (6/6)",
      ]);
      expect(new Set(upcomingInstallments.map((parcel: Row) => parcel.id)).size).toBe(3);
    });
  });

  describe("projeção com o gasto do dia a dia", () => {
    const addRecurring = (id: string, type: "INCOME" | "EXPENSE", amount: number) =>
      db.recurringExpense.push({
        id, description: id, defaultAmount: amount, dayOfMonth: 5, type, origin: "Conta Exemplo", categoryId: null,
        category: null, isActive: true, autoGenerate: true, userId: "user-1", spaceId: null,
      });

    beforeEach(() => {
      addRecurring("Salário Exemplo", "INCOME", 5000);
      addRecurring("Aluguel Exemplo", "EXPENSE", -3000);
      addPurchase("a", 8, 8);
      for (let month = 6; month <= 11; month++) add({ amount: -2500, date: noon(2026, month, 12) });
      // Entrada única: não se repete nos meses futuros.
      add({ amount: 4000, type: "INCOME", description: "Venda Exemplo", date: noon(2026, 11, 20) });
    });

    it("compromissos cabem na renda, mas com o dia a dia o mês fica negativo", async () => {
      const data = await get(projection, "months=6");
      const january = data.months[1];
      expect(january.recurringExpenses + january.installmentsTotal).toBe(3100);
      expect(january).toMatchObject({
        dayToDayEstimate: 2500, totalIncome: 5000, totalExpenses: 5600, projectedBalance: -600, isNegative: true,
      });
      expect(data.months[0].dayToDayEstimate).toBe(0);
      expect(data.estimate.dayToDay.amount).toBe(2500);
      expect(data.estimate.income).toMatchObject({ amount: 5000, source: "recurring" });
      expect(data.installmentEnds).toEqual([{ description: "Compra a", year: 2027, month: 3, amount: 100 }]);
    });

    it("usa a receita agendada apenas no mês vinculado, sem somar o valor padrão", async () => {
      add({
        description: "Receita ajustada", type: "INCOME", amount: 6200.35, date: noon(2027, 1, 5),
        isFixed: true, recurringExpenseId: "Salário Exemplo",
      });

      const { months, totals } = await get(projection, "months=3");
      expect(months[1]).toMatchObject({
        recurringIncome: 6200.35, totalIncome: 6200.35, projectedBalance: 600.35, isNegative: false,
      });
      expect(months[2]).toMatchObject({ totalIncome: 5000, projectedBalance: -600 });
      expect(totals.netProjectedBalance).toBe(0.35);
    });

    it("não carrega uma receita excepcional quando o mês seguinte vira o atual", async () => {
      for (const [month, amount] of [[11, 5000], [12, 5000], [13, 6200.35]]) {
        add({
          description: "Receita Exemplo", amount, date: noon(2026, month, 5), type: "INCOME",
          isFixed: true, recurringExpenseId: "Salário Exemplo",
        });
      }
      vi.setSystemTime(noon(2027, 2, 1));
      const { months } = await get(projection, "months=2");
      expect(months[0]).toMatchObject({ recurringIncome: 5000, totalIncome: 5000 });
      expect(months[1].totalIncome).toBe(5000);
    });

    it("o simulador parte da mesma base", async () => {
      const data = await get(simulationData);
      expect(data.averageIncome).toBe(5000);
      expect(data.months[1]).toMatchObject({ currentExpenses: 5600, dayToDayEstimate: 2500 });
    });

    it("fixa que varia: Projeção, Simulador e Compromissos usam o mesmo valor nos meses futuros", async () => {
      db.recurringExpense.push({
        id: "energia", description: "Energia Exemplo", defaultAmount: -90, dayOfMonth: 15, type: "EXPENSE", origin: "Conta Exemplo",
        categoryId: null, category: null, isActive: true, autoGenerate: false, userId: "user-1", spaceId: null,
      });
      for (const [month, amount] of [[9, 100], [10, 100], [11, 200]]) {
        add({ description: "Energia Exemplo", amount: -amount, date: noon(2026, month, 15), isFixed: true, recurringExpenseId: "energia" });
      }
      const data = await get(projection, "months=2");
      const january = data.months[1];
      expect(january.recurringItems).toContainEqual({
        description: "Energia Exemplo", amount: 100, type: "EXPENSE", estimate: "valor varia, estimativa pela mediana de 3 meses",
      });
      // O mês corrente segue a última cobrança.
      expect(data.months[0].recurringItems).toContainEqual({ description: "Energia Exemplo", amount: 200, type: "EXPENSE" });
      expect(january.recurringExpenses).toBe(3100);

      const response = await commitments();
      expect(response.status).toBe(200);
      const { months } = await response.json();
      const committed = months.find((month: Row) => month.month === "2027-01");
      expect((committed.fixed as number) + (committed.subscriptions as number)).toBe(january.recurringExpenses);
      expect((await get(simulationData)).months[1].recurringExpenses).toBe(3100);

      // Cobrança já lançada para janeiro vale no próprio mês, nas três telas.
      add({ description: "Energia Exemplo", amount: -219, date: noon(2027, 1, 15), isFixed: true, recurringExpenseId: "energia" });
      const withRecorded = (await get(projection, "months=3")).months;
      expect(withRecorded[1].recurringItems).toContainEqual({ description: "Energia Exemplo", amount: 219, type: "EXPENSE" });
      expect(withRecorded[1].recurringExpenses).toBe(3219);
      expect(withRecorded[2].recurringExpenses).toBe(3100);
      const recordedMonths = (await (await commitments()).json()).months;
      for (const [index, key] of [[1, "2027-01"], [2, "2027-02"]] as const) {
        const month = recordedMonths.find((item: Row) => item.month === key);
        expect((month.fixed as number) + (month.subscriptions as number)).toBe(withRecorded[index].recurringExpenses);
      }
      expect((await get(simulationData)).months[1].recurringExpenses).toBe(3219);
    });

    it("o boleto sem vínculo de uma fixa cadastrada não conta de novo no dia a dia", async () => {
      db.recurringExpense.push({
        id: "aluguel", description: "Aluguel Exemplo", defaultAmount: -3000, dayOfMonth: 10, type: "EXPENSE", origin: "Conta Exemplo",
        categoryId: "moradia", category: null, isActive: true, autoGenerate: false, userId: "user-1", spaceId: null,
      });
      const moradia = { categoryId: "moradia", category: { name: "Moradia", color: "#222222" } };
      for (let month = 6; month <= 11; month++) {
        add({ description: "PAGAMENTO BOLETO BANCO EXEMPLO", amount: -(2990 + month), date: noon(2026, month, 10), ...moradia });
      }
      // Mesma faixa de valor, outra conta: continua no dia a dia.
      add({ description: "Loja Exemplo", amount: -3000, origin: "Cartão Exemplo", date: noon(2026, 11, 3), ...moradia });
      const data = await get(projection, "months=2");
      expect(data.estimate.dayToDay.excluded).toHaveLength(6);
      expect(data.estimate.dayToDay.months.map((month: Row) => month.amount)).toEqual([2500, 2500, 2600, 2500, 2500, 5500]);
      // Os boletos reconhecidos entram no histórico do aluguel: out 3.000 e nov 3.001 são próximos, vale o último.
      expect(data.months[1]).toMatchObject({ recurringExpenses: 6001, dayToDayEstimate: 2500 });
      expect((await get(simulationData)).months[1].dayToDayEstimate).toBe(2500);
    });
  });

  describe("fixa paga por boleto sem vínculo", () => {
    const moradia = { categoryId: "moradia", category: { name: "Moradia", color: "#222222" } };
    const extrato = { origin: "Extrato", ...moradia };
    const rent = [
      { month: 3, amount: 2500, description: "Aluguel", origin: "Boleto", recurringExpenseId: "aluguel" },
      { month: 4, amount: 2480, description: "Aluguel", origin: "Boleto", recurringExpenseId: "aluguel" },
      { month: 6, amount: 2700, description: "Imobiliaria Exemplo Ltda" },
      { month: 7, amount: 2710, description: "Imobiliaria Exemplo Ltda", recurringExpenseId: "aluguel" },
      { month: 8, amount: 2750, description: "Pagamento Boleto BANCO EXEMPLO S.A." },
      { month: 9, amount: 2775, description: "Pagamento Boleto BANCO EXEMPLO S.A." },
      { month: 10, amount: 1950, description: "Pagamento Boleto BANCO EXEMPLO S.A." },
      { month: 11, amount: 2695, description: "Pagamento Boleto BANCO EXEMPLO S.A." },
      { month: 12, amount: 2645, description: "Pagamento Boleto BANCO EXEMPLO S.A." },
    ];

    beforeEach(() => {
      vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
      const recurring = (id: string, description: string, amount: number, dayOfMonth: number, categoryId: string) =>
        db.recurringExpense.push({
          id, description, defaultAmount: -amount, dayOfMonth, type: "EXPENSE", origin: "Extrato", categoryId,
          category: null, isActive: true, autoGenerate: false, userId: "user-1", spaceId: null,
        });
      recurring("aluguel", "IMOBILIARIA EXEMPLO (aluguel)", 2700, 10, "moradia");
      recurring("internet", "Internet Exemplo", 120, 28, "servicos");
      for (const { month, amount, description, origin, recurringExpenseId } of rent) {
        add({ description, amount: -amount, date: noon(2026, month, 10), ...extrato, ...(origin && { origin }), recurringExpenseId: recurringExpenseId ?? null });
      }
      for (let month = 3; month <= 12; month++) {
        // 4.000 de gasto comum, com uma compra pequena em Moradia no mesmo Extrato.
        add({ description: "Mercado Exemplo", amount: -3850, date: noon(2026, month, 3), origin: "Extrato" });
        add({ description: "Loja Material Exemplo", amount: -150, date: noon(2026, month, 20), ...extrato });
        if (month >= 9 && month <= 11) {
          add({ description: "Internet Exemplo", amount: -120, date: noon(2026, month, 28), origin: "Extrato", categoryId: "servicos", category: null, recurringExpenseId: "internet" });
        }
      }
    });

    const rentOf = (month: Row) =>
      (month.recurringItems as Row[]).find((item) => item.description === "IMOBILIARIA EXEMPLO (aluguel)");

    it("o aluguel sai do dia a dia em todos os meses e vale o último pagamento em janeiro", async () => {
      const data = await get(projection, "months=2");
      expect(data.estimate.dayToDay.amount).toBe(4000);
      expect(data.estimate.dayToDay.months.map((month: Row) => month.amount)).toEqual([4000, 4000, 4000, 4000, 4000, 4000]);
      expect(data.estimate.dayToDay.excluded.map((item: Row) => [item.month, item.amount])).toEqual([
        [6, 2700], [8, 2750], [9, 2775], [10, 1950], [11, 2695],
      ]);
      expect(rentOf(data.months[1])).toMatchObject({ amount: 2645 });
      expect(rentOf(data.months[1]).estimate).toBeUndefined();
      // Janeiro: aluguel 2.645 + internet 120 + dia a dia 4.000.
      expect(data.months[1].totalExpenses).toBe(6765);
      expect((await get(simulationData)).months[1].recurringExpenses).toBe(2645 + 120);
    });

    it("dezembro e janeiro batem com Compromissos", async () => {
      const data = await get(projection, "months=2");
      const commitmentsData = await (await commitments()).json();
      const reviewed = new Set((commitmentsData.forecast.reviews as Row[]).map(({ recurringId }) => recurringId));
      const pending = [...commitmentsData.fixed, ...commitmentsData.subscriptions]
        .filter((item: Row) => !reviewed.has(item.id) && !(item.charges as Row[]).some(({ date }) => (date as string).startsWith("2026-12")))
        .reduce((sum: number, item: Row) => sum + (item.monthlyAmount as number), 0);
      // O aluguel parece já pago em dezembro nas duas telas: só a internet ainda vence.
      expect(reviewed.has("aluguel")).toBe(true);
      expect(data.months[0].recurringExpenses).toBe(120);
      expect(pending).toBe(120);
      // Sem parcelas, a API lista só dezembro e a tela soma o valor futuro de cada recorrente.
      expect(commitmentsData.months.find((month: Row) => month.month === "2027-01")).toBeUndefined();
      const january = [...commitmentsData.fixed, ...commitmentsData.subscriptions]
        .reduce((sum: number, item: Row) => sum + (item.futureAmount as number), 0);
      expect(january).toBe(data.months[1].recurringExpenses);
      expect(commitmentsData.fixed.find((item: Row) => item.id === "aluguel").futureAmount).toBe(2645);
    });

    it("trava de coerência: o próximo mês fica entre o menor e o maior total dos meses fechados", async () => {
      const data = await get(projection, "months=2");
      const { months } = await get(annual, "year=2026");
      const closed = data.estimate.dayToDay.months.map((month: Row) => months[(month.month as number) - 1].expense as number);
      const next = data.months[1].totalExpenses;
      expect(next).toBeGreaterThanOrEqual(Math.min(...closed));
      expect(next).toBeLessThanOrEqual(Math.max(...closed));
    });
  });

  describe("recorrente que é fatura de cartão", () => {
    const addRecurring = (description: string, amount: number) =>
      db.recurringExpense.push({
        id: description, description, defaultAmount: amount, dayOfMonth: 28, type: "EXPENSE", origin: "Conta Exemplo", categoryId: null,
        category: null, isActive: true, autoGenerate: true, userId: "user-1", spaceId: null,
      });
    /** Recorrentes de despesa em dez/2026 e no mês seguinte, nos três endpoints. */
    async function projected() {
      const { months } = await get(projection, "months=2");
      const simulated = (await get(simulationData)).months;
      const insight = await get(insightProjection, "month=12&year=2026");
      return {
        projection: months.map((month: Row) => month.recurringExpenses),
        simulation: simulated.slice(0, 2).map((month: Row) => month.recurringExpenses),
        insight: insight.pendingTotal,
      };
    }
    const only = (amount: number) => ({ projection: [amount, amount], simulation: [amount, amount], insight: amount });

    beforeEach(() => {
      db.origin.push(
        { name: "Cartão Exemplo", type: "CREDIT_CARD", billingCycleDay: 28, userId: "user-1", spaceId: null },
        { name: "Conta Exemplo", type: "DEBIT", billingCycleDay: null, userId: "user-1", spaceId: null }
      );
      addRecurring("Aluguel", 1000);
    });

    it.each(["Fatura Exemplo", "Pagamento Fatura Exemplo", "Fatura do cartão"])("%s não soma quando as compras estão gravadas", async (description) => {
      add({ origin: "Cartão Exemplo", date: noon(2026, 11, 20) });
      addRecurring(description, 900);
      expect(await projected()).toEqual(only(1000));
    });

    it("sem compras recentes gravadas continua somando", async () => {
      add({ origin: "Cartão Exemplo", date: noon(2026, 9, 20) });
      addRecurring("Fatura Exemplo", 900);
      expect(await projected()).toEqual(only(1900));
    });

    it("receita com nome de fatura não é fatura de cartão", async () => {
      add({ origin: "Cartão Exemplo", date: noon(2026, 11, 20) });
      addRecurring("Fatura Exemplo", 900);
      db.recurringExpense[1].type = "INCOME";
      expect((await get(projection, "months=2")).months.map((month: Row) => month.recurringIncome)).toEqual([900, 900]);
    });

    it("fatura de internet continua somando", async () => {
      add({ origin: "Cartão Exemplo", date: noon(2026, 11, 20) });
      addRecurring("Fatura de internet", 90);
      expect(await projected()).toEqual(only(1090));
    });
  });

  describe("comparação até o mesmo dia", () => {
    it("no mês corrente usa os dois meses até o dia de hoje", async () => {
      add({ amount: -100, date: noon(2026, 11, 22) });
      add({ amount: -900, date: noon(2026, 11, 23) });
      add({ amount: -150, date: noon(2026, 12, 22) });
      add({ amount: -300, date: noon(2026, 12, 28) });
      const data = await get(summary, "month=12&year=2026");
      expect(data.comparison.monthToDate).toMatchObject({ day: 22, previousDay: 22, expense: { current: 150, previous: 100, change: 50 } });
      expect(data.comparison.previousMonth.expense).toBe(1000);
    });

    it("às 22h de Brasília do último dia ainda é o mês corrente", async () => {
      vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
      add({ amount: -100, date: noon(2026, 11, 30) });
      const data = await get(summary, "month=12&year=2026");
      expect(data.comparison.monthToDate).toMatchObject({ day: 31, previousDay: 30, expense: { previous: 100 } });
    });

    it("não existe em mês fechado", async () => {
      expect((await get(summary, "month=11&year=2026")).comparison.monthToDate).toBeNull();
    });
  });

  it("parcelas futuras gravadas não contam como pagas nem como compras", async () => {
    addPurchase("a", 6, 12);
    addPurchase("b", 12, 3, 50);
    const report = await get(installmentsReport);
    expect(report.summary).toEqual({ activeCount: 2, monthlyTotal: 150, totalRemaining: 600 });
    expect(report.installments[0]).toMatchObject({ paidInstallments: 7, totalInstallments: 12, isActive: true });
    expect(report.timeline[0]).toEqual({ monthLabel: "Dez/26", total: 150 });
    expect(report.timeline[3]).toEqual({ monthLabel: "Mar/27", total: 100 });
    const score = await get(financialScore, "month=12&year=2026");
    expect(score.factors.installmentLoad.value).toBe(2);
  });

  it("o último dia do mês entra em projeção, recorrentes pendentes e gastos incomuns", async () => {
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    db.recurringExpense.push({ id: "rec", description: "Aluguel", autoGenerate: false, isActive: true, type: "EXPENSE", defaultAmount: 70, dayOfMonth: 30, userId: "user-1" });
    add({ id: "last", amount: -900, date: noon(2026, 11, 30), recurringExpenseId: "rec" });
    add({ amount: -100, date: noon(2026, 10, 31) });
    add({ amount: -100, date: noon(2026, 9, 30) });
    expect((await get(pendingRecurring, "month=11&year=2026")).count).toBe(0);
    expect((await get(projection)).months[0].actualExpenses).toBe(900);
    expect((await get(insightProjection, "month=11&year=2026")).projectedTotal).toBe(900);
    const { transactions } = await get(unusual, "month=11&year=2026");
    expect(transactions).toEqual([expect.objectContaining({ id: "last", categoryAverage: 100 })]);
  });

  it("projeção do mês corrente fecha com o total gravado no resumo", async () => {
    add({ amount: -100, date: noon(2026, 12, 10) });
    add({ amount: -40, date: noon(2026, 12, 28), isFixed: true });
    addPurchase("a", 11, 3);
    const { summary: totals } = await get(summary, "month=12&year=2026");
    expect((await get(insightProjection, "month=12&year=2026")).projectedTotal).toBe(totals.expense);
  });

  it("alerta de orçamento usa o mesmo gasto líquido do resumo", async () => {
    db.budget.push({ categoryId: "compras", amount: 100, isActive: true, category: compras, userId: "user-1" });
    add({ amount: -100, date: noon(2026, 12, 10) });
    expect((await get(alerts)).alertCount).toBe(1);
    add({ amount: 50, type: "INCOME", description: "ESTORNO", date: noon(2026, 12, 12) });
    expect((await get(alerts)).alertCount).toBe(0);
    expect((await get(summary, "month=12&year=2026")).budgetAlerts).toEqual([]);
  });

  it("/api/transactions aceita categoryId=uncategorized", async () => {
    add();
    const loose = add({ categoryId: null, category: null });
    const rows = await get(transactionsRoute, "month=11&year=2026&categoryId=uncategorized");
    expect(rows.map((row: Row) => row.id)).toEqual([loose.id]);
  });
});
