import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Permissões do espaço compartilhado nos endpoints de leitura. O papel limitado vê só o que
 * lançou, sem renda, orçamento e investimentos. Os outros papéis veem o espaço inteiro.
 * O banco é um arquivo em memória que aplica os filtros de verdade.
 */
type Row = Record<string, unknown>;
type Role = "ADMIN" | "MEMBER" | "LIMITED";

const { db, context, writes } = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  context: { userId: "leo", role: "LIMITED" as string },
  writes: [] as string[],
}));

vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  const { SpacePermissions } = await import("@/lib/space-context");
  const forbiddenResponse = () => NextResponse.json({}, { status: 403 });
  return {
    getAuthContext: vi.fn(async () => ({
      userId: context.userId,
      spaceId: "space-1",
      permissions: new SpacePermissions(context.role as Role),
      ownerFilter: { spaceId: "space-1" },
    })),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse,
    handleApiError: (error: Error) => {
      if (error.message === "Forbidden") return forbiddenResponse();
      throw error;
    },
  };
});

vi.mock("@/lib/categorizer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/categorizer")>()),
  ensureDefaultInvestmentCategories: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);
  const PARENT_KEY: Record<string, string> = { installment: "installmentId", recurringExpense: "recurringExpenseId" };
  const childrenOf = (name: string, row: Row) => db.transaction.filter((t) => t[PARENT_KEY[name]] === row.id);

  const matches = (name: string, row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([field, condition]) => {
      if (condition === undefined || field === "user") return true;
      if (field === "OR") return (condition as Row[]).some((option) => matches(name, row, option));
      if (field === "AND") return (condition as Row[]).every((option) => matches(name, row, option));
      if (field === "transactions") {
        const { some, none } = condition as { some?: Row; none?: Row };
        const children = childrenOf(name, row);
        return (
          (!some || children.some((child) => matches("transaction", child, some))) &&
          (!none || !children.some((child) => matches("transaction", child, none)))
        );
      }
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
        if (operator === "lt") return value < expected;
        throw new Error(`operador não suportado no teste: ${operator}`);
      });
    });

  const model = (name: string) => {
    const find = ({ where, include, select }: { where?: Row; include?: Row; select?: Row } = {}) =>
      db[name]
        .filter((row) => matches(name, row, where))
        .map((row) => {
          const nested = (include ?? select)?.transactions as { where?: Row } | undefined;
          if (!nested || !PARENT_KEY[name]) return row;
          return { ...row, transactions: childrenOf(name, row).filter((t) => matches("transaction", t, nested.where)) };
        });
    const findFirst = async (query: { where?: Row }) => find(query)[0] ?? null;
    return {
      findMany: async (query?: { where?: Row }) => find(query),
      findFirst,
      findUniqueOrThrow: async () => ({ createdBy: "criador" }),
      findUnique: async ({ where, ...rest }: { where: Row }) => {
        const compound = Object.entries(where).find(([field]) => field.endsWith("_userId"))?.[1] as Row | undefined;
        return findFirst({ where: compound ?? where, ...rest });
      },
      aggregate: async ({ where }: { where: Row }) => ({
        _sum: { currentValue: find({ where }).reduce((sum, row) => sum + (row.currentValue as number), 0) },
      }),
      upsert: async () => writes.push(name),
      create: async () => writes.push(name),
    };
  };
  return { default: new Proxy({}, { get: (_target, name: string) => model(name) }) };
});

