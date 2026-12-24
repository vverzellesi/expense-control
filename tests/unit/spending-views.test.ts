import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Visão do mês e exploração de gastos contra /api/summary e os alertas que já existem.
 * O banco é um arquivo em memória que aplica os filtros de verdade.
 */
type Row = Record<string, unknown>;
type Role = "ADMIN" | "MEMBER" | "LIMITED";

const { db, context, calls } = vi.hoisted(() => ({
  db: {
    transaction: [] as Row[],
    billPayment: [] as Row[],
    origin: [] as Row[],
    budget: [] as Row[],
    settings: [] as Row[],
    savingsHistory: [] as Row[],
  } as Record<string, Row[]>,
  context: { userId: "user-1", spaceId: null as string | null, role: "ADMIN" as string, error: null as string | null },
  calls: [] as string[],
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/auth-utils", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth-utils")>();
  const { SpacePermissions } = await import("@/lib/space-context");
  return {
    ...original,
    getAuthContext: vi.fn(async () => {
      if (context.error) throw new Error(context.error);
      return {
        userId: context.userId,
        spaceId: context.spaceId,
        permissions: context.spaceId ? new SpacePermissions(context.role as Role) : null,
        ownerFilter: context.spaceId ? { spaceId: context.spaceId } : { userId: context.userId },
      };
    }),
  };
});

vi.mock("@/lib/db", () => {
  const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);
  const matches = (row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([field, condition]) => {
      if (condition === undefined || field === "user") return true;
      if (field === "OR") return (condition as Row[]).some((option) => matches(row, option));
      const value = comparable(row[field] ?? null) as number;
      if (condition === null || typeof condition !== "object" || condition instanceof Date) {
        return value === comparable(condition);
      }
      return Object.entries(condition).every(([operator, raw]) => {
        const expected = comparable(raw) as number;
        if (operator === "in") return (raw as unknown[]).includes(row[field]);
        if (operator === "not") return value !== expected;
        if (operator === "gte") return value >= expected;
        if (operator === "lte") return value <= expected;
        if (operator === "gt") return value > expected;
        throw new Error("operador não suportado no teste: " + operator);
      });
    });
  const model = (name: string) => ({
    findMany: async ({ where }: { where?: Row } = {}) => {
      calls.push(name);
      return (db[name] ?? []).filter((row) => matches(row, where));
    },
    findFirst: async ({ where }: { where: Row }) => {
      calls.push(name + ".latest");
      return db[name].filter(row => matches(row, where))
        .sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt))[0] ?? null;
    },
    findUniqueOrThrow: async () => ({ createdBy: "criador" }),
    findUnique: async ({ where }: { where: { key_userId: Row } }) => {
      calls.push(name);
      return (db[name] ?? []).find((row) => matches(row, where.key_userId)) ?? null;
    },
    upsert: async () => ({}),
  });
  return { default: new Proxy({}, { get: (_target, name: string) => model(name) }) };
});

import { GET as summary } from "@/app/api/summary/route";
import { GET as unusual } from "@/app/api/transactions/unusual/route";
import { GET as duplicates } from "@/app/api/insights/duplicates/route";
import { GET as transactionsRoute } from "@/app/api/transactions/route";
import { GET as monthRoute } from "@/app/api/spending/month/route";
import { GET as exploreRoute } from "@/app/api/spending/explore/route";
import type { CalendarOverview, MonthOverview } from "@/lib/spending-views/month";
import type { SpendingAlert } from "@/lib/spending-views/alerts";
import type { ExploreGroupRow, ExplorePurchaseRow, ExploreResult } from "@/lib/spending-views/explore";

const CATEGORIES: Record<string, { name: string; color: string }> = {
  compras: { name: "Compras", color: "#111111" },
  lazer: { name: "Lazer", color: "#222222" },
  mercado: { name: "Mercado", color: "#333333" },
};
const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);

function add(overrides: Row = {}): Row {
  const categoryId = overrides.categoryId === undefined ? "compras" : (overrides.categoryId as string | null);
  const row: Row = {
    id: "t" + (db.transaction.length + 1), description: "Loja Exemplo", amount: -100, date: noon(2026, 11, 10), type: "EXPENSE",
    origin: "Conta Exemplo", isFixed: false, isInstallment: false, installmentId: null, currentInstallment: null, totalInstallments: null,
    recurringExpenseId: null, installment: null, investmentTransaction: null, pluggyLinks: [], deletedAt: null, isPrivate: false, userId: "user-1",
    spaceId: null, createdByUserId: "user-1", ...overrides, categoryId, category: categoryId ? CATEGORIES[categoryId] : null,
  };
  db.transaction.push(row);
  return row;
}

