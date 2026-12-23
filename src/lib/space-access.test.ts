import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ default: {} }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

import { SpacePermissions } from "./space-context";
import {
  canChangePrivacy,
  canSeeTransaction,
  canViewBudgets,
  canViewIncomes,
  canViewInvestments,
  editableInstallments,
  isInSpace,
  lockedTransactions,
  requireInvestmentAccess,
  seesOnlyOwn,
  visibleInstallments,
  visibleRecurring,
  visibleTransactions,
  visibleTransactionsOnly,
  withoutOthersPrivate,
} from "./space-access";

const inSpace = (role: "ADMIN" | "MEMBER" | "LIMITED") => ({
  userId: "user-1",
  permissions: new SpacePermissions(role),
  ownerFilter: { spaceId: "space-1" },
});
const personal = { userId: "user-1", permissions: null, ownerFilter: { userId: "user-1" } };
const notPrivateOfOthers = { OR: [{ isPrivate: false }, { createdByUserId: null }, { createdByUserId: "user-1" }] };

describe("space-access", () => {
  it("contexto pessoal não tem restrição além do dono", () => {
    expect(isInSpace(personal)).toBe(false);
    const isolated = { ...personal, ownerFilter: { userId: personal.userId, spaceId: null } };
    expect(isInSpace(isolated)).toBe(false);
    expect(visibleTransactionsOnly(personal)).toEqual({});
    expect(lockedTransactions(personal)).toBeNull();
    for (const filter of [visibleTransactions, visibleInstallments, visibleRecurring, editableInstallments]) {
      expect(filter(personal)).toEqual({ userId: "user-1" });
    }
    expect(canSeeTransaction(personal, { createdByUserId: "user-2", isPrivate: true })).toBe(true);
  });

  it.each([
    ["contexto pessoal", personal],
    ["ADMIN", inSpace("ADMIN")],
    ["MEMBER", inSpace("MEMBER")],
  ])("%s vê renda, orçamento e investimentos", (_name, ctx) => {
    expect(seesOnlyOwn(ctx)).toBe(false);
    expect([canViewIncomes(ctx), canViewBudgets(ctx), canViewInvestments(ctx)]).toEqual([true, true, true]);
    expect(() => requireInvestmentAccess(ctx)).not.toThrow();
  });

  it.each(["ADMIN", "MEMBER"] as const)("%s vê o espaço inteiro, menos o privado de outras pessoas", (role) => {
    const ctx = inSpace(role);
    expect(isInSpace(ctx)).toBe(true);
    expect(lockedTransactions(ctx)).toBeNull();
    expect(visibleTransactions(ctx)).toEqual({ spaceId: "space-1", ...notPrivateOfOthers });
    expect(visibleInstallments(ctx)).toEqual({
      spaceId: "space-1", OR: [{ transactions: { some: notPrivateOfOthers } }, { transactions: { none: {} } }],
    });
    expect(visibleRecurring(ctx)).toEqual({
      spaceId: "space-1",
      OR: [{ userId: "user-1" }, { transactions: { some: notPrivateOfOthers } }, { transactions: { none: {} } }],
    });
    expect(editableInstallments(ctx)).toEqual({
      spaceId: "space-1", transactions: { none: { isPrivate: true, createdByUserId: { not: "user-1" } } },
    });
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
    expect(withoutOthersPrivate(ctx)).toEqual(notPrivateOfOthers);
    expect([canViewIncomes(ctx), canViewBudgets(ctx), canViewInvestments(ctx)]).toEqual([false, false, false]);
    expect(() => requireInvestmentAccess(ctx)).toThrow("Forbidden");
  });

  it("só quem criou muda a marca de privado em um espaço", () => {
    for (const role of ["ADMIN", "MEMBER", "LIMITED"] as const) {
      expect(canChangePrivacy(inSpace(role), { createdByUserId: "user-1" })).toBe(true);
      expect(canChangePrivacy(inSpace(role), { createdByUserId: "user-2" })).toBe(false);
      expect(canChangePrivacy(inSpace(role), { createdByUserId: null })).toBe(false);
    }
    expect(canChangePrivacy(personal, { createdByUserId: null })).toBe(true);
  });

  it.each([
    // autor, privado, membro vê, limitado vê
    ["user-1", true, true, true],
    ["user-2", false, true, false],
    ["user-2", true, false, false],
    [null, true, true, false],
  ])("autor %s e privado %s", (createdByUserId, isPrivate, member, limited) => {
    expect(canSeeTransaction(inSpace("MEMBER"), { createdByUserId, isPrivate })).toBe(member);
    expect(canSeeTransaction(inSpace("LIMITED"), { createdByUserId, isPrivate })).toBe(limited);
  });
});