import { GET as alerts } from "@/app/api/alerts/count/route";
import { GET as bills } from "@/app/api/bills/route";
import { GET as cards } from "@/app/api/cards/summary/route";
import { GET as exportCsv } from "@/app/api/export/route";
import { GET as cardScore } from "@/app/api/insights/card-score/route";
import { GET as debtAlert } from "@/app/api/insights/debt-alert/route";
import { GET as duplicates } from "@/app/api/insights/duplicates/route";
import { GET as financialScore } from "@/app/api/insights/financial-score/route";
import { GET as installmentAlerts } from "@/app/api/insights/installment-alerts/route";
import { GET as insightProjection } from "@/app/api/insights/projection/route";
import { GET as installments } from "@/app/api/installments/route";
import { GET as investmentCategories } from "@/app/api/investment-categories/route";
import { GET as investmentById } from "@/app/api/investments/[id]/route";
import { GET as investments } from "@/app/api/investments/route";
import { GET as investmentSnapshots } from "@/app/api/investments/snapshots/route";
import { GET as investmentSummary } from "@/app/api/investments/summary/route";
import { GET as projection } from "@/app/api/projection/route";
import { GET as recurringById } from "@/app/api/recurring/[id]/route";
import { GET as pendingRecurring } from "@/app/api/recurring/pending/route";
import { GET as recurring } from "@/app/api/recurring/route";
import { GET as recurringSuggestions } from "@/app/api/recurring/suggestions/route";
import { GET as annual } from "@/app/api/reports/annual/route";
import { GET as calendar } from "@/app/api/spending/calendar/route";
import { GET as categoryTrends } from "@/app/api/reports/category-trends/route";
import { GET as fixedVariable } from "@/app/api/reports/fixed-variable/route";
import { GET as installmentsReport } from "@/app/api/reports/installments/route";
import { GET as netWorth } from "@/app/api/reports/net-worth/route";
import { GET as origins } from "@/app/api/reports/origins/route";
import { GET as recurringGrowth } from "@/app/api/reports/recurring-growth/route";
import { GET as subscriptions } from "@/app/api/reports/subscriptions/route";
import { GET as topMerchants } from "@/app/api/reports/top-merchants/route";
import { GET as simulationData } from "@/app/api/simulation/data/route";
import { GET as summary } from "@/app/api/summary/route";
import { GET as transactions } from "@/app/api/transactions/route";
import { GET as trash } from "@/app/api/transactions/trash/route";
import { GET as unusual } from "@/app/api/transactions/unusual/route";

const QUERY = "month=12&year=2026";
const shopping = { id: "compras", name: "Compras", color: "#111111" };
const noon = (month: number, day: number, year = 2026) => new Date(year, month - 1, day, 12);

function add(owner: string, description: string, overrides: Row = {}): Row {
  const row = {
    id: `${owner}-${db.transaction.length + 1}`, description: `${description} ${owner}`, amount: -100, date: noon(12, 10),
    type: "EXPENSE", origin: "Cartão Exemplo", categoryId: "compras", category: shopping, isFixed: false, isInstallment: false,
    installmentId: null, currentInstallment: null, totalInstallments: null, recurringExpenseId: null, installment: null,
    investmentTransaction: null, pluggyLinks: [], deletedAt: null, isPrivate: false, userId: owner, createdByUserId: owner, spaceId: "space-1",
    ...overrides,
  };
  db.transaction.push(row);
  return row;
}

/** O mesmo conjunto de lançamentos para cada pessoa, com valores em escalas diferentes. */
function addPerson(owner: string, scale: number) {
  add(owner, "Mercado", { amount: -10 * scale });
  add(owner, "Mercado", { amount: -10 * scale, date: noon(12, 12) });
  add(owner, "Padaria", { amount: -scale, date: noon(10, 5) });
  add(owner, "Padaria", { amount: -scale, date: noon(11, 5) });
  add(owner, "Padaria", { amount: -20 * scale, date: noon(12, 5) });
  add(owner, "Academia", { amount: -2 * scale, date: noon(12, 3), isFixed: true });
  add(owner, "Apagado", { amount: -3 * scale, deletedAt: noon(12, 20) });
  add(owner, "Pagamento", { amount: 1000 * scale, type: "INCOME", categoryId: null, category: null });
  add(owner, "Avulsa 1/4", { amount: -4 * scale, isInstallment: true, currentInstallment: 1, totalInstallments: 4 });

  const installment = {
    id: `compra-${owner}`, description: `Geladeira ${owner}`, totalInstallments: 3, installmentAmount: 5 * scale, totalAmount: 15 * scale,
    startDate: noon(12, 10), origin: "Cartão Exemplo", userId: owner, spaceId: "space-1",
  };
  db.installment.push(installment);
  for (let n = 1; n <= 3; n++) {
    add(owner, "Geladeira", {
      amount: -5 * scale, date: noon(11 + n, 10), isInstallment: true, installmentId: installment.id, currentInstallment: n,
      totalInstallments: 3, installment,
    });
  }

  for (const [type, amount] of [["EXPENSE", 6 * scale], ["INCOME", 500 * scale]] as const) {
    db.recurringExpense.push({
      id: `${type}-${owner}`, description: `Mensal ${type} ${owner}`, defaultAmount: amount, dayOfMonth: 28, type, origin: "Cartão Exemplo",
      categoryId: "compras", category: shopping, isActive: true, autoGenerate: false, userId: owner, spaceId: "space-1",
    });
  }
  db.recurringExpense.push({
    id: `auto-${owner}`, description: `Automática ${owner}`, defaultAmount: 7 * scale, dayOfMonth: 28, type: "EXPENSE", origin: "Cartão Exemplo",
    categoryId: "compras", category: shopping, isActive: true, autoGenerate: true, userId: owner, spaceId: "space-1",
  });
  db.billPayment.push({
    id: `pagamento-${owner}`, billMonth: 11, billYear: 2026, origin: "Cartão Exemplo", totalBillAmount: 9 * scale, amountPaid: 9 * scale,
    amountCarried: 0, interestAmount: 0, paymentType: "PARTIAL", entryTransactionId: null, carryoverTransactionId: null,
    linkedTransactionId: null, installmentId: null, installment: null, userId: owner,
  });
}