function addPurchase(id: string, year: number, firstMonth: number, total: number, amount = 100, overrides: Row = {}) {
  const installment = { startDate: noon(year, firstMonth, 10), totalInstallments: total };
  for (let n = 1; n <= total; n++) {
    add({
      description: "Compra " + id + " " + n + "/" + total, amount: -amount, date: noon(year, firstMonth + n - 1, 10), isInstallment: true,
      installmentId: id, currentInstallment: n, totalInstallments: total, installment, ...overrides,
    });
  }
}

function addPartialBill(year: number, month: number) {
  add({ amount: -1000, origin: "Cartão Exemplo", date: noon(year, month, 5) });
  const entry = add({ description: "Pagamento Fatura - Cartão Exemplo", amount: -400, origin: "Cartão Exemplo", date: noon(year, month, 15), categoryId: null });
  const carry = add({ description: "Saldo Anterior Fatura - Cartão Exemplo", amount: -660, origin: "Cartão Exemplo", date: noon(year, month + 1, 15), categoryId: null });
  db.billPayment.push({
    billYear: year, billMonth: month, origin: "Cartão Exemplo", totalBillAmount: 1000, amountPaid: 400, amountCarried: 600, interestAmount: 60,
    paymentType: "PARTIAL", entryTransactionId: entry.id, carryoverTransactionId: carry.id, linkedTransactionId: null, installmentId: null,
    installment: null, userId: "user-1",
  });
}

const addBudget = (categoryId: string, amount: number, overrides: Row = {}) =>
  db.budget.push({ categoryId, amount, isActive: true, category: CATEGORIES[categoryId], userId: "user-1", spaceId: null, ...overrides });

async function call(handler: unknown, query = "", status = 200) {
  const response = await (handler as (request: NextRequest) => Promise<Response>)(new NextRequest("http://localhost/api?" + query));
  expect(response.status).toBe(status);
  return response.json();
}
const month = (year: number, m: number): Promise<CalendarOverview> => call(monthRoute, "month=" + m + "&year=" + year);
const explore = (params: Record<string, string>): Promise<ExploreResult> => call(exploreRoute, new URLSearchParams(params).toString());

const cents = (value: number) => Math.round(value * 100);
const sum = (values: number[]) => values.reduce((total, value) => total + cents(value), 0) / 100;
const groups = (result: ExploreResult) => result.rows as ExploreGroupRow[];
const purchases = (result: ExploreResult) => result.rows as ExplorePurchaseRow[];

/** Percorre os três níveis e confere cada soma com o nível acima e com o resumo. */
async function expectConsistentMonth(year: number, m: number) {
  const data = await call(summary, "month=" + m + "&year=" + year);
  const view = await month(year, m);
  const expense = data.comparison.monthToDate?.expense.current ?? data.summary.expense;
  const income = data.comparison.monthToDate?.income.current ?? data.summary.income;
  expect(view.totals).toMatchObject({ expense, income, balance: sum([income, -expense]) });
  expect(view.refunds).toEqual(data.refunds);
  expect(view.billEvidence).toEqual(data.billEvidence);
  expect(view.comparison.previousMonth.expense).toBe(data.comparison.previousMonth.expense);
  if (data.comparison.monthToDate) {
    const { current, previous } = data.comparison.monthToDate.expense;
    expect(view.comparison.expense).toMatchObject({ current, previous });
  } else {
    expect(view.comparison.expense).toMatchObject({ current: data.summary.expense, previous: data.comparison.previousMonth.expense });
  }
  expectDriversToMatch(view);

  const period = { month: String(m), year: String(year) };
  const top = await explore(period);
  expect(top.level).toBe("category");
  expect(top.total).toBe(expense);
  expect(sum(groups(top).map((row) => row.total))).toBe(top.total);
  expect(top.comparison).toMatchObject(view.comparison.expense);
  for (const category of groups(top)) {
    const middle = await explore({ ...period, categoryId: category.key });
    expect(middle.level).toBe("merchant");
    expect(middle.total).toBe(category.total);
    expect(sum(groups(middle).map((row) => row.total))).toBe(category.total);
    expect(sum(groups(middle).map((row) => row.comparison.difference))).toBe(category.comparison.difference);
    for (const merchant of groups(middle)) {
      const bottom = await explore({ ...period, categoryId: category.key, merchant: merchant.key });
      expect(bottom.level).toBe("transaction");
      expect(bottom.total).toBe(merchant.total);
      expect(sum(purchases(bottom).map((row) => row.total))).toBe(merchant.total);
      for (const row of purchases(bottom)) expect(sum(row.entries.map((entry) => entry.amount))).toBe(row.total);
    }
  }

  const byOrigin = await explore({ ...period, level: "origin" });
  expect(byOrigin.total).toBe(top.total);
  expect(byOrigin.count).toBe(top.count);
  expect(byOrigin.comparison).toEqual(top.comparison);
  expect(sum(groups(byOrigin).map((row) => row.total))).toBe(top.total);
  expect(sum(groups(byOrigin).map((row) => row.comparison.difference))).toBe(top.comparison.difference);
  for (const origin of groups(byOrigin)) {
    expect(origin).toMatchObject({ name: origin.key, color: null });
    const inside = await explore({ ...period, origin: origin.key });
    expect(inside.total).toBe(origin.total);
    expect(inside.comparison).toEqual(origin.comparison);
    expect(sum(groups(inside).map((row) => row.total))).toBe(origin.total);
  }
  return { data, view, top };
}

