import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/commitments/route";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import type { Row } from "../../mocks/memory-db";
import { testUser } from "../setup";

const db = vi.hoisted(() => ({
  transaction: [], recurringExpense: [], installment: [], origin: [], billPayment: [], settings: [],
} as Record<string, Row[]>));

vi.mock("@/lib/db", async () => ({ default: (await import("../../mocks/memory-db")).createMemoryPrisma(db) }));

afterEach(() => { vi.useRealTimers(); });

it("GET /api/commitments separa o boleto do mês na virada de ano sem gravar vínculos", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
  const base = { userId: testUser.id, spaceId: null, type: "EXPENSE", origin: "Conta", categoryId: "home" };
  db.recurringExpense.push({ ...base, id: "rent", description: "Aluguel", defaultAmount: 1200.09, dayOfMonth: 5, isActive: true });
  db.transaction.push({
    ...base, id: "t", description: "Pagamento de boleto Aluguel", date: new Date(2026, 11, 5, 12),
    amount: -1200.09, isFixed: false, recurringExpenseId: null, isInstallment: false, deletedAt: null,
    investmentTransaction: null, pluggyLinks: [],
  });
  const before = structuredClone(db);
  const response = await GET();
  expect(response.status).toBe(200);
  const result: CommitmentsResponse = await response.json();
  expect(result.forecast).toMatchObject({ asOf: "2026-12-31", minimum: 0, maximum: 1200.09, reviews: [{ recurringId: "rent" }] });
  expect(db).toEqual(before);
});
