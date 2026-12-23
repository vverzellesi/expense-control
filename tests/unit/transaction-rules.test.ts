import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Row } from "../mocks/memory-db";

/** Regras de gravação de lançamentos e recorrentes, sobre um banco em memória. */
const { db, context } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  context: { userId: "ana", spaceId: null as string | null, role: "ADMIN" as string },
}));

vi.mock("@/lib/db", async () => ({ default: (await import("../mocks/memory-db")).createMemoryPrisma(db) }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  const { SpacePermissions } = await import("@/lib/space-context");
  return {
    getAuthContext: vi.fn(async () => ({
      userId: context.userId,
      spaceId: context.spaceId,
      permissions: context.spaceId ? new SpacePermissions(context.role as "ADMIN") : null,
      ownerFilter: context.spaceId ? { spaceId: context.spaceId } : { userId: context.userId },
    })),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse: () => NextResponse.json({}, { status: 403 }),
    handleApiError: (error: Error) => {
      throw error;
    },
  };
});

import { GET as recurringDetail } from "@/app/api/recurring/[id]/route";
import { PUT as updateTransaction } from "@/app/api/transactions/[id]/route";

function add(overrides: Row = {}): Row {
  const row = {
    id: `t${db.transaction.length + 1}`, description: "Loja Exemplo", amount: -100, date: new Date(2026, 11, 10, 12), type: "EXPENSE",
    origin: "Conta Exemplo", categoryId: null, isFixed: false, isInstallment: false, recurringExpenseId: null, deletedAt: null,
    isPrivate: false, userId: "ana", createdByUserId: "ana", spaceId: context.spaceId, ...overrides,
  };
  db.transaction.push(row);
  return row;
}

async function call(handler: unknown, id: string, body?: unknown) {
  const request = new NextRequest("http://localhost/api", { method: "POST", ...(body !== undefined && { body: JSON.stringify(body) }) });
  const response = await (handler as (request: NextRequest, extra: unknown) => Promise<Response>)(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}
const edit = (overrides: Row = {}) => ({
  description: "Loja Exemplo", amount: 100, date: "2026-12-10", type: "EXPENSE", origin: "Conta Exemplo", ...overrides,
});
const addRecurring = (id: string, overrides: Row = {}) =>
  db.recurringExpense.push({
    id, description: "Mensal", defaultAmount: 50, dayOfMonth: 5, type: "EXPENSE", origin: "Conta Exemplo", categoryId: null, isActive: true,
    autoGenerate: true, userId: "ana", spaceId: context.spaceId, ...overrides,
  });

beforeEach(() => {
  for (const name of ["transaction", "recurringExpense", "category", "categoryTag"]) db[name] = [];
  Object.assign(context, { userId: "ana", spaceId: null, role: "ADMIN" });
});

describe("sentido do valor ao editar", () => {
  it.each([
    ["saída, com o valor sem sinal do formulário", -100, 80, -80],
    ["saída, com o valor original", -100, -100, -100],
    ["entrada", 100, 80, 80],
    ["entrada corrigida para saída", 100, -80, -80],
  ])("transferência de %s", async (_name, saved, sent, expected) => {
    const { id } = add({ type: "TRANSFER", amount: saved });
    const { status, data } = await call(updateTransaction, id as string, edit({ type: "TRANSFER", amount: sent }));
    expect(status).toBe(200);
    expect(data.amount).toBe(expected);
  });

  it.each([
    ["gasto que vira transferência continua saindo", "EXPENSE", -100, "TRANSFER", -100],
    ["entrada que vira transferência continua entrando", "INCOME", 100, "TRANSFER", 100],
    ["transferência que vira gasto sai", "TRANSFER", 100, "EXPENSE", -100],
    ["transferência que vira entrada entra", "TRANSFER", -100, "INCOME", 100],
  ])("%s", async (_name, type, saved, nextType, expected) => {
    const { id } = add({ type, amount: saved });
    expect((await call(updateTransaction, id as string, edit({ type: nextType }))).data.amount).toBe(expected);
  });
});

describe("detalhe da recorrente", () => {
  it("não traz lançamentos da lixeira", async () => {
    addRecurring("mensal");
    add({ id: "ativo", recurringExpenseId: "mensal" });
    add({ id: "excluido", recurringExpenseId: "mensal", deletedAt: new Date(2026, 11, 11) });
    const { data } = await call(recurringDetail, "mensal");
    expect(data.transactions.map((transaction: Row) => transaction.id)).toEqual(["ativo"]);
  });
});
