import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth-utils";
import { SpacePermissions } from "@/lib/space-context";
import { GET } from "@/app/api/cash-flow/route";

const db = vi.hoisted(() => ({
  origin: { findMany: vi.fn() },
  settings: { findMany: vi.fn() },
  pluggyAccountLink: { findMany: vi.fn() },
  pluggyTransactionLink: { findMany: vi.fn() },
  transaction: { findMany: vi.fn() },
  billPayment: { findMany: vi.fn() },
  pluggySyncRun: { findMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ default: db }));

const request = () => GET(new NextRequest("http://localhost/api/cash-flow?month=12&year=2025"));
beforeEach(() => {
  for (const model of Object.values(db)) model.findMany.mockResolvedValue([]);
  db.origin.findMany.mockResolvedValue([
    { name: "Conta PJ", type: "DEBIT" },
    { id: "cartão", name: "Cartão", type: "CREDIT_CARD" },
  ]);
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: "u",
    spaceId: null,
    ownerFilter: { userId: "u" },
    permissions: null,
  });
});

it("consulta apenas o titular, inclui débito excluído sem cópia e omite IDs bancários", async () => {
  db.pluggyAccountLink.findMany.mockResolvedValue([
    {
      id: "sigiloso",
      itemId: "sigiloso",
      origin: { name: "Conta PJ" },
      accountType: "BANK",
      enabled: true,
      syncFrom: new Date("2025-11-01T12:00Z"),
      lastSuccessfulSyncAt: new Date("2026-01-01T12:00Z"),
      replacesAccountLinkId: null,
    },
  ]);
  db.pluggyTransactionLink.findMany.mockResolvedValue([
    {
      accountLinkId: "sigiloso",
      sourceDate: new Date("2026-01-01T02:00Z"),
      sourceAmountCents: 123,
      direction: "DEBIT",
      sourceStatus: "POSTED",
      disposition: "excluded",
      reasonCode: "bill_payment_debit",
      sourceDescription: "Pagamento",
      currencyCode: "BRL",
      transaction: null,
      transactionId: null,
      providerId: "sigiloso",
      creditKind: null,
    },
  ]);
  const response = await request();
  expect(response.headers.get("cache-control")).toContain("no-store");
  const data = await response.json();
  expect(data.totals.changeCents).toBe(-123);
  expect(data.movements[0].date).toBe("2025-12-31");
  expect(JSON.stringify(data)).not.toContain("sigiloso");
  expect(db.pluggyAccountLink.findMany.mock.calls[0][0].where).toMatchObject({
    userId: "u",
    origin: { userId: "u", spaceId: null },
  });
  expect(db.pluggyTransactionLink.findMany.mock.calls[0][0].where).toHaveProperty("sourceDate");
  expect(
    db.transaction.findMany.mock.calls.some(
      ([q]) => q.where.pluggyLinks?.none && q.where.userId === "u" && q.where.spaceId === null
    )
  ).toBe(true);
});

it.each(["ADMIN", "LIMITED"] as const)("espaço %s não consulta extrato pessoal nem gera totais", async (role) => {
  vi.mocked(getAuthContext).mockResolvedValue({
    userId: "u",
    spaceId: "s",
    ownerFilter: { spaceId: "s" },
    permissions: new SpacePermissions(role),
  });
  const data = await (await request()).json();
  expect(db.pluggyAccountLink.findMany).not.toHaveBeenCalled();
  expect(db.pluggyTransactionLink.findMany).not.toHaveBeenCalled();
  expect(db.billPayment.findMany).not.toHaveBeenCalled();
  const where = db.transaction.findMany.mock.calls[0][0].where;
  expect(where).toMatchObject({ spaceId: "s", deletedAt: null, pluggyLinks: { none: {} } });
  if (role === "LIMITED")
    expect(where).toMatchObject({ createdByUserId: "u", type: "EXPENSE", investmentTransaction: null });
  else expect(where.OR).toContainEqual({ isPrivate: false });
  expect(data.totals).toBeNull();
  expect(data.comparison).toBeNull();
});