const spentInDecember = (scale: number) => (10 + 10 + 20 + 2 + 4 + 5) * scale;
const LEO = 1;
const ANA = 1000;

type Handler = unknown;
async function call(handler: Handler, query = QUERY, id = "") {
  const request = new NextRequest(`http://localhost/api?${query}`);
  return (handler as (request: NextRequest, extra: unknown) => Promise<Response>)(request, { params: Promise.resolve({ id }) });
}
async function get(handler: Handler, query = QUERY, id = "") {
  const response = await call(handler, query, id);
  expect(response.status).toBe(200);
  return response.json();
}
function enterAs(userId: string, role: Role) {
  context.userId = userId;
  context.role = role;
}

const READ_ENDPOINTS: Record<string, Handler> = {
  bills, cards, exportCsv, duplicates, financialScore, installmentAlerts, insightProjection, installments, projection, recurring,
  pendingRecurring, recurringSuggestions, annual, calendar, categoryTrends, fixedVariable, installmentsReport, netWorth, origins,
  recurringGrowth, subscriptions, topMerchants, simulationData, summary, transactions, trash, unusual, cardScore, debtAlert, alerts,
};
const INVESTMENT_ENDPOINTS: Record<string, Handler> = {
  investments, investmentById, investmentSummary, investmentSnapshots, investmentCategories,
};

