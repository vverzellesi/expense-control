import { describe, expect, it, vi } from "vitest";
import { loadCardLines, loadStatements, rankByUsage, readBank } from "./data";
import type { AuthContext } from "@/lib/auth-utils";

const { links, runs, transactions, origins, groupBy } = vi.hoisted(() => ({
  links: vi.fn(), runs: vi.fn(() => [] as unknown[]), transactions: vi.fn(), origins: vi.fn(),
  groupBy: vi.fn(async (_args: { _sum?: unknown }) => [] as unknown[]),
}));
const sync = new Date("2025-05-20T12:00:00Z");
vi.mock("@/lib/db", () => ({ default: {
  pluggyAccountLink: { findMany: () => [{ id: "a", originId: "card", accountType: "CREDIT", lastSuccessfulSyncAt: sync }] },
  pluggySyncRun: { findMany: runs },
  transaction: { findMany: transactions, groupBy },
  recurringExpense: { findMany: () => [] },
  origin: { findMany: origins },
  settings: { findMany: () => [{ key: "card-cycle:personal:card", value: JSON.stringify({
    base: { billingCycleDay: 16, dueDateDay: 23 },
    changes: [{ from: "2025-06", billingCycleDay: 7, dueDateDay: 11 }],
  }) }] },
  pluggyTransactionLink: { findMany: links },
} }));

describe("evidência do emissor", () => {
  it("preserva somente a linha bancária excluída do consumo mesmo com cópia local apagada", async () => {
    const line = {
      accountLinkId: "a", direction: "CREDIT", billId: "cycle", sourceStatus: "POSTED", lastSeenAt: sync,
      sourceAmountCents: 1200, sourceDate: sync, ledgerDate: sync, currencyCode: "BRL", creditKind: "bill_payment",
      sourceDescription: "Crédito do banco", disposition: "excluded", transactionId: "deleted",
      transaction: { userId: "u", spaceId: null, deletedAt: sync, origin: "Cartão", description: "Cópia" },
    };
    links.mockResolvedValue([line, { ...line, disposition: "created" },
      { ...line, transaction: { ...line.transaction, userId: "other" } },
      { ...line, transaction: { ...line.transaction, spaceId: "space" } }]);
    const data = await readBank({ userId: "u", spaceId: null, ownerFilter: { userId: "u" } } as AuthContext,
      [{ id: "card", name: "Cartão", billingCycleDay: null, dueDateDay: null }]);
    expect(data?.lines).toEqual([expect.objectContaining({
      id: null, description: "Crédito do banco", kind: "payment", cents: 1200, confirmed: true,
    })]);
  });
});

it("prioriza a fatura emitida e descarta a parcela local adiantada pelo novo corte", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(sync);
  try {
    const ctx = { userId: "u", spaceId: null, ownerFilter: { userId: "u" }, permissions: null };
    origins.mockResolvedValue([{ id: "card", name: "Cartão", billingCycleDay: 7, dueDateDay: 11 }]);
    const tx = { id: "tx", userId: "u", spaceId: null, origin: "Cartão", type: "EXPENSE", date: sync,
      updatedAt: sync, description: "Mesa", amount: 4, isInstallment: true, installmentId: "group",
      currentInstallment: 2, totalInstallments: 4 };
    const bill = { dueDate: "2025-05-19", totalCents: 400, debitsCents: 400, creditsCents: 0,
      transactions: 1, previousTotalCents: null, reason: "first_in_series", residueCents: null };
    runs.mockReturnValue([{ startedAt: sync, checks: { accounts: [
      { accountType: "CREDIT", status: "ok", bills: { list: [bill], orphanTransactions: 0 } },
    ] } }]);
    const posted = { accountLinkId: "a", direction: "DEBIT", billId: "cycle", sourceStatus: "POSTED",
      lastSeenAt: sync, sourceAmountCents: 400, sourceDate: sync, ledgerDate: sync, currencyCode: "BRL",
      sourceDescription: "Mesa", disposition: "created", transactionId: tx.id, transaction: tx };
    links.mockResolvedValue([posted]);
    transactions.mockResolvedValueOnce([{ ...tx, id: "future", currentInstallment: 4 },
      { ...tx, id: "other", installmentId: "other", description: "Cadeira" }]).mockResolvedValue([]);
    expect((await loadStatements(ctx, 2025, 5, null))?.statement).toMatchObject({ source: "bank", dueDate: "2025-05-19" });
    const result = await loadStatements(ctx, 2025, 6, null);
    expect(result?.statement?.items.map(item => item.id)).toEqual(["other"]);
    expect(result?.statement?.startDate).toBe("2025-05-17");
    expect(result?.forecast?.[0].committedCents).toBe(800);

    const next = { ...tx, currentInstallment: 3 };
    links.mockResolvedValue([posted, { ...posted, billId: null, sourceStatus: "PENDING",
      transactionId: "pending", transaction: { ...next, id: "pending" } }]);
    transactions.mockResolvedValueOnce([{ ...next, id: "copy" }]);
    const withPending = await loadStatements(ctx, 2025, 6, null);
    expect(withPending?.statement?.items.map(item => item.id)).toEqual(["pending"]);
    expect(withPending?.forecast?.map(b => b.committedCents)).toEqual([400, 400, null]);
  } finally {
    vi.useRealTimers();
    runs.mockReset();
  }
});

