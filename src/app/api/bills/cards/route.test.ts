import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { db, auth } = vi.hoisted(() => ({
  auth: vi.fn(),
  db: {
    settings: { findMany: vi.fn(async () => []) },
    space: { findUniqueOrThrow: vi.fn(async () => ({ createdBy: "owner" })) },
    origin: { findMany: vi.fn() },
    transaction: { findMany: vi.fn(async () => []), groupBy: vi.fn(async (_args: { _sum?: unknown; where?: unknown }) => [] as unknown[]) },
    recurringExpense: { findMany: vi.fn(async () => []) },
    pluggyAccountLink: { findMany: vi.fn(async () => []) },
    pluggyTransactionLink: { findMany: vi.fn(async () => []) },
    pluggySyncRun: { findMany: vi.fn(async () => []) },
  },
}));
vi.mock("@/lib/db", () => ({ default: db }));
vi.mock("@/lib/auth-utils", () => ({
  getAuthContext: auth,
  handleApiError: (e: Error) => Response.json({}, { status: e.message === "Unauthorized" ? 401 : 403 }),
}));

const card = { id: "c", name: "Lua", billingCycleDay: 4, dueDateDay: 10, creditLimit: null,
  rotativoRateMonth: 9.9, parcelamentoRate: null, cetAnual: null };

beforeEach(() => {
  vi.clearAllMocks();
  db.origin.findMany.mockResolvedValue([card]);
});

it("exige sessão e permissão de ver lançamentos", async () => {
  auth.mockRejectedValueOnce(new Error("Unauthorized"));
  expect((await GET()).status).toBe(401);
  auth.mockResolvedValueOnce({ userId: "u", spaceId: "s", ownerFilter: { spaceId: "s" },
    permissions: { canViewTransactions: () => false } });
  expect((await GET()).status).toBe(403);
  expect(db.origin.findMany).not.toHaveBeenCalled();
});

it("devolve os cartões sem identificadores e sem guardar em cache", async () => {
  auth.mockResolvedValue({ userId: "u", spaceId: null, ownerFilter: { userId: "u" }, permissions: null });
  const response = await GET();
  expect(response.headers.get("cache-control")).toContain("no-store");
  const { cards } = await response.json();
  expect(cards).toEqual([{ name: "Lua", inUse: false, creditLimit: null, bill: null,
    rates: { rotativoRateMonth: 9.9, parcelamentoRate: null, cetAnual: null } }]);
  expect(JSON.stringify(cards)).not.toContain('"c"');
});

it("no espaço com visão limitada mede o uso só pelos lançamentos visíveis, sem fonte pessoal", async () => {
  auth.mockResolvedValue({ userId: "u", spaceId: "s", ownerFilter: { spaceId: "s" },
    permissions: { canViewTransactions: () => true, canViewAllTransactions: () => false, canViewIncomes: () => false } });
  expect((await GET()).status).toBe(200);
  expect(db.transaction.groupBy.mock.calls[0][0].where).toMatchObject({ spaceId: "s", createdByUserId: "u" });
  expect(db.pluggyAccountLink.findMany).not.toHaveBeenCalled();
});
