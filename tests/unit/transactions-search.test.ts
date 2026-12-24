import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Row } from "../mocks/memory-db";

const { db, context } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  context: { userId: "ana" },
}));

vi.mock("@/lib/db", async () => ({
  default: (await import("../mocks/memory-db")).createMemoryPrisma(db),
}));
vi.mock("@/lib/auth-utils", async () => {
  const { SpacePermissions } = await import("@/lib/space-context");
  return {
    getAuthContext: vi.fn(async () => ({
      userId: context.userId,
      spaceId: "space-1",
      permissions: new SpacePermissions("MEMBER"),
      ownerFilter: { spaceId: "space-1" },
    })),
    handleApiError: (error: Error) => {
      throw error;
    },
  };
});

import { GET } from "@/app/api/transactions/route";

const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);

function add(id: string, description: string, date: Date, overrides: Row = {}) {
  db.transaction.push({
    id, description, date, amount: -10, type: "EXPENSE", origin: "Cartão", categoryId: null, isPrivate: false,
    deletedAt: null, userId: "ana", createdByUserId: "ana", spaceId: "space-1", ...overrides,
  });
}

async function ids(query: string): Promise<string[]> {
  const response = await GET(new NextRequest("http://localhost/api/transactions?" + query));
  // O banco em memória não ordena: a ordem é a do banco de verdade.
  return (await response.json()).map((row: Row) => row.id).sort();
}

beforeEach(() => {
  Object.assign(db, { transaction: [], installment: [], recurringExpense: [], category: [], categoryTag: [] });
  add("antiga", "Café Aurora", noon(2024, 3, 2));
  add("recente", "CAFE AURORA SAO PAULO BR", noon(2026, 12, 20));
  add("outra", "Padaria", noon(2026, 12, 21));
  add("futura", "Cafe Aurora (3/10)", noon(2027, 2, 20));
  add("apagada", "Café Aurora", noon(2026, 5, 1), { deletedAt: noon(2026, 6, 1) });
  add("privada", "Café Aurora", noon(2026, 6, 1), { isPrivate: true, createdByUserId: "bia", userId: "bia" });
  add("renda", "Café Aurora reembolso", noon(2025, 1, 5), { type: "INCOME", amount: 10 });
});

describe("GET /api/transactions com busca", () => {
  it("procura em todo o histórico até o dia pedido, sem acento nem maiúsculas", async () => {
    expect(await ids("search=CAFÉ&until=2026-12-23")).toEqual(["antiga", "recente", "renda"]);
  });

  it("não traz lançamento privado de outra pessoa nem apagado", async () => {
    const found = await ids("search=cafe");
    expect(found).not.toContain("privada");
    expect(found).not.toContain("apagada");
    expect(found).toContain("futura");
  });

  it("combina com os outros filtros e com o mês", async () => {
    expect(await ids("search=cafe&until=2026-12-23&type=EXPENSE")).toEqual(["antiga", "recente"]);
    expect(await ids("search=cafe&startDate=2026-12-01&endDate=2026-12-31")).toEqual(["recente"]);
  });

  it("sem busca, segue o filtro de datas de sempre", async () => {
    expect(await ids("startDate=2026-12-01&endDate=2026-12-31")).toEqual(["outra", "recente"]);
  });

  it("diz se a compra no cartão ainda é provisória, sem mandar os vínculos", async () => {
    db.transaction[1].pluggyLinks = [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }];
    db.transaction[2].pluggyLinks = [{ creditKind: null, sourceStatus: "POSTED", disposition: "created" }];
    const response = await GET(new NextRequest("http://localhost/api/transactions?startDate=2026-12-01&endDate=2026-12-31"));
    const rows: Row[] = await response.json();
    expect(Object.fromEntries(rows.map((row) => [row.id, row.pendingCard]))).toEqual({ recente: true, outra: false });
    expect(rows.some((row) => "pluggyLinks" in row)).toBe(false);
  });
});