function expectDriversToMatch(view: MonthOverview) {
  expect(sum(view.drivers.map((driver) => driver.difference))).toBe(view.comparison.expense.difference);
  for (const driver of view.drivers) {
    expect(sum([...driver.merchants.map((merchant) => merchant.difference), driver.otherMerchants.difference])).toBe(driver.difference);
  }
}

const ofType = <T extends SpendingAlert["type"]>(alerts: SpendingAlert[], type: T) =>
  alerts.filter((alert): alert is Extract<SpendingAlert, { type: T }> => alert.type === type);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
  for (const rows of Object.values(db)) rows.length = 0;
  Object.assign(context, { userId: "user-1", spaceId: null, role: "ADMIN", error: null });
  calls.length = 0;
});
afterEach(() => { vi.useRealTimers(); });

describe("somas iguais em todos os níveis e no resumo", () => {
  it("estorno, sem categoria, parcelas, centavos e último dia do mês", async () => {
    add({ amount: -500.1 });
    add({ amount: 200.05, type: "INCOME", description: "ESTORNO Loja Exemplo", date: noon(2026, 11, 20) });
    add({ amount: 5000, type: "INCOME", description: "Salário", isFixed: true });
    add({ amount: -0.1, categoryId: null, description: "Avulso" });
    add({ amount: -0.2, categoryId: null, description: "Avulso" });
    add({ amount: -90, date: noon(2026, 11, 30), categoryId: "lazer", description: "Cinema Exemplo" });
    add({ amount: -75.33, date: noon(2026, 10, 31), categoryId: "lazer", description: "Cinema Exemplo" });
    add({ amount: -60, date: noon(2026, 10, 3), categoryId: "mercado", description: "Mercado Exemplo" });
    addPurchase("a", 2026, 6, 12, 33.33, { origin: "Cartão Exemplo" });
    const { view, top } = await expectConsistentMonth(2026, 11);
    expect(view.totals).toMatchObject({ expense: 423.68, income: 5000, balance: 4576.32 });
    expect(groups(top).map((row) => row.key)).toContain("uncategorized");
    // Categoria que só teve gasto antes continua na lista, com total zero.
    expect(groups(top).find((row) => row.key === "mercado")).toMatchObject({ total: 0, comparison: { previous: 60, difference: -60, change: -100 } });
  });

  it("fatura paga em parte, com juros no mês seguinte", async () => {
    addPartialBill(2026, 10);
    await expectConsistentMonth(2026, 10);
    const { view } = await expectConsistentMonth(2026, 11);
    expect(view.totals.expense).toBe(60);
  });

  it("virada de ano", async () => {
    add({ amount: -30, date: noon(2025, 12, 31) });
    add({ amount: -45, date: noon(2026, 1, 1) });
    const { view } = await expectConsistentMonth(2026, 1);
    expect(view.comparison).toMatchObject({ previousMonth: { month: 12, year: 2025, expense: 30 }, expense: { current: 45, previous: 30, difference: 15, change: 50 } });
  });

  it("mês vazio", async () => {
    const { view, top } = await expectConsistentMonth(2026, 3);
    expect(view).toMatchObject({ totals: { expense: 0, income: 0, balance: 0 }, drivers: [], alerts: [] });
    expect(view.comparison.expense).toEqual({ current: 0, previous: 0, difference: 0, change: null });
    expect(view.daily).toHaveLength(31);
    expect(top.rows).toEqual([]);
    expect(top.series).toHaveLength(6);
  });

  it("mês futuro mostra o que já está gravado e compara meses inteiros", async () => {
    addPurchase("a", 2026, 12, 4, 50);
    add({ amount: -20, date: noon(2027, 1, 5) });
    const { view } = await expectConsistentMonth(2027, 2);
    expect(view.period.status).toBe("future");
    expect(view.totals).toMatchObject({ expense: 50, expenseToDate: 0, expenseScheduled: 50 });
    expect(view.comparison).toMatchObject({ basis: "fullMonth", expense: { current: 50, previous: 70 } });
  });

  it("mês corrente com lançamentos futuros", async () => {
    add({ amount: -100, date: noon(2026, 11, 22) });
    add({ amount: -900, date: noon(2026, 11, 23) });
    add({ amount: -150, date: noon(2026, 12, 22) });
    add({ amount: -300, date: noon(2026, 12, 28), description: "Agendado" });
    const { view, top } = await expectConsistentMonth(2026, 12);
    expect(view.totals).toMatchObject({ expense: 150, expenseToDate: 150, expenseScheduled: 300 });
    expect(top.scheduled).toBe(300);
    expect(view.comparison).toMatchObject({ basis: "sameDay", throughDay: 22, previousThroughDay: 22, expense: { current: 150, previous: 100, difference: 50, change: 50 } });
    expect(groups(top)[0]).toMatchObject({ total: 150, comparison: { current: 150, previous: 100 } });
  });
});

