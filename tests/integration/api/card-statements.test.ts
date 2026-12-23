import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/bills/statements/route";
import { testUser } from "../setup";
import prisma from "@/lib/db";

vi.mock("@/lib/db", () => ({ default: {
  origin: { findMany: vi.fn(async () => [{ name: "Lua", id: "c", billingCycleDay: 4, dueDateDay: 10 }]) },
  pluggyAccountLink: { findMany: vi.fn(async () => []) },
  transaction: { findMany: vi.fn(async () => [{
    id: "t", type: "EXPENSE", origin: "Lua", date: new Date("2026-12-06T12:00Z"),
    description: "Loja", amount: -7.11, updatedAt: new Date("2026-12-07T12:00Z"),
  }]) },
} }));
const query = (params: string) => GET(new NextRequest("http://localhost/api/bills/statements?" + params));

it("combina autenticação, filtro por cartão e previsão sem gravações", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T12:00Z"));
  try {
    const response = await query("month=1&year=2027&origin=Lua");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ cards: ["Lua"], statement: {
      status: "open", totalCents: 711, closingDate: "2027-01-04", balanceCents: null,
    } });
    expect(prisma.transaction.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userId: testUser.id, spaceId: null, origin: "Lua", deletedAt: null }),
    }));
  } finally { vi.useRealTimers(); }
});

it("recusa cartão fora da lista e vencimento inválido", async () => {
  expect((await query("month=12&year=2026&origin=Conta")).status).toBe(404);
  expect((await query("month=0&year=2026")).status).toBe(400);
});
