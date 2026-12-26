import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Row } from "../mocks/memory-db";

/**
 * Lançamento privado: no espaço, só aparece para quem o criou. Para as outras pessoas a
 * resposta tem que ser igual à de um espaço em que ele não existe.
 */
type Role = "ADMIN" | "MEMBER" | "LIMITED" | "PERSONAL";

const { db, context } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  context: { userId: "bob", role: "ADMIN" as string },
}));

vi.mock("@/lib/db", async () => ({ default: (await import("../mocks/memory-db")).createMemoryPrisma(db) }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  const { SpacePermissions } = await import("@/lib/space-context");
  const forbiddenResponse = () => NextResponse.json({}, { status: 403 });
  return {
    getAuthenticatedUserId: vi.fn(async () => context.userId),
    getAuthContext: vi.fn(async () => {
      const personal = context.role === "PERSONAL";
      return {
        userId: context.userId,
        spaceId: personal ? null : "space-1",
        permissions: personal ? null : new SpacePermissions(context.role as "ADMIN"),
        ownerFilter: personal ? { userId: context.userId } : { spaceId: "space-1" },
      };
    }),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse,
    handleApiError: (error: Error) => {
      if (error.message === "Forbidden") return forbiddenResponse();
      throw error;
    },
  };
});

import { GET as alerts } from "@/app/api/alerts/count/route";
import { GET as bills } from "@/app/api/bills/route";
import { GET as cards } from "@/app/api/cards/summary/route";
import { DELETE as deleteCategory, GET as category } from "@/app/api/categories/[id]/route";
import { GET as exportCsv } from "@/app/api/export/route";
import { GET as cardScore } from "@/app/api/insights/card-score/route";
import { GET as duplicates } from "@/app/api/insights/duplicates/route";
import { GET as financialScore } from "@/app/api/insights/financial-score/route";
import { GET as installmentAlerts } from "@/app/api/insights/installment-alerts/route";
import { GET as insightProjection } from "@/app/api/insights/projection/route";
import { POST as cancelInstallment } from "@/app/api/installments/[id]/cancel/route";
import { DELETE as deleteInstallment, GET as installments } from "@/app/api/installments/route";
import { GET as investment } from "@/app/api/investments/[id]/route";
import { GET as projection } from "@/app/api/projection/route";
import { POST as generateRecurring } from "@/app/api/recurring/[id]/generate/route";
import { DELETE as deleteRecurring, GET as recurringById, PUT as updateRecurring } from "@/app/api/recurring/[id]/route";
import { GET as pendingRecurring } from "@/app/api/recurring/pending/route";
import { GET as recurring } from "@/app/api/recurring/route";
import { GET as recurringSuggestions } from "@/app/api/recurring/suggestions/route";
import { GET as annual } from "@/app/api/reports/annual/route";
import { GET as calendar } from "@/app/api/spending/calendar/route";
import { GET as categoryTrends } from "@/app/api/reports/category-trends/route";
import { GET as fixedVariable } from "@/app/api/reports/fixed-variable/route";
import { GET as installmentsReport } from "@/app/api/reports/installments/route";
import { GET as netWorth } from "@/app/api/reports/net-worth/route";
import { GET as origins } from "@/app/api/reports/origins/route";
import { GET as recurringGrowth } from "@/app/api/reports/recurring-growth/route";
import { GET as subscriptions } from "@/app/api/reports/subscriptions/route";
import { GET as topMerchants } from "@/app/api/reports/top-merchants/route";
import { GET as simulationData } from "@/app/api/simulation/data/route";
import { POST as migrate } from "@/app/api/spaces/[spaceId]/migrate/route";
import { GET as summary } from "@/app/api/summary/route";
import { POST as makeRecurring } from "@/app/api/transactions/[id]/make-recurring/route";
import { DELETE as deleteTransaction, GET as transaction, PUT as updateTransaction } from "@/app/api/transactions/[id]/route";
import { POST as checkDuplicates } from "@/app/api/transactions/check-duplicates/route";
import { POST as checkRecurring } from "@/app/api/transactions/check-recurring-matches/route";
import { GET as transactions } from "@/app/api/transactions/route";
import { DELETE as purgeTrash, GET as trash, PUT as restoreTrash } from "@/app/api/transactions/trash/route";
import { GET as unusual } from "@/app/api/transactions/unusual/route";