describe("acumulado por dia", () => {
  it("soma dia a dia e fecha com os totais, mesmo em meses de tamanhos diferentes", async () => {
    add({ amount: -10, date: noon(2026, 1, 1) });
    add({ amount: -5, date: noon(2026, 1, 31) });
    add({ amount: -7, date: noon(2026, 2, 2) });
    add({ amount: 3, type: "INCOME", description: "ESTORNO", date: noon(2026, 2, 28) });
    const february = await month(2026, 2);
    expect(february.daily).toHaveLength(31);
    expect(february.daily[0]).toEqual({ day: 1, current: 0, previous: 10 });
    expect(february.daily[1]).toEqual({ day: 2, current: 7, previous: 10 });
    expect(february.daily[27]).toEqual({ day: 28, current: 4, previous: 10 });
    expect(february.daily[28]).toEqual({ day: 29, current: null, previous: 10 });
    expect(february.daily[30]).toEqual({ day: 31, current: null, previous: 15 });
    const march = await month(2026, 3);
    expect(march.daily).toHaveLength(31);
    expect(march.daily[27].previous).toBe(4);
    expect(march.daily[28].previous).toBeNull();
  });

  it("no mês corrente para no dia de hoje nos dois meses", async () => {
    add({ amount: -100, date: noon(2026, 11, 22) });
    add({ amount: -900, date: noon(2026, 11, 23) });
    add({ amount: -300, date: noon(2026, 12, 28) });
    const { daily } = await month(2026, 12);
    expect(daily).toHaveLength(22);
    expect(daily[21]).toEqual({ day: 22, current: 0, previous: 100 });
  });

  it("31 de março corrente compara com fevereiro inteiro", async () => {
    vi.setSystemTime(new Date("2026-03-31T15:00:00Z"));
    add({ amount: -40, date: noon(2026, 2, 28) });
    add({ amount: -60, date: noon(2026, 3, 31) });
    const { view } = await expectConsistentMonth(2026, 3);
    expect(view.comparison).toMatchObject({ throughDay: 31, previousThroughDay: 28, expense: { current: 60, previous: 40 } });
    expect(view.daily).toHaveLength(31);
    expect(view.daily[30]).toEqual({ day: 31, current: 60, previous: null });
  });

  it("às 22h de Brasília do último dia ainda é o mês corrente", async () => {
    vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
    const view = await call(monthRoute);
    expect(view.period).toMatchObject({ month: 12, year: 2026, status: "current" });
  });
});