it("compara o calendário e exclui o crédito espelho, sem perder o vínculo com o cartão", async () => {
  const base = {
    enabled: true,
    syncFrom: new Date("2025-11-01T12:00Z"),
    lastSuccessfulSyncAt: new Date("2026-01-01T12:00Z"),
    replacesAccountLinkId: null,
    itemId: "conexão",
  };
  db.pluggyAccountLink.findMany.mockResolvedValue([
    { ...base, id: "bank", accountType: "BANK", origin: { name: "Conta PJ" } },
    { ...base, id: "card", originId: "cartão", accountType: "CREDIT", origin: { name: "Cartão" } },
  ]);
  const date = new Date("2025-12-10T12:00Z");
  const debit = {
    accountLinkId: "bank",
    sourceDate: date,
    sourceAmountCents: 201,
    direction: "DEBIT",
    sourceStatus: "POSTED",
    disposition: "excluded",
    reasonCode: "bill_payment_debit",
    sourceDescription: "Pagamento",
    currencyCode: "BRL",
    transaction: null,
    transactionId: null,
    providerId: null,
    creditKind: null,
  };
  db.pluggyTransactionLink.findMany.mockResolvedValueOnce([
    debit,
    {
      ...debit,
      accountLinkId: "card",
      direction: "CREDIT",
      creditKind: "bill_payment",
      reasonCode: "bill_payment_credit",
    },
  ]);
  db.transaction.findMany
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      {
        id: "c",
        date,
        amount: -4.22,
        type: "EXPENSE",
        description: "Compra",
        origin: "Cartão",
        isPrivate: false,
        pluggyLinks: [],
      },
    ]);
  const data = await (await request()).json();
  expect(data.totals).toEqual({ changeCents: -201, outflowCents: 201, inflowCents: 0 });
  expect(data.comparison).toMatchObject({ spendingCents: 422, differenceCents: -221, residualCents: 0 });
  expect(data.movements[0].bill).toMatchObject({ origin: "Cartão", confirmed: false });
});

it("abre pelo vencimento do documento conciliado e identifica a compra anterior sem somá-la ao débito", async () => {
  const sync = new Date("2026-01-03T15:00Z");
  const date = new Date("2025-12-31T12:00Z");
  const purchase = new Date("2025-11-30T12:00Z");
  db.origin.findMany.mockResolvedValue([{ id: "c", type: "CREDIT_CARD", name: "Lua" }]);
  const account = {
    id: "a",
    itemId: "item",
    origin: { name: "Banco" },
    accountType: "BANK",
    syncFrom: purchase,
    lastSuccessfulSyncAt: sync,
    enabled: true,
    replacesAccountLinkId: null,
  };
  db.pluggyAccountLink.findMany.mockResolvedValue([
    account,
    { ...account, id: "b", originId: "c", origin: { name: "Lua" }, accountType: "CREDIT" },
  ]);
  const debit = {
    accountLinkId: "a",
    sourceDate: date,
    ledgerDate: date,
    sourceAmountCents: 400,
    sourceStatus: "POSTED",
    direction: "DEBIT",
    disposition: "excluded",
    reasonCode: "bill_payment_debit",
    sourceDescription: "Pagamento",
    currencyCode: "BRL",
    creditKind: null,
    transaction: null,
    transactionId: null,
    providerId: null,
    lastSeenAt: sync,
  };
  const credit = {
    ...debit,
    accountLinkId: "b",
    creditKind: "bill_payment",
    direction: "CREDIT",
    sourceStatus: "PENDING",
    reasonCode: "bill_payment_credit",
    billId: null,
  };
  db.pluggyTransactionLink.findMany.mockResolvedValueOnce([debit, credit]).mockResolvedValueOnce([
    debit,
    credit,
    {
      ...debit,
      accountLinkId: "b",
      sourceDate: purchase,
      ledgerDate: purchase,
      disposition: "created",
      billId: "ciclo",
      reasonCode: null,
      transactionId: "t",
      transaction: {
        id: "t",
        userId: "u",
        spaceId: null,
        type: "EXPENSE",
        amount: -4,
        origin: "Lua",
        description: "Compra anterior",
        date: purchase,
      },
    },
  ]);
  const check = {
    dueDate: "2026-01-01",
    totalCents: 400,
    debitsCents: 400,
    creditsCents: 0,
    transactions: 1,
    previousTotalCents: null,
    residueCents: null,
    reason: "first_in_series",
  };
  db.pluggySyncRun.findMany.mockResolvedValue([
    {
      startedAt: sync,
      checks: { accounts: [{ accountType: "CREDIT", status: "ok", bills: { list: [check], orphanTransactions: 0 } }] },
    },
  ]);
  const data = await (await request()).json();
  expect(data.totals.changeCents).toBe(-400);
  expect(data.movements[0].bill).toMatchObject({
    confirmed: true,
    origin: "Lua",
    month: 1,
    year: 2026,
    purchases: [{ description: "Compra anterior", date: "2025-11-30", cents: 400 }],
  });
});
