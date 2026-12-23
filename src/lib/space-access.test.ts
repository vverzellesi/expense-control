import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ default: {} }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

import { SpacePermissions } from "./space-context";
import {
  canViewBudgets,
  canViewIncomes,
  canViewInvestments,
  editableInstallments,
  lockedTransactions,
  ownTransactionsOnly,
  requireInvestmentAccess,
  seesOnlyOwn,
  visibleInstallments,
  visibleRecurring,
  visibleTransactions,
} from "./space-access";

const inSpace = (role: "ADMIN" | "MEMBER" | "LIMITED") => ({
  userId: "user-1",
  permissions: new SpacePermissions(role),
  ownerFilter: { spaceId: "space-1" },
});
const personal = { userId: "user-1", permissions: null, ownerFilter: { userId: "user-1" } };

describe("space-access", () => {
  it.each([
    ["contexto pessoal", personal],
    ["ADMIN", inSpace("ADMIN")],
    ["MEMBER", inSpace("MEMBER")],
  ])("%s não tem restrição além do dono", (_name, ctx) => {
    expect(seesOnlyOwn(ctx)).toBe(false);
    expect(ownTransactionsOnly(ctx)).toEqual({});
    expect(lockedTransactions(ctx)).toBeNull();
    for (const filter of [visibleTransactions, visibleInstallments, visibleRecurring, editableInstallments]) {
      expect(filter(ctx)).toEqual(ctx.ownerFilter);
    }
    expect([canViewIncomes(ctx), canViewBudgets(ctx), canViewInvestments(ctx)]).toEqual([true, true, true]);
    expect(() => requireInvestmentAccess(ctx)).not.toThrow();
  });

  it("LIMITED fica com os próprios registros do espaço", () => {
    const ctx = inSpace("LIMITED");
    expect(seesOnlyOwn(ctx)).toBe(true);
    expect(visibleTransactions(ctx)).toEqual({ spaceId: "space-1", createdByUserId: "user-1" });
    expect(visibleInstallments(ctx)).toEqual({ spaceId: "space-1", transactions: { some: { createdByUserId: "user-1" } } });
    expect(visibleRecurring(ctx)).toEqual({ spaceId: "space-1", userId: "user-1" });
    const locked = { OR: [{ createdByUserId: null }, { createdByUserId: { not: "user-1" } }] };
    expect(lockedTransactions(ctx)).toEqual(locked);
    expect(editableInstallments(ctx)).toEqual({
      spaceId: "space-1", transactions: { some: { createdByUserId: "user-1" }, none: locked },
    });
    expect([canViewIncomes(ctx), canViewBudgets(ctx), canViewInvestments(ctx)]).toEqual([false, false, false]);
    expect(() => requireInvestmentAccess(ctx)).toThrow("Forbidden");
  });
});
