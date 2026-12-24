import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Use vi.hoisted so these are available in vi.mock factories (which are hoisted)
const { mockTransaction, mockRecurringExpense, mockGetAuthContext } = vi.hoisted(
  () => ({
    mockTransaction: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    mockRecurringExpense: {
      findMany: vi.fn(),
    },
    mockGetAuthContext: vi.fn(),
  })
);

vi.mock("@/lib/auth-utils", () => ({
  getAuthContext: mockGetAuthContext,
  unauthorizedResponse: () => {
    const { NextResponse } = require("next/server");
    return NextResponse.json(
      { error: "Nao autorizado. Faca login para continuar." },
      { status: 401 }
    );
  },
  forbiddenResponse: () => {
    const { NextResponse } = require("next/server");
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  },
}));

vi.mock("@/lib/db", () => ({
  default: {
    transaction: mockTransaction,
    recurringExpense: mockRecurringExpense,
    billPayment: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

import { GET } from "./route";

const defaultAuthContext = {
  userId: "user-1",
  spaceId: null,
  permissions: null,
  ownerFilter: { userId: "user-1" },
};

describe("GET /api/simulation/data", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 17)); // Feb 17, 2026
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 401 for unauthenticated requests", async () => {
    mockGetAuthContext.mockRejectedValue(new Error("Unauthorized"));

    const response = await GET();
    expect(response.status).toBe(401);
  });

  it("ignora entradas únicas na renda prevista", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);

    // Income: Nov 2025 = 5000, Dec 2025 = 6000, Jan 2026 = 7000
    mockTransaction.findMany.mockImplementation(
      async (args: { where: { type?: unknown } }) => {
        if (args.where.type) {
          const income = { type: "INCOME", description: "Salário" };
          return [
            { ...income, amount: 5000, date: new Date(2025, 10, 5) }, // Nov
            { ...income, amount: 6000, date: new Date(2025, 11, 5) }, // Dec
            { ...income, amount: 7000, date: new Date(2026, 0, 5) }, // Jan
          ];
        }
        return [];
      }
    );

    mockRecurringExpense.findMany.mockResolvedValue([]);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.averageIncome).toBe(0);
    expect(data.estimate.income.source).toBe("none");
  });

  it("usa a mediana das receitas fixas quando não há receita recorrente cadastrada", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);
    mockTransaction.findMany.mockImplementation(async (args: { where: { type?: unknown } }) => {
      if (!args.where.type) return [];
      const income = { type: "INCOME", description: "Salário", isFixed: true };
      return [
        { ...income, amount: 5000, date: new Date(2025, 10, 5) },
        { ...income, amount: 9000, date: new Date(2025, 11, 5) },
        { ...income, amount: 5000, date: new Date(2026, 0, 5) },
      ];
    });
    mockRecurringExpense.findMany.mockResolvedValue([]);

    const data = await (await GET()).json();
    expect(data.averageIncome).toBe(5000);
    expect(data.estimate.income.source).toBe("fixed");
  });

  it("usa a receita recorrente cadastrada", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);
    mockTransaction.findMany.mockResolvedValue([]);
    mockRecurringExpense.findMany.mockResolvedValue([
      { id: "rec-income", description: "Salário", defaultAmount: 6500, type: "INCOME", isActive: true },
    ]);

    const data = await (await GET()).json();
    expect(data.averageIncome).toBe(6500);
    expect(data.estimate.income.source).toBe("recurring");
  });

  it("soma o dia a dia estimado em todos os meses", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);
    mockTransaction.findMany.mockImplementation(async (args: { where: { type?: unknown } }) => {
      if (!args.where.type) return [];
      const expense = { type: "EXPENSE", description: "Mercado Exemplo" };
      return [
        { ...expense, amount: -1000, date: new Date(2025, 10, 8) },
        { ...expense, amount: -1200, date: new Date(2025, 11, 8) },
        { ...expense, amount: -1100, date: new Date(2026, 0, 8) },
      ];
    });
    mockRecurringExpense.findMany.mockResolvedValue([
      { id: "rec-1", description: "Aluguel", defaultAmount: -2000, type: "EXPENSE", isActive: true },
    ]);

    const data = await (await GET()).json();
    expect(data.estimate.dayToDay.amount).toBe(1100);
    expect(data.months[0]).toMatchObject({ dayToDayEstimate: 1100, recurringExpenses: 2000, currentExpenses: 3100 });
    expect(data.months[11].currentExpenses).toBe(3100);
  });

  it("returns 12 months of baseline data starting from current month", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);

    mockTransaction.findMany.mockResolvedValue([]);
    mockRecurringExpense.findMany.mockResolvedValue([]);

    const response = await GET();
    const data = await response.json();

    expect(data.months).toHaveLength(12);
    // First month should be Feb 2026
    expect(data.months[0].month).toBe(2);
    expect(data.months[0].year).toBe(2026);
    expect(data.months[0].label).toBe("fev/26");
    // Last month should be Jan 2027
    expect(data.months[11].month).toBe(1);
    expect(data.months[11].year).toBe(2027);
    expect(data.months[11].label).toBe("jan/27");
  });

  it("includes recurring expenses in each month's currentExpenses", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);

    mockTransaction.findMany.mockResolvedValue([]);
    mockRecurringExpense.findMany.mockResolvedValue([
      {
        id: "rec-1",
        description: "Netflix",
        defaultAmount: -55.9,
        type: "EXPENSE",
        isActive: true,
      },
      {
        id: "rec-2",
        description: "Gym",
        defaultAmount: -120,
        type: "EXPENSE",
        isActive: true,
      },
    ]);

    // No latest transaction found for any recurring
    mockTransaction.findFirst.mockResolvedValue(null);

    const response = await GET();
    const data = await response.json();

    // Each month should have recurring = 55.9 + 120 = 175.9
    expect(data.months[0].recurringExpenses).toBeCloseTo(175.9, 1);
    expect(data.months[0].currentExpenses).toBeCloseTo(175.9, 1);
  });

  it("includes installments in correct months", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);

    mockTransaction.findMany.mockImplementation(
      async (args: { where: { type?: unknown } }) => {
        if (!args.where.type) return []; // Standalone installments
        const parcel = { type: "EXPENSE", description: "Loja Exemplo", amount: -500, isInstallment: true, installmentId: "group" };
        return [
          { ...parcel, date: new Date(2026, 1, 10) }, // Feb
          { ...parcel, date: new Date(2026, 2, 10) }, // Mar
        ];
      }
    );

    mockRecurringExpense.findMany.mockResolvedValue([]);

    const response = await GET();
    const data = await response.json();

    // Feb should have 500 installments
    expect(data.months[0].installmentsTotal).toBe(500);
    // Mar should have 500
    expect(data.months[1].installmentsTotal).toBe(500);
    // Apr should have 0
    expect(data.months[2].installmentsTotal).toBe(0);
  });

  it("returns averageIncome 0 when no income exists", async () => {
    mockGetAuthContext.mockResolvedValue(defaultAuthContext);

    mockTransaction.findMany.mockResolvedValue([]);
    mockRecurringExpense.findMany.mockResolvedValue([]);

    const response = await GET();
    const data = await response.json();

    expect(data.averageIncome).toBe(0);
  });
});