describe("motivos da diferença", () => {
  it("ordena por peso, limita os estabelecimentos e fecha com o restante", async () => {
    for (let i = 1; i <= 8; i++) add({ amount: -i * 10, description: "Loja " + String.fromCharCode(64 + i) });
    add({ amount: -500, date: noon(2026, 10, 10), categoryId: "lazer", description: "Show Exemplo" });
    add({ amount: -70, categoryId: "mercado", description: "Mercado Exemplo" });
    add({ amount: -70, categoryId: "mercado", description: "Mercado Exemplo", date: noon(2026, 10, 2) });
    const view = await month(2026, 11);
    expect(view.drivers.map((driver) => [driver.categoryId, driver.difference])).toEqual([["lazer", -500], ["compras", 360]]);
    expect(view.drivers[1].merchants.map((merchant) => merchant.merchant)).toEqual(["Loja H", "Loja G", "Loja F", "Loja E", "Loja D"]);
    expect(view.drivers[1].otherMerchants).toEqual({ count: 3, difference: 60 });
    expectDriversToMatch(view);
  });
});

describe("alertas", () => {
  it("lista única ordenada pelo impacto", async () => {
    addBudget("lazer", 100);
    add({ amount: -130, categoryId: "lazer", description: "Cinema Exemplo" });
    add({ amount: -45, categoryId: "mercado", description: "Mercado Exemplo" });
    add({ amount: -45, categoryId: "mercado", description: "Mercado Exemplo", date: noon(2026, 11, 12) });
    add({ amount: -80, categoryId: null, description: "Avulso" });
    for (const m of [9, 10]) add({ amount: -100, date: noon(2026, m, 5) });
    add({ amount: -900 });
    const { alerts } = await month(2026, 11);
    expect(alerts.map((alert) => [alert.type, alert.impact])).toEqual([
      ["unusual", 800], ["uncategorized", 80], ["duplicate", 45], ["overBudget", 30],
    ]);
    expect(new Set(alerts.map((alert) => alert.id)).size).toBe(4);
  });

  it("usa as mesmas regras das rotas de gasto incomum e de duplicadas", async () => {
    for (const m of [8, 10]) add({ amount: -100, date: noon(2026, m, 5), categoryId: "lazer" });
    add({ amount: -201, categoryId: "lazer", description: "Show Exemplo" });
    add({ amount: -200, categoryId: "lazer", description: "No limite" });
    add({ amount: -900, categoryId: "mercado", description: "Sem histórico" });
    add({ amount: -30, description: "IFD*Lanche Exemplo" });
    add({ amount: -30, description: "Lanche Exemplo", date: noon(2026, 11, 25) });
    addPurchase("a", 2026, 11, 2, 15);
    const { alerts } = await month(2026, 11);
    const fromUnusual = await call(unusual, "month=11&year=2026");
    const fromDuplicates = await call(duplicates, "month=11&year=2026");
    expect(ofType(alerts, "unusual").map((a) => [a.transaction.id, a.categoryAverage])).toEqual(
      fromUnusual.transactions.map((t: Row) => [t.id, t.categoryAverage])
    );
    expect(ofType(alerts, "unusual")).toHaveLength(1);
    expect(ofType(alerts, "duplicate").map((a) => [a.merchant, a.amount, a.count])).toEqual(
      fromDuplicates.duplicates.map((d: Row) => [d.merchant, d.amount, d.count])
    );
    expect(ofType(alerts, "duplicate")).toHaveLength(1);
  });

  it("gasto incomum que está em orçamento estourado aparece só dentro do alerta do orçamento", async () => {
    addBudget("compras", 500);
    for (const m of [9, 10]) add({ amount: -100, date: noon(2026, m, 5) });
    const big = add({ amount: -900 });
    const { alerts } = await month(2026, 11);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "overBudget", impact: 400, budgetAmount: 500, spent: 900, unusualTransactions: [{ id: big.id, amount: 900 }] });
  });

  it("cobrança duplicada não aparece também como gasto incomum", async () => {
    addBudget("compras", 500);
    for (const m of [9, 10]) add({ amount: -100, date: noon(2026, m, 5) });
    add({ amount: -900 });
    add({ amount: -900, date: noon(2026, 11, 12) });
    const { alerts } = await month(2026, 11);
    expect(alerts.map((alert) => alert.type)).toEqual(["overBudget", "duplicate"]);
    expect(ofType(alerts, "overBudget")[0].unusualTransactions).toEqual([]);
  });

  it("estorno tira o orçamento do vermelho", async () => {
    addBudget("compras", 100);
    add({ amount: -150 });
    add({ amount: 60, type: "INCOME", description: "ESTORNO Loja Exemplo" });
    expect((await month(2026, 11)).alerts).toEqual([]);
  });

  it("pagamentos de fatura com as compras gravadas não viram duplicada nem gasto sem categoria", async () => {
    add({ amount: -300, origin: "Cartão Exemplo", date: noon(2026, 11, 5) });
    db.origin.push({ name: "Cartão Exemplo", type: "CREDIT_CARD", billingCycleDay: 13, userId: "user-1", spaceId: null });
    for (const day of [15, 16]) add({ description: "Pagamento Fatura", amount: -300, origin: "Cartão Exemplo", date: noon(2026, 11, day), categoryId: null });
    const { view } = await expectConsistentMonth(2026, 11);
    expect(view.totals.expense).toBe(300);
    expect(view.alerts).toEqual([]);
  });

  it("orçamento zerado ou inativo não gera alerta", async () => {
    addBudget("compras", 0);
    addBudget("lazer", 10, { isActive: false });
    add({ amount: -150 });
    add({ amount: -150, categoryId: "lazer", description: "Cinema Exemplo" });
    expect((await month(2026, 11)).alerts).toEqual([]);
  });
});