describe("permissões do espaço nos endpoints de leitura", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    writes.length = 0;
    for (const name of [
      "transaction", "billPayment", "installment", "recurringExpense", "origin", "budget", "category", "settings", "savingsHistory",
      "investment", "investmentSnapshot", "investmentCategory",
    ]) db[name] = [];

    addPerson("leo", LEO);
    addPerson("ana", ANA);
    db.origin.push({ id: "cartao", name: "Cartão Exemplo", type: "CREDIT_CARD", creditLimit: 100000, billingCycleDay: 28, spaceId: "space-1" });
    db.category.push({ ...shopping, flexibilityType: null, spaceId: "space-1" });
    db.budget.push({ categoryId: "compras", category: shopping, amount: 10, isActive: true, spaceId: "space-1" });
    db.investment.push({
      id: "inv", name: "Reserva ana", categoryId: "renda-fixa", category: { name: "Renda Fixa", color: "#222222" }, currentValue: 700000,
      totalInvested: 600000, totalWithdrawn: 0, goalAmount: null, transactions: [], userId: "ana", spaceId: "space-1",
    });
    db.settings.push({ key: "savingsGoal", value: "100", userId: "leo" }, { key: "savingsGoal", value: "100", userId: "ana" });
  });
  afterEach(() => vi.useRealTimers());

  describe("acesso limitado", () => {
    beforeEach(() => enterAs("leo", "LIMITED"));

    it.each(Object.keys(READ_ENDPOINTS))("%s não traz dado de outra pessoa", async (name) => {
      const response = await call(READ_ENDPOINTS[name]);
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).not.toContain("ana");

      // O resultado tem que ser o mesmo que se a outra pessoa não tivesse lançado nada.
      for (const table of ["transaction", "installment", "recurringExpense", "billPayment"]) {
        db[table] = db[table].filter((row) => row.userId !== "ana");
      }
      expect(body).toBe(await (await call(READ_ENDPOINTS[name])).text());
    });

    it.each(["summary", "annual", "calendar", "origins", "topMerchants", "fixedVariable", "netWorth"])(
      "%s soma o gasto da própria pessoa",
      async (name) => {
        const data = await get(READ_ENDPOINTS[name]);
        const total: Record<string, () => number> = {
          summary: () => data.summary.expense,
          annual: () => data.months[11].expense,
          calendar: () => data.days.reduce((sum: number, day: { total: number }) => sum + day.total, 0),
          origins: () => data.totalExpense,
          topMerchants: () => data.totalExpenses,
          fixedVariable: () => data.currentMonth.total,
          netWorth: () => data.months[11].expense,
        };
        expect(total[name]()).toBe(spentInDecember(LEO));
      }
    );

    it("as fixas de outra pessoa não mudam o dia a dia do calendário", async () => {
      const query = QUERY + "&everyday=true";
      const before = await get(calendar, query);
      for (const table of ["transaction", "installment", "recurringExpense", "billPayment"]) {
        db[table] = db[table].filter((row) => row.userId !== "ana");
      }
      expect(await get(calendar, query)).toEqual(before);
    });

    it("continua vendo as próprias compras, parcelas e recorrentes", async () => {
      expect((await get(cards)).totals.totalAllCards).toBe(spentInDecember(LEO));
      expect((await get(installments)).map((i: Row) => i.id)).toEqual(["compra-leo"]);
      expect((await get(installmentsReport)).summary).toMatchObject({ activeCount: 2, totalRemaining: 2 * 5 + 3 * 4 });
      expect((await get(recurring)).map((r: Row) => r.id)).toEqual(["EXPENSE-leo", "INCOME-leo", "auto-leo"]);
      expect((await get(subscriptions)).totalMonthly).toBe(13);
      expect(await get(trash)).toHaveLength(1);
      expect((await get(recurringById, "", "EXPENSE-leo")).id).toBe("EXPENSE-leo");
    });

    it("recorrente de outra pessoa não é encontrada", async () => {
      expect((await call(recurringById, "", "EXPENSE-ana")).status).toBe(404);
    });

    it("lançamento de outra pessoa na própria recorrente ou parcelamento não aparece", async () => {
      add("ana", "Extra", { recurringExpenseId: "EXPENSE-leo" });
      add("ana", "Extra", { installmentId: "compra-leo", isInstallment: true });
      for (const handler of [recurring, recurringGrowth, installments, installmentsReport]) {
        expect(JSON.stringify(await get(handler))).not.toContain("ana");
      }
      expect((await get(recurringById, "", "EXPENSE-leo")).transactions).toEqual([]);
    });

    it("não recebe renda", async () => {
      const data = await get(summary);
      expect(data.summary.income).toBe(0);
      expect(data.monthlyData.map((month: Row) => month.income)).toEqual([0, 0, 0, 0, 0, 0]);
      expect((await get(annual)).totals.income).toBe(0);
      expect((await get(netWorth)).months[11].income).toBe(0);
      expect((await get(simulationData)).averageIncome).toBe(0);
      expect((await get(insightProjection)).income).toBe(0);
      const { months, totals } = await get(projection);
      expect(totals.totalRecurringIncome).toBe(0);
      expect(months.every((month: Row) => month.totalIncome === 0)).toBe(true);
      expect(JSON.stringify(months)).not.toContain("INCOME");
    });

    it("sem renda, não calcula nem grava a economia do mês", async () => {
      expect((await get(summary)).savingsGoal).toBeNull();
      await get(summary, "month=11&year=2026");
      expect(writes).toEqual([]);
    });

    it("não recebe orçamento", async () => {
      expect(await get(summary)).toMatchObject({ allBudgets: [], budgetAlerts: [] });
      expect(await get(alerts)).toEqual({ alertCount: 0 });
    });

    it("não recebe investimentos", async () => {
      expect((await get(netWorth)).current.investmentValue).toBe(0);
      for (const handler of Object.values(INVESTMENT_ENDPOINTS)) {
        expect((await call(handler, QUERY, "inv")).status).toBe(403);
      }
      expect(writes).toEqual([]);
    });
  });

  describe.each(["ADMIN", "MEMBER"] as const)("%s", (role) => {
    beforeEach(() => enterAs("leo", role));

    it("vê o espaço inteiro", async () => {
      const everyone = spentInDecember(LEO) + spentInDecember(ANA);
      const data = await get(summary);
      expect(data.summary).toMatchObject({ income: 1001000, expense: everyone });
      expect(data.savingsGoal.current).toBe(1001000 - everyone);
      expect(data.allBudgets).toHaveLength(1);
      expect(await get(alerts)).toEqual({ alertCount: 1 });
      expect((await get(annual)).months[11].expense).toBe(everyone);
      expect((await get(cards)).totals.totalAllCards).toBe(everyone);
      expect((await get(netWorth)).current.investmentValue).toBe(700000);
      expect(await get(installments)).toHaveLength(2);
      expect(await get(recurring)).toHaveLength(6);
      expect((await get(projection)).totals.totalRecurringIncome).toBeGreaterThan(500000);
      expect((await get(recurringById, "", "EXPENSE-ana")).id).toBe("EXPENSE-ana");
      expect(await get(trash)).toHaveLength(2);
      for (const handler of Object.values(INVESTMENT_ENDPOINTS)) {
        expect((await call(handler, QUERY, "inv")).status).toBe(200);
      }
    });

    it("continua gravando a economia de mês passado", async () => {
      await get(summary, "month=11&year=2026");
      expect(writes).toContain("savingsHistory");
    });
  });
});
