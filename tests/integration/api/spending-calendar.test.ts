import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import "../setup";
import { GET as month } from "@/app/api/spending/month/route";
import { GET as explore } from "@/app/api/spending/explore/route";
import { getAuthContext } from "@/lib/auth-utils";
import { SpacePermissions } from "@/lib/space-context";

const db = vi.hoisted(() => ({
  transaction: { findMany: vi.fn(), findFirst: vi.fn().mockResolvedValue(null) },
  settings: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
  space: { findUniqueOrThrow: vi.fn().mockResolvedValue({ createdBy: "criador" }) },
  origin: { findMany: vi.fn().mockResolvedValue([]) },
  budget: { findMany: vi.fn().mockResolvedValue([]) },
  billPayment: { findMany: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/lib/db", () => ({ default: db }));

const request = () => new NextRequest("http://localhost/api/spending?month=11&year=2024");
const card = { id: "c", name: "Exemplo", type: "CREDIT_CARD", billingCycleDay: 16, dueDateDay: 23 };
const tx = {
  date: new Date(2024, 10, 20, 12),
  origin: "Conta PJ",
  categoryId: null,
  isPrivate: false,
  createdByUserId: "test-user-id",
  id: "a",
  description: "Compra",
  type: "EXPENSE",
  amount: -20.25,
};
beforeEach(() => {
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: "test-user-id",
    spaceId: null,
    permissions: null,
    ownerFilter: { userId: "test-user-id" },
  });
});

it("mantém o provisório e só expõe campos de apresentação", async () => {
  db.transaction.findMany.mockResolvedValue([
    {
      ...tx,
      pluggyLinks: [{ creditKind: null, sourceStatus: "PENDING", disposition: "created", billId: "não-publicar" }],
    },
    { ...tx, id: "b", type: "INCOME", amount: 22.1, description: "Receita" },
  ]);
  const overview = await (await month(request())).json();
  const grouped = await (await explore(request())).json();
  expect(overview.totals).toMatchObject({ expense: 20.25, expensePending: 20.25, income: 22.1, balance: 1.85 });
  expect(grouped).toMatchObject({ total: 20.25, pending: 20.25, confirmed: 0 });
  expect(JSON.stringify([overview, grouped])).not.toContain("não-publicar");
  for (const [query] of db.transaction.findMany.mock.calls) {
    expect(query.where).toMatchObject({ userId: "test-user-id", spaceId: null, deletedAt: null });
  }
});

it.each(["ADMIN", "LIMITED"] as const)(
  "filtra o espaço na consulta e não busca vínculos pessoais para %s",
  async (role) => {
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "test-user-id",
      spaceId: "s",
      permissions: new SpacePermissions(role),
      ownerFilter: { spaceId: "s" },
    });
    db.transaction.findMany.mockResolvedValue([tx]);
    const overview = await (await month(request())).json();
    const grouped = await (await explore(request())).json();
    expect(grouped.total).toBe(20.25);
    for (const [query] of db.transaction.findMany.mock.calls) {
      expect(query.where).toMatchObject(
        role === "LIMITED"
          ? { spaceId: "s", createdByUserId: "test-user-id" }
          : {
              spaceId: "s",
              OR: expect.arrayContaining([{ isPrivate: false }, { createdByUserId: "test-user-id" }]),
            }
      );
      expect(query.select.pluggyLinks).toBeFalsy();
    }
    expect(db.settings.findUnique).not.toHaveBeenCalled();
    expect(db.billPayment.findMany).not.toHaveBeenCalled();
    if (role === "LIMITED") {
      expect(overview.details.incomes).toBeNull();
      expect(overview.totals.balance).toBeNull();
    }
  }
);

it("usa só os pagamentos do recorte e mantém constante o número de consultas", async () => {
  db.origin.findMany.mockResolvedValueOnce([card]);
  const payment = { ...tx, description: "Fatura Exemplo", categoryId: "contas" };
  db.transaction.findMany.mockReset().mockResolvedValueOnce([payment]).mockResolvedValue([]);
  const response = await explore(new NextRequest(
    "http://localhost/api/spending/explore?month=11&year=2024&seriesMonths=12&origin=Conta+PJ&categoryId=contas"
  ));
  const data = await response.json();
  expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({
    origin: { in: ["Conta PJ"] }, categoryId: { in: ["contas"] },
  });
  expect(db.transaction.findMany).toHaveBeenCalledTimes(2);
  expect(db.settings.findMany).toHaveBeenCalledTimes(1);
  expect(db.settings.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "test-user-id", key: { in: ["card-cycle:personal:c"] } },
  }));
  expect(data.series.at(-1)).toMatchObject({ hasAdjustment: false, hasUndetailedBills: true });
  expect(data.series.slice(0, -1).every((m: { hasUndetailedBills: boolean }) => !m.hasUndetailedBills)).toBe(true);
  expect(JSON.stringify(data.series)).not.toContain("Exemplo");
});

it("identifica a fatura do ano anterior sem expor detalhes no relatório", async () => {
  const { GET: annual } = await import("@/app/api/reports/annual/route");
  db.origin.findMany.mockResolvedValueOnce([card]);
  db.transaction.findMany.mockReset().mockResolvedValueOnce([{ ...tx, description: "Fatura Exemplo" }]).mockResolvedValue([]);
  const data = await (await annual(new NextRequest("http://localhost/api/reports/annual?year=2025"))).json();
  expect(data.months[10]).toMatchObject({ hasUndetailedBills: false, prevHasUndetailedBills: true, prevHasAdjustment: false });
  expect(JSON.stringify(data)).not.toContain("Exemplo");
});

it("não revela faturas ou renda de terceiros no histórico restrito", async () => {
  const { GET: annual } = await import("@/app/api/reports/annual/route");
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: "test-user-id",
    spaceId: "s",
    permissions: new SpacePermissions("LIMITED"),
    ownerFilter: { spaceId: "s" },
  });
  db.origin.findMany.mockResolvedValueOnce([card]);
  db.transaction.findMany.mockResolvedValue([
    { ...tx, createdByUserId: "outro", isPrivate: true, description: "Fatura Exemplo" },
    { ...tx, id: "b", type: "INCOME", amount: 321 },
  ]);
  const data = await (await annual(new NextRequest("http://localhost/api/reports/annual?year=2025"))).json();
  expect(data.months[10]).toMatchObject({
    prevIncome: 0, prevExpense: 0, prevHasUndetailedBills: false, prevHasAdjustment: false,
  });
  expect(db.settings.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "criador", key: { in: ["card-cycle:space:s:c"] } },
  }));
  expect(data.totals.prevIncome).toBe(0);
});