describe("exploração", () => {
  it("junta as parcelas da mesma compra, com e sem grupo no banco", async () => {
    addPurchase("a", 2026, 9, 3, 100);
    addPurchase("b", 2026, 9, 3, 50, { installmentId: null, installment: null });
    add({ amount: 20, type: "INCOME", description: "ESTORNO Compra a", date: noon(2026, 11, 12) });
    const result = await explore({ startDate: "2026-09-01", endDate: "2026-11-30", level: "transaction" });
    expect(result.total).toBe(430);
    expect(purchases(result)).toHaveLength(3);
    expect(purchases(result)[0]).toMatchObject({ kind: "installment", description: "Compra a", total: 300, installment: { totalInstallments: 3 } });
    expect(purchases(result)[0].entries.map((entry) => entry.installmentNumber)).toEqual([1, 2, 3]);
    expect(purchases(result)[1]).toMatchObject({ kind: "installment", description: "Compra b", total: 150 });
    expect(purchases(result)[2]).toMatchObject({ kind: "refund", total: -20 });
  });

  it("filtra por origem e combina com os outros filtros", async () => {
    add({ amount: -10, origin: "Cartão A" });
    add({ amount: -20, origin: "Cartão B" });
    add({ amount: -40, origin: "Cartão C", categoryId: "lazer" });
    const period = "month=11&year=2026";
    expect((await call(exploreRoute, period + "&origin=" + encodeURIComponent("Cartão A"))).total).toBe(10);
    const both = "&origin=" + encodeURIComponent("Cartão A") + "&origin=" + encodeURIComponent("Cartão C");
    expect((await call(exploreRoute, period + both)).total).toBe(50);
    expect((await call(exploreRoute, period + both + "&categoryId=lazer")).total).toBe(40);
  });

  it("série mensal acompanha o item selecionado e o resumo", async () => {
    add({ amount: -10, date: noon(2025, 12, 31) });
    add({ amount: -20, date: noon(2026, 1, 31) });
    add({ amount: -99, date: noon(2026, 1, 15), categoryId: "lazer" });
    const all = await explore({ month: "2", year: "2026" });
    const data = await call(summary, "month=2&year=2026");
    expect(all.series.map((point) => point.total)).toEqual(data.monthlyData.map((point: Row) => point.expense));
    const selected = await explore({ month: "2", year: "2026", categoryId: "compras", merchant: "Loja Exemplo", seriesMonths: "3" });
    expect(selected.series).toEqual([
      { month: 12, year: 2025, total: 10, status: "closed", hasAdjustment: false, hasUndetailedBills: false },
      { month: 1, year: 2026, total: 20, status: "closed", hasAdjustment: false, hasUndetailedBills: false },
      { month: 2, year: 2026, total: 0, status: "closed", hasAdjustment: false, hasUndetailedBills: false },
    ]);
    expect((await explore({ month: "2", year: "2026", seriesMonths: "0" })).series).toEqual([]);
  });

  it("período livre compara com o período anterior equivalente", async () => {
    add({ amount: -10, date: noon(2026, 11, 3) });
    add({ amount: -20, date: noon(2026, 11, 9) });
    add({ amount: -40, date: noon(2026, 11, 10) });
    const week = await explore({ startDate: "2026-11-10", endDate: "2026-11-16" });
    expect(week.period).toMatchObject({ startDate: "2026-11-10", endDate: "2026-11-16", previousStartDate: "2026-11-03", previousEndDate: "2026-11-09" });
    expect(week.comparison).toEqual({ current: 40, previous: 30, difference: 10, change: 33.33 });
  });

  it("todas as formas de período devolvem 400 quando inválidas", async () => {
    for (const query of [
      "month=13&year=2026", "month=11", "month=abc&year=2026", "month=11.5&year=2026", "startDate=2026-11-01", "startDate=2026-02-30&endDate=2026-03-10",
      "startDate=2026-11-10&endDate=2026-11-01", "startDate=2020-01-01&endDate=2026-01-01", "month=11&year=2026&startDate=2026-11-01&endDate=2026-11-02",
      "month=11&year=2026&level=outro", "month=11&year=2026&seriesMonths=99", "month=11&year=2026&seriesMonths=",
    ]) {
      expect((await call(exploreRoute, query, 400)).error).toEqual(expect.any(String));
    }
    await call(monthRoute, "month=0&year=2026", 400);
  });
});