const shopping = { id: "compras", name: "Compras", color: "#111111" };
const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);

function add(id: string, owner: string | null, overrides: Row = {}): Row {
  const row = {
    id, description: `Loja ${owner}`, amount: -100, date: noon(2026, 12, 10), type: "EXPENSE", origin: "Cartão", categoryId: "compras",
    category: shopping, isFixed: false, isInstallment: false, installmentId: null, currentInstallment: null, totalInstallments: null,
    recurringExpenseId: null, installment: null, investmentTransaction: null, pluggyLinks: [], deletedAt: null, isPrivate: false,
    userId: owner ?? "ana", createdByUserId: owner, spaceId: "space-1", ...overrides,
  };
  db.transaction.push(row);
  return row;
}

/** Um conjunto completo de lançamentos. Com isPrivate, tudo leva "Segredo" na descrição. */
function addSet(key: string, owner: string, scale: number, isPrivate: boolean) {
  const name = isPrivate ? "Segredo" : `Loja ${owner}`;
  const put = (id: string, amount: number, overrides: Row = {}) =>
    add(`${key}-${id}`, owner, { description: `${name} ${id}`, amount: -amount * scale, isPrivate, ...overrides });
  put("compra", 10);
  put("repetida", 7, { description: `${name} dupla` });
  put("repetida2", 7, { description: `${name} dupla`, date: noon(2026, 12, 11) });
  put("fixa", 3, { isFixed: true });
  put("renda", -1000, { type: "INCOME", categoryId: null, category: null });
  put("apagada", 5, { deletedAt: noon(2026, 1, 1) });
  for (const month of [9, 10, 11]) put(`padaria${month}`, 1, { description: `${name} padaria`, date: noon(2026, month, 5) });
  put("cara", 50, { description: `${name} padaria cara` });
  put("avulsa", 4, { description: `${name} avulsa 1/4`, isInstallment: true, currentInstallment: 1, totalInstallments: 4 });

  const installment = {
    id: `${key}-grupo`, description: `${name} geladeira`, totalInstallments: 3, installmentAmount: 6 * scale, totalAmount: 18 * scale,
    startDate: noon(2026, 12, 12), origin: "Cartão", userId: owner, spaceId: "space-1",
  };
  db.installment.push(installment);
  for (let n = 1; n <= 3; n++) {
    put(`parcela${n}`, 6, {
      date: noon(2026, 11 + n, 12), isInstallment: true, installmentId: installment.id, currentInstallment: n, totalInstallments: 3, installment,
    });
  }

  db.recurringExpense.push({
    id: `${key}-recorrente`, description: `${name} academia`, defaultAmount: 8 * scale, dayOfMonth: 5, type: "EXPENSE", origin: "Cartão",
    categoryId: "compras", category: shopping, isActive: true, autoGenerate: true, userId: owner, spaceId: "space-1",
  });
  put("cobranca", 8, { description: `${name} academia`, recurringExpenseId: `${key}-recorrente`, isFixed: true });
}

function removePrivate() {
  db.transaction = db.transaction.filter((row) => !row.isPrivate);
  db.installment = db.installment.filter((row) => row.id !== "privado-grupo");
  db.recurringExpense = db.recurringExpense.filter((row) => row.id !== "privado-recorrente");
}

