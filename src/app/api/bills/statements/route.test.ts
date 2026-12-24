import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { loadPurchaseTrail } from "@/lib/card-statements/trail";

const { db, auth } = vi.hoisted(() => ({
  auth: vi.fn(),
  db: {
    settings: { findMany: vi.fn(async () => []) },
    space: { findUniqueOrThrow: vi.fn(async () => ({ createdBy: "owner" })) },
    origin: { findMany: vi.fn() }, transaction: { findMany: vi.fn(), groupBy: vi.fn(async (_args: { _sum?: unknown; where?: unknown }) => [] as unknown[]) },
    recurringExpense: { findMany: vi.fn(async () => []) },
    pluggyAccountLink: { findMany: vi.fn() }, pluggyTransactionLink: { findMany: vi.fn() },
    pluggySyncRun: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/db", () => ({ default: db }));
vi.mock("@/lib/auth-utils", () => ({
  getAuthContext: auth,
  handleApiError: (e: Error) => Response.json({}, { status: e.message === "Unauthorized" ? 401 : 403 }),
}));

const ctx = { userId: "u", ownerFilter: { userId: "u" }, spaceId: null, permissions: null };
const card = { name: "Azul & Lua", id: "c", type: "CREDIT_CARD", billingCycleDay: 4, dueDateDay: 10 };
const request = (query = "month=12&year=2026&origin=Azul%20%26%20Lua") =>
  GET(new NextRequest("http://localhost/api/bills/statements?" + query));
const sync = new Date("2026-12-23T15:00Z");
const account = { id: "account", itemId: "item", accountType: "CREDIT", originId: "c", lastSuccessfulSyncAt: sync };
const date = new Date("2026-12-01T01:00Z");
const transaction = { id: "purchase", origin: card.name, type: "EXPENSE", description: "Loja", amount: -12.34,
  date, userId: "u", spaceId: null, deletedAt: null, investmentTransaction: null };
const link = { billId: "private-bill", accountLinkId: account.id, transaction, transactionId: transaction.id,
  sourceDate: date, ledgerDate: date, sourceDescription: "Loja", sourceAmountCents: 1234, direction: "DEBIT",
  sourceStatus: "POSTED", disposition: "created", currencyCode: "BRL", lastSeenAt: sync };
afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(sync);
  auth.mockResolvedValue(ctx);
  db.origin.findMany.mockResolvedValue([card]);
  db.transaction.findMany.mockResolvedValue([]);
  db.transaction.groupBy.mockResolvedValue([]);
  db.pluggyAccountLink.findMany.mockResolvedValue([account]);
  db.pluggyTransactionLink.findMany.mockResolvedValue([link]);
  db.pluggySyncRun.findMany.mockResolvedValue([{ startedAt: sync, checks: { accounts: [
    { accountType: "CREDIT", status: "ok", bills: { orphanTransactions: 0, list: [
      { dueDate: "2026-12-10", totalCents: 1234, debitsCents: 1234, creditsCents: 0, transactions: 1,
        previousTotalCents: null, residueCents: null, result: "not_evaluable", reason: "first_in_series" },
    ] } },
  ] } }]);
});

describe("Consulta de faturas", () => {
  it("valida autenticação e parâmetros antes de consultar", async () => {
    auth.mockRejectedValueOnce(new Error("Unauthorized")).mockRejectedValueOnce(new Error("Forbidden"));
    expect((await request()).status).toBe(401);
    expect((await request()).status).toBe(403);
    for (const query of ["month=1", "year=2026", "month=13&year=2026", "year=2026&month=1x", "month=1&year=26",
      "month=1&month=2&year=2026", "origin="]) {
      expect((await request(query)).status).toBe(400);
    }
    expect(db.origin.findMany).not.toHaveBeenCalled();
  });

  it("sem mês abre a fatura aberta do cartão em uso, e não o primeiro da lista", async () => {
    db.origin.findMany.mockResolvedValue([{ ...card, id: "vazio", name: "Aurora" }, card]);
    db.transaction.groupBy.mockImplementation(async (args: { _sum?: unknown }) => args._sum
      ? [{ origin: card.name, _sum: { amount: -12.34 } }]
      : [{ origin: card.name, _max: { date } }]);
    const data = await (await request("")).json();
    // A fatura de dezembro venceu no dia 10. A aberta é a de janeiro.
    expect(data).toMatchObject({ origin: card.name, cards: [card.name, "Aurora"], period: { month: 1, year: 2027 } });
    expect(db.transaction.groupBy.mock.calls[0][0].where).toMatchObject({
      userId: "u", spaceId: null, type: "EXPENSE", deletedAt: null, origin: { in: ["Aurora", card.name] },
    });
    // Com mês no endereço, a consulta continua sendo a do vencimento pedido.
    expect((await (await request("month=12&year=2026")).json()).period).toEqual({ month: 12, year: 2026 });
  });

  it("só seleciona cartão do titular, sem expor identificadores bancários", async () => {
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const data = await response.json();
    expect(data).toMatchObject({ origin: card.name, cards: [card.name], statement: { totalCents: 1234, closingDate: null } });
    expect(JSON.stringify(data)).not.toContain("private-bill");
    expect(db.origin.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "u", spaceId: null, type: "CREDIT_CARD" },
    }));
    expect((await request("month=12&year=2026&origin=Conta")).status).toBe(404);
  });

  it("usa a data civil do lançamento e devolve reais positivos apenas para compras comprovadas", async () => {
    expect(await loadPurchaseTrail(ctx, 2026, 11)).toEqual([{ id: "purchase", origin: card.name, description: "Loja",
      amount: 12.34, date: "2026-11-30", dueDate: "2026-12-10", billTotal: 12.34, paidDate: null, paidAmount: null }]);
    expect(await loadPurchaseTrail(ctx, 2026, 12)).toEqual([]);
    db.pluggyTransactionLink.findMany.mockResolvedValue([{ ...link, sourceDescription: "Tarifa" }]);
    expect(await loadPurchaseTrail(ctx, 2026, 11)).toEqual([]);
  });

  it("exige conta da mesma conexão e débito de pagamento confirmado para o crédito em aberto", async () => {
    const bank = { ...account, id: "bank", accountType: "BANK" };
    const credit = { ...link, transaction: null, transactionId: null, billId: null, disposition: "excluded",
      direction: "CREDIT", creditKind: "bill_payment", sourceStatus: "PENDING", sourceDate: new Date("2026-12-09T12:00Z") };
    const debit = { ...credit, accountLinkId: "bank", direction: "DEBIT", creditKind: null,
      sourceStatus: "POSTED", reasonCode: "bill_payment_debit", sourceDate: new Date("2026-12-10T12:00Z") };
    db.pluggyAccountLink.findMany.mockResolvedValue([account, bank]);
    db.pluggyTransactionLink.findMany.mockResolvedValue([link, credit, debit]);
    expect((await loadPurchaseTrail(ctx, 2026, 11))[0]).toMatchObject({ paidDate: "2026-12-10", paidAmount: 12.34 });
    db.pluggyAccountLink.findMany.mockResolvedValue([account, { ...bank, itemId: "outra" }]);
    expect((await loadPurchaseTrail(ctx, 2026, 11))[0].paidDate).toBeNull();
    db.pluggyAccountLink.findMany.mockResolvedValue([account, bank]);
    for (const change of [{ sourceStatus: "PENDING" }, { reasonCode: null }, { currencyCode: "USD" }]) {
      db.pluggyTransactionLink.findMany.mockResolvedValue([link, credit, { ...debit, ...change }]);
      expect((await loadPurchaseTrail(ctx, 2026, 11))[0].paidDate).toBeNull();
    }
  });

  it("descarta versões substituídas, reconexões ambíguas e vínculos fora da leitura", async () => {
    for (const change of [{ disposition: "superseded" }, { lastSeenAt: date }, { transaction: { ...transaction, spaceId: "s" } }]) {
      db.pluggyTransactionLink.findMany.mockResolvedValue([{ ...link, ...change }]);
      expect(await loadPurchaseTrail(ctx, 2026, 11)).toEqual([]);
    }
    db.pluggyTransactionLink.findMany.mockResolvedValue([link]);
    db.pluggyAccountLink.findMany.mockResolvedValue([account, { ...account, id: "new" }]);
    expect((await (await request()).json()).statement).toBeNull();
  });

  it("mantém a compra pendente anterior ao corte previsto e não recalcula o mês fechado", async () => {
    const early = new Date("2026-12-02T12:00Z");
    const pending = { ...link, transaction: { ...transaction, id: "early", date: early }, transactionId: "early",
      sourceDate: early, ledgerDate: early, sourceStatus: "PENDING", billId: null };
    db.pluggyTransactionLink.findMany.mockResolvedValue([link, pending]);
    const closed = await (await request()).json();
    expect((await (await request("month=1&year=2027")).json()).statement).toMatchObject({
      status: "open", startDate: "2026-12-05", totalCents: 1234,
      items: [{ outsideCycle: true, pending: true, date: "2026-12-02" }],
    });
    db.origin.findMany.mockResolvedValue([{ ...card, billingCycleDay: 18, dueDateDay: 25 }]);
    expect(await (await request()).json()).toEqual(closed);
  });

  it("não inclui antecipação explícita como compra ou quitação de outra fatura", async () => {
    const advance = { ...link, sourceDescription: "Pagamento antecipado de fatura", transaction: null, transactionId: null,
      direction: "CREDIT", creditKind: "bill_payment", disposition: "excluded", reasonCode: "bill_payment_credit" };
    db.pluggyTransactionLink.findMany.mockResolvedValue([link, advance]);
    db.pluggySyncRun.findMany.mockResolvedValue([{ startedAt: sync, checks: { accounts: [{
      accountType: "CREDIT", status: "ok", bills: { orphanTransactions: 0, list: [{
        dueDate: "2026-12-10", totalCents: 0, debitsCents: 1234, creditsCents: 1234, transactions: 2,
        previousTotalCents: null, residueCents: null, result: "not_evaluable", reason: "first_in_series",
      }] },
    }] } }]);
    expect((await (await request()).json()).statement).toMatchObject({
      paidDate: null, balanceCents: 0, items: [{ kind: "purchase", cents: 1234 }, { kind: "advance", cents: -1234 }],
    });
  });

  it("em espaço limitado consulta apenas despesas visíveis, sem fonte pessoal", async () => {
    const space = { ...ctx, spaceId: "s", ownerFilter: { spaceId: "s" },
      permissions: { canViewTransactions: () => true, canViewAllTransactions: () => false, canViewIncomes: () => false } };
    auth.mockResolvedValue(space);
    expect((await (await request("month=1&year=2027")).json()).statement).toBeNull();
    expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({ spaceId: "s", createdByUserId: "u", type: "EXPENSE" });
    expect(await loadPurchaseTrail(await auth(), 2026, 11)).toEqual([]);
    expect(db.pluggyAccountLink.findMany).not.toHaveBeenCalled();
    expect(db.pluggyTransactionLink.findMany).not.toHaveBeenCalled();
    expect(db.pluggySyncRun.findMany).not.toHaveBeenCalled();
  });
});