describe("acesso", () => {
  beforeEach(() => {
    add({ amount: -999 });
    add({ amount: -40, spaceId: "space-1", userId: "user-2", createdByUserId: "user-2", description: "Loja do outro membro" });
    add({ amount: -25, spaceId: "space-1", categoryId: null });
    add({ amount: 3000, type: "INCOME", description: "Salário", isFixed: true, spaceId: "space-1", userId: "user-2", createdByUserId: "user-2" });
    addBudget("compras", 10, { spaceId: "space-1" });
  });

  it("espaço compartilhado só enxerga os lançamentos do espaço", async () => {
    context.spaceId = "space-1";
    for (const role of ["ADMIN", "MEMBER"]) {
      context.role = role;
      const { view } = await expectConsistentMonth(2026, 11);
      expect(view.totals).toMatchObject({ expense: 65, income: 3000 });
      expect(ofType(view.alerts, "overBudget")).toHaveLength(1);
    }
  });

  it("não infere renda ou compras privadas do outro membro nem pela fatura nomeada", async () => {
    Object.assign(context, { spaceId: "space-1", role: "ADMIN" });
    const secret = { spaceId: "space-1", userId: "user-2", createdByUserId: "user-2", isPrivate: true };
    db.origin.push({ spaceId: "space-1", name: "Cartão Aurora", type: "CREDIT_CARD", billingCycleDay: 20 });
    add({ spaceId: "space-1", amount: -110, description: "Fatura Aurora", date: noon(2026, 11, 24) });
    add({ ...secret, description: "Renda privada", type: "INCOME", amount: 1000 });
    add({ ...secret, description: "Loja privada", origin: "Cartão Aurora", amount: -90 });
    const view = await month(2026, 11);
    expect(view.totals).toMatchObject({ expense: 175, income: 3000 });
    expect(view.billEvidence).toMatchObject({ ignoredTotal: 0, undetailedTotal: 110 });
    const list = await explore({ month: "11", year: "2026", level: "transaction" });
    expect(list.total).toBe(view.totals.expense);
    expect(JSON.stringify([view, list])).not.toMatch(/Renda privada|Loja privada/);
  });

  it("membro limitado vê só os próprios lançamentos, sem renda nem orçamento", async () => {
    Object.assign(context, { spaceId: "space-1", role: "LIMITED" });
    const view = await month(2026, 11);
    expect(view.totals).toMatchObject({ expense: 25, income: null, balance: null });
    expect(view.billEvidence).toBeNull();
    expect(view.alerts.map((alert) => alert.type)).toEqual(["uncategorized"]);
    expect(calls).not.toContain("budget");
    const list = await explore({ month: "11", year: "2026", level: "transaction" });
    const own = await call(transactionsRoute, "month=11&year=2026");
    expect(purchases(list).flatMap((row) => row.entries.map((entry) => entry.id))).toEqual(own.map((row: Row) => row.id));
    expect(JSON.stringify([view, list])).not.toContain("Loja do outro membro");
  });

  it("sem sessão devolve 401 e sem acesso ao espaço devolve 403", async () => {
    for (const [error, status] of [["Unauthorized", 401], ["Forbidden", 403]] as const) {
      context.error = error;
      await call(monthRoute, "", status);
      await call(exploreRoute, "", status);
    }
  });
});