interface Options {
  id?: string;
  query?: string;
  body?: unknown;
}
async function call(handler: unknown, { id = "", query = "month=12&year=2026", body }: Options = {}) {
  const request = new NextRequest(`http://localhost/api?${query}`, {
    method: "POST",
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const response = await (handler as (request: NextRequest, extra: unknown) => Promise<Response>)(request, {
    params: Promise.resolve({ id, spaceId: "space-1" }),
  });
  return { status: response.status, text: await response.text() };
}
async function get(handler: unknown, options?: Options) {
  const { status, text } = await call(handler, options);
  expect(status).toBe(200);
  return JSON.parse(text);
}
function enterAs(userId: string, role: Role) {
  context.userId = userId;
  context.role = role;
}
const snapshot = () => JSON.stringify(db);
const find = (id: string) => db.transaction.find((row) => row.id === id);

const READ_ENDPOINTS: Record<string, unknown> = {
  transactions, trash, exportCsv, unusual, summary, bills, cards, alerts, installments, recurring, pendingRecurring, recurringSuggestions,
  projection, simulationData, cardScore, duplicates, financialScore, installmentAlerts, insightProjection, annual, calendar, categoryTrends,
  fixedVariable, installmentsReport, netWorth, origins, recurringGrowth, subscriptions, topMerchants, category,
};
const read = (name: string) => call(READ_ENDPOINTS[name], { id: "compras" });

describe("lançamento privado", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    for (const name of [
      "transaction", "installment", "recurringExpense", "billPayment", "origin", "budget", "category", "categoryRule", "settings",
      "investment", "investmentSnapshot", "spaceMember",
    ]) db[name] = [];
    db.space = [{ id: "space-1", createdBy: "bob" }];
    db.origin.push({ id: "cartao", name: "Cartão", type: "CREDIT_CARD", creditLimit: 100000, billingCycleDay: 28, spaceId: "space-1" });
    db.category.push({ ...shopping, spaceId: "space-1", flexibilityType: null });
    db.budget.push({ categoryId: "compras", category: shopping, amount: 10000, isActive: true, spaceId: "space-1" });
    addSet("bob", "bob", 1, false);
    addSet("ana", "ana", 1, false);
    addSet("privado", "ana", 1000, true);
  });
  afterEach(() => vi.useRealTimers());

  describe.each(["ADMIN", "MEMBER", "LIMITED"] as const)("para outra pessoa com papel %s", (role) => {
    beforeEach(() => enterAs("bob", role));

    it.each(Object.keys(READ_ENDPOINTS))("%s responde como se ele não existisse", async (name) => {
      const { status, text } = await read(name);
      expect(status).toBe(200);
      expect(text).not.toContain("Segredo");
      expect(text).not.toContain("privado-");
      removePrivate();
      expect(text).toBe((await read(name)).text);
    });

    it("as checagens da importação não o consideram", async () => {
      const body = {
        origin: "Cartão",
        transactions: [
          { description: "Segredo compra", amount: -10000, date: "2026-12-10" },
          { description: "Segredo mensal", amount: -1, date: "2026-12-20" },
          { description: "Segredo parcela 2/3", amount: -6000, date: "2027-01-12" },
        ],
      };
      expect(await get(checkDuplicates, { body })).toMatchObject({ duplicates: [], relatedInstallments: [] });
      const { matches, unmatched } = await get(checkRecurring, { body });
      expect(matches).toEqual([]);
      expect(JSON.stringify(unmatched)).not.toContain("Segredo");
    });

    it("não pode ser aberto nem alterado pelo identificador", async () => {
      const edit = { description: "x", amount: 1, date: "2026-12-01", type: "EXPENSE", origin: "Cartão" };
      const plan = { description: "x", defaultAmount: 1, dayOfMonth: 1, type: "EXPENSE", origin: "Cartão" };
      const before = snapshot();
      const attempts = [
        call(transaction, { id: "privado-compra" }),
        call(updateTransaction, { id: "privado-compra", body: edit }),
        call(deleteTransaction, { id: "privado-compra" }),
        call(makeRecurring, { id: "privado-compra", body: {} }),
        call(restoreTrash, { body: { id: "privado-apagada" } }),
        call(purgeTrash, { query: "id=privado-apagada" }),
        call(cancelInstallment, { id: "privado-grupo" }),
        call(deleteInstallment, { query: "id=privado-grupo" }),
        call(recurringById, { id: "privado-recorrente" }),
        call(updateRecurring, { id: "privado-recorrente", body: plan }),
        call(deleteRecurring, { id: "privado-recorrente" }),
        call(generateRecurring, { id: "privado-recorrente", body: { month: 3, year: 2027 } }),
      ];
      expect((await Promise.all(attempts)).map(({ status }) => status)).toEqual(attempts.map(() => 404));
      expect(snapshot()).toBe(before);
    });

    it("esvaziar a lixeira não o apaga", async () => {
      await get(purgeTrash, { query: "cleanOld=true" });
      expect(find("privado-apagada")).toBeDefined();
      expect(find("bob-apagada")).toBeUndefined();
    });
  });

  describe.each(["ADMIN", "MEMBER", "LIMITED"] as const)("para quem criou, com papel %s", (role) => {
    beforeEach(() => enterAs("ana", role));

    it.each(Object.keys(READ_ENDPOINTS))("%s continua igual ao de um lançamento comum", async (name) => {
      const withoutFlag = (text: string) => text.replaceAll('"isPrivate":true', '"isPrivate":false');
      const { text } = await read(name);
      for (const row of db.transaction) row.isPrivate = false;
      expect(withoutFlag(text)).toBe((await read(name)).text);
    });

    it("pode abrir, alterar e excluir", async () => {
      expect((await get(transactions, { query: "search=" })).map((t: Row) => t.id)).toContain("privado-compra");
      expect((await call(transaction, { id: "privado-compra" })).status).toBe(200);
      expect((await call(cancelInstallment, { id: "privado-grupo" })).status).toBe(200);
      expect((await call(recurringById, { id: "privado-recorrente" })).status).toBe(200);
      expect((await call(deleteTransaction, { id: "privado-compra" })).status).toBe(200);
    });
  });

  it("os totais diferem entre quem criou e as outras pessoas", async () => {
    enterAs("ana", "ADMIN");
    const creator = (await get(summary)).summary.expense;
    enterAs("bob", "ADMIN");
    const other = (await get(summary)).summary.expense;
    expect(creator - other).toBe((10 + 7 + 7 + 3 + 50 + 4 + 6 + 8) * 1000);
  });

  it("conta pessoal não muda, mesmo com lançamento marcado como privado", async () => {
    enterAs("ana", "PERSONAL");
    expect((await get(transactions)).map((t: Row) => t.id)).toContain("privado-compra");
    find("privado-compra")!.createdByUserId = "outro";
    expect((await get(transactions)).map((t: Row) => t.id)).toContain("privado-compra");
  });

  it.each(["ADMIN", "MEMBER"] as const)("sem autor gravado, continua visível para %s", async (role) => {
    enterAs("bob", role);
    for (const row of db.transaction) if (row.isPrivate) row.createdByUserId = null;
    expect((await get(transactions)).map((t: Row) => t.id)).toContain("privado-compra");
    expect((await get(installments)).map((i: Row) => i.id)).toContain("privado-grupo");
    expect((await get(summary)).summary.expense).toBeGreaterThan(10000);
    expect((await call(transaction, { id: "privado-compra" })).status).toBe(200);
  });

  describe("compra ou recorrente só em parte privada", () => {
    beforeEach(() => {
      enterAs("bob", "ADMIN");
      find("ana-parcela2")!.isPrivate = true;
      find("ana-parcela2")!.description = "Segredo parcela";
      add("extra", "ana", { description: "Segredo extra", isPrivate: true, recurringExpenseId: "bob-recorrente", date: noon(2027, 3, 5) });
    });

    it("a parte privada não aparece", async () => {
      const [group] = (await get(installments)).filter((i: Row) => i.id === "ana-grupo");
      expect(group.transactions.map((t: Row) => t.id)).toEqual(["ana-parcela1", "ana-parcela3"]);
      expect((await call(recurring)).text).not.toContain("Segredo");
      expect((await call(recurringGrowth, { query: "year=2027" })).text).not.toContain("Segredo");
    });

    it("cancelar ou excluir a compra apagaria a parcela privada, então não é permitido", async () => {
      const before = snapshot();
      expect((await call(cancelInstallment, { id: "ana-grupo" })).status).toBe(404);
      expect((await call(deleteInstallment, { query: "id=ana-grupo" })).status).toBe(404);
      expect(snapshot()).toBe(before);
    });

    it("gerar recorrente já lançada em privado avisa sem mostrar o lançamento", async () => {
      const { status, text } = await call(generateRecurring, { id: "bob-recorrente", body: { month: 3, year: 2027 } });
      expect(status).toBe(400);
      expect(JSON.parse(text)).toEqual({ error: "Já existe uma transação para este mês" });
    });
  });

  it("detalhe de fatura com compra privada no cartão só vai para quem criou", async () => {
    db.billPayment.push({
      id: "pagamento", billMonth: 12, billYear: 2026, origin: "Cartão", totalBillAmount: 100000, amountPaid: 50, amountCarried: 99950, interestAmount: 0,
      paymentType: "PARTIAL", entryTransactionId: "entrada", carryoverTransactionId: null, linkedTransactionId: null, installmentId: null,
      installment: null, userId: "bob",
    });
    add("entrada", "bob", { description: "Pagamento Fatura - Cartão", amount: -50, date: noon(2026, 12, 20) });
    enterAs("ana", "ADMIN");
    expect((await get(summary)).billEvidence.bills).toHaveLength(1);
    enterAs("bob", "ADMIN");
    expect((await get(summary)).billEvidence.bills).toEqual([]);
    removePrivate();
    expect((await get(summary)).billEvidence.bills).toHaveLength(1);
  });

  it("lançamento ligado a investimento não aparece no detalhe do investimento", async () => {
    db.investment.push({
      id: "inv", name: "Reserva", spaceId: "space-1", transactions: [
        { id: "aporte-1", amount: 10, linkedTransaction: find("privado-compra") },
        { id: "aporte-2", amount: 20, linkedTransaction: find("ana-compra") },
      ],
    });
    const linked = async () => (await get(investment, { id: "inv" })).transactions.map((t: { linkedTransaction: Row | null }) => t.linkedTransaction?.id ?? null);
    enterAs("bob", "ADMIN");
    expect(await linked()).toEqual([null, "ana-compra"]);
    enterAs("ana", "ADMIN");
    expect(await linked()).toEqual(["privado-compra", "ana-compra"]);
  });

  it("categoria usada só em lançamento privado de outra pessoa continua protegida contra exclusão", async () => {
    enterAs("bob", "ADMIN");
    db.transaction = db.transaction.filter((row) => row.isPrivate);
    expect((await get(category, { id: "compras" }))._count.transactions).toBe(0);
    expect((await call(deleteCategory, { id: "compras" })).status).toBe(400);
  });

  it("copiar os dados pessoais para o espaço mantém a marca de privado", async () => {
    enterAs("ana", "ADMIN");
    db.spaceMember.push({ spaceId: "space-1", userId: "ana", role: "ADMIN", hasMigrated: false });
    db.transaction = [];
    add("pessoal", "ana", { spaceId: null, isPrivate: true });
    add("pessoal-comum", "ana", { spaceId: null });
    expect((await call(migrate)).status).toBe(200);
    const copies = db.transaction.filter((row) => row.spaceId === "space-1");
    expect(copies.map((row) => row.isPrivate)).toEqual([true, false]);
  });
});