describe("cartão em uso", () => {
  const usage = (recentCents: number, lastMovement: string | null, connected = false) =>
    ({ recentCents, lastMovement, connected });
  const cards = ["Aurora", "Brisa", "Cometa", "Duna"].map(name => ({ id: name, name }));

  it("ordena pelo gasto recente, usa a conta conectada como desempate e recolhe quem não usa há 12 meses", () => {
    const ranked = rankByUsage(cards, new Map([
      ["Brisa", usage(5000, "2026-12-20")],
      ["Cometa", usage(5000, "2026-12-01", true)],
      ["Duna", usage(0, "2025-11-01")],
    ]), "2026-12-23");
    expect(ranked.map(c => [c.name, c.inUse])).toEqual([
      ["Cometa", true], ["Brisa", true], ["Duna", false], ["Aurora", false],
    ]);
  });

  it("mantém em uso quem gastou no ano, mesmo sem gasto nos últimos 90 dias", () => {
    const ranked = rankByUsage(cards, new Map([["Duna", usage(0, "2026-03-01")]]), "2026-12-23");
    expect(ranked[0]).toMatchObject({ name: "Duna", inUse: true });
  });
});

it("abre a fatura aberta de cada cartão em uso e marca a regra cadastrada para o vencimento", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2025-06-02T12:00:00Z"));
  try {
    const ctx = { userId: "u", spaceId: null, ownerFilter: { userId: "u" }, permissions: null };
    origins.mockResolvedValue([
      { id: "card", name: "Cartão", billingCycleDay: 16, dueDateDay: 23, creditLimit: 1000 },
      { id: "velho", name: "Antigo", billingCycleDay: 5, dueDateDay: 12 },
    ]);
    groupBy.mockImplementation(async (args) => args._sum
      ? [{ origin: "Cartão", _sum: { amount: -4 } }]
      : [{ origin: "Cartão", _max: { date: new Date("2025-06-01T12:00:00Z") } }]);
    runs.mockReturnValue([]);
    links.mockResolvedValue([]);
    transactions.mockResolvedValue([{ id: "tx", userId: "u", spaceId: null, origin: "Cartão", type: "EXPENSE",
      date: new Date("2025-06-01T12:00:00Z"), updatedAt: new Date("2025-06-01T12:00:00Z"), description: "Mesa", amount: -4 }]);
    // A vigência de junho vale para o vencimento de junho: fechamento em 7, vencimento em 11.
    const lines = await loadCardLines(ctx as AuthContext);
    expect(lines.map(l => [l.name, l.inUse])).toEqual([["Cartão", true], ["Antigo", false]]);
    expect(lines[0].bill).toEqual({ period: { year: 2025, month: 6 }, status: "open", source: "estimate",
      totalCents: 400, closingDate: "2025-06-07", dueDate: "2025-06-11" });
    expect(lines[1].bill).toBeNull();
    const data = await loadStatements(ctx as AuthContext, null, null, null);
    expect(data).toMatchObject({ origin: "Cartão", period: { year: 2025, month: 6 }, ruleRegistered: true });
    expect((await loadStatements(ctx as AuthContext, 2025, 5, null))?.ruleRegistered).toBe(false);
  } finally {
    vi.useRealTimers();
    groupBy.mockReset();
    transactions.mockReset();
  }
});
