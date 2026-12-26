import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { testUser } from "../setup";
import { GET } from "@/app/api/projection/route";

const db = vi.hoisted(() => ({ recurringExpense: [] as Record<string, unknown>[], transaction: [] as Record<string, unknown>[] }));
vi.mock("@/lib/db", async () => ({ default: (await import("../../mocks/memory-db")).createMemoryPrisma(db) }));

afterEach(() => {
  vi.useRealTimers();
  db.recurringExpense.length = db.transaction.length = 0;
});

it("mantém a segunda renda e ignora um ajuste de outro usuário na projeção", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 15, 12));
  const common = { type: "INCOME", userId: testUser.id, spaceId: null, origin: "Conta Exemplo" };
  for (const [id, defaultAmount] of [["a", 1000], ["b", 200]] as const) {
    db.recurringExpense.push({ ...common, id, description: id, defaultAmount, isActive: true, dayOfMonth: 5 });
  }
  const scheduled = {
    ...common, description: "Receita Exemplo", date: new Date(2027, 0, 5, 12), amount: 1300,
    isFixed: true, isInstallment: false, deletedAt: null, pluggyLinks: [], isPrivate: false,
    recurringExpenseId: "a", investmentTransaction: null, installmentId: null,
  };
  db.transaction.push({ ...scheduled, id: "t1" }, { ...scheduled, id: "t2", userId: "outro" });

  const response = await GET(new NextRequest("http://localhost/api/projection?months=3"));
  expect(response.status).toBe(200);
  const { months } = await response.json();
  expect(months[1]).toMatchObject({ recurringIncome: 1500, totalIncome: 1500 });
  expect(months[2].totalIncome).toBe(1200);
});