describe("agrupamento por conta", () => {
  it("combina com o filtro de categoria e mantém a conta que só teve gasto antes", async () => {
    add({ amount: -10, origin: "Cartão A" });
    add({ amount: -40, origin: "Conta B", categoryId: "lazer" });
    add({ amount: -5, origin: "Conta C", date: noon(2026, 10, 3) });
    const period = { month: "11", year: "2026", level: "origin" };
    expect(groups(await explore(period)).map(({ key, total }) => [key, total])).toEqual([["Conta B", 40], ["Cartão A", 10], ["Conta C", 0]]);
    expect(groups(await explore({ ...period, categoryId: "lazer" })).map(({ key, total }) => [key, total])).toEqual([["Conta B", 40]]);
  });
});

describe("custo", () => {
  it("sem fatura no período faz cinco consultas na visão do mês incluindo meta e atualização e três na exploração", async () => {
    add();
    await month(2026, 11);
    expect([...calls].sort()).toEqual(["billPayment", "budget", "settings", "transaction", "transaction.latest"]);
    calls.length = 0;
    await explore({ month: "11", year: "2026" });
    // A terceira é o primeiro lançamento, que diz se o período anterior está completo.
    expect([...calls].sort()).toEqual(["billPayment", "transaction", "transaction.latest"]);
  });
});

describe("dados do calendário", () => {
  it("preserva o gasto de todos os meses anteriores à vigência", async () => {
    const base = { billingCycleDay: 16, dueDateDay: 23 };
    const card = { id: "lua", name: "Cartão Lua", type: "CREDIT_CARD", ...base, userId: "user-1" };
    db.origin.push(card);
    for (let m = 1; m <= 11; m++) {
      add({ origin: card.name, amount: -55, date: noon(2026, m, 12) });
      add({ description: "Fatura Lua", amount: -80, date: noon(2026, m, 23) });
    }
    const read = async () => Promise.all(Array.from({ length: 11 }, (_, i) => month(2026, i + 1)));
    const before = await read();
    expect(before[0].billEvidence).toMatchObject({ ignoredTotal: 55, undetailedTotal: 25 });
    const next = { billingCycleDay: 7, dueDateDay: 11 };
    Object.assign(card, next);
    db.settings.push({ userId: "user-1", key: "card-cycle:personal:lua",
      value: JSON.stringify({ base, changes: [{ ...next, from: "2026-12" }] }) });
    expect(await read()).toEqual(before);
  });

  it("não usa o lançamento futuro como última atualização do realizado ou como gasto do orçamento", async () => {
    const updatedAt = noon(2026, 12, 2);
    add({ date: noon(2026, 12, 1), amount: -15, updatedAt });
    add({ date: noon(2026, 12, 23), amount: -60, updatedAt: noon(2026, 12, 5) });
    addBudget("compras", 50);
    db.settings.push({ key: "savingsGoal", userId: "user-1", value: "20.01" });
    const view = await month(2026, 12);
    expect(view.updatedAt).toBe(updatedAt.toISOString());
    expect(view.extras).toMatchObject({ savingsGoal: 20.01, budgets: [{ spent: 15, budgetAmount: 50 }] });
    expect(view.alerts).toEqual([]);
  });

  it.each([8, 9, 10, 11])("sinaliza ciclo incerto nas duas simulações de fechamento do mês %i", async m => {
    const card = { name: "Cartão Aurora", type: "CREDIT_CARD", billingCycleDay: 28, userId: "user-1" };
    db.origin.push(card);
    add({ origin: card.name, amount: -55, date: noon(2026, m - 1, 20) });
    add({ description: "Fatura Aurora", amount: -80, date: noon(2026, m, 5) });
    const before = await month(2026, m);
    expect(before.billEvidence).toMatchObject({ ignoredTotal: 55, undetailedTotal: 25 });
    card.billingCycleDay = 12;
    const after = await month(2026, m);
    for (const view of [before, after]) {
      expect(view.cycleUncertain?.current).toBe(true);
      expect(view.totals.expense).toBe(view.billEvidence?.undetailedTotal);
    }
    expect((await explore({ month: String(m), year: "2026" })).total).toBe(after.totals.expense);
  });
});