it("compara apenas vencimentos consecutivos e preserva o total aberto com parcelas e estorno", async () => {
  const day = new Date("2026-12-12T12:00Z");
  const pending = {
    ...link, sourceDate: day, ledgerDate: day, billId: null, sourceStatus: "PENDING",
    transaction: { ...transaction, id: "parcela", date: day, isInstallment: true, currentInstallment: 2,
      totalInstallments: 3, installmentId: "serie-interna", recurringExpenseId: "regra-interna",
      category: { name: "Casa", color: "#222222" } },
    transactionId: "parcela",
  };
  const refund = {
    ...pending, transaction: null, transactionId: null, creditKind: "refund", direction: "CREDIT",
    sourceDescription: "Estorno", sourceAmountCents: 201,
  };
  db.pluggyTransactionLink.findMany.mockResolvedValue([link, pending, refund]);
  const data = await (await request("month=1&year=2027")).json();
  expect(data.previous.amounts.current).toBe(1234);
  expect(data.statement).toMatchObject({
    totalCents: 1033,
    items: [
      { segment: "inheritedInstallments", category: "Casa", installment: { current: 2, total: 3 } },
      { kind: "credit", refund: true, cents: -201 },
    ],
  });
  expect(JSON.stringify(data)).not.toMatch(/serie-interna|regra-interna/);
  expect(data.forecast[0]).toMatchObject({ committedCents: 1033, layers: [{ label: "Já registrado", cents: 1033 }] });
  const future = await (await request("month=2&year=2027")).json();
  expect(future.previous).toBeUndefined();
  expect(future.forecast[0].committedCents).toBe(1234);
  expect(future.forecast[0]).toEqual(data.forecast[1]);
  const closed = await (await request()).json();
  expect(closed.forecast).toBeUndefined();
  expect(closed.previous).toBeUndefined();
});
