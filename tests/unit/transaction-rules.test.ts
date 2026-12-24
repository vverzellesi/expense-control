import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Row } from "../mocks/memory-db";

/** Regras de gravação de lançamentos e recorrentes, sobre um banco em memória. */
const { db, context } = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  context: { userId: "ana", spaceId: null as string | null, role: "ADMIN" as string },
}));

vi.mock("@/lib/db", async () => ({ default: (await import("../mocks/memory-db")).createMemoryPrisma(db) }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  const { SpacePermissions } = await import("@/lib/space-context");
  return {
    getAuthContext: vi.fn(async () => ({
      userId: context.userId,
      spaceId: context.spaceId,
      permissions: context.spaceId ? new SpacePermissions(context.role as "ADMIN") : null,
      ownerFilter: context.spaceId ? { spaceId: context.spaceId } : { userId: context.userId },
    })),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse: () => NextResponse.json({}, { status: 403 }),
    handleApiError: (error: Error) => {
      throw error;
    },
  };
});

import { GET as bills } from "@/app/api/bills/route";
import { POST as generateRecurring } from "@/app/api/recurring/[id]/generate/route";
import { GET as recurringDetail } from "@/app/api/recurring/[id]/route";
import { PUT as updateTransaction } from "@/app/api/transactions/[id]/route";
import { GET as countTransactions } from "@/app/api/transactions/count/route";
import { GET as listTransactions, POST as createTransaction } from "@/app/api/transactions/route";
import { GET as summary } from "@/app/api/summary/route";

function add(overrides: Row = {}): Row {
  const row = {
    id: `t${db.transaction.length + 1}`, description: "Loja Exemplo", amount: -100, date: new Date(2026, 11, 10, 12), type: "EXPENSE",
    origin: "Conta Exemplo", categoryId: null, isFixed: false, isInstallment: false, recurringExpenseId: null, deletedAt: null,
    isPrivate: false, userId: "ana", createdByUserId: "ana", spaceId: context.spaceId, ...overrides,
  };
  db.transaction.push(row);
  return row;
}

async function call(handler: unknown, id: string, body?: unknown) {
  const request = new NextRequest("http://localhost/api", { method: "POST", ...(body !== undefined && { body: JSON.stringify(body) }) });
  const response = await (handler as (request: NextRequest, extra: unknown) => Promise<Response>)(request, { params: Promise.resolve({ id }) });
  return { status: response.status, data: await response.json() };
}
const edit = (overrides: Row = {}) => ({
  description: "Loja Exemplo", amount: 100, date: "2026-12-10", type: "EXPENSE", origin: "Conta Exemplo", ...overrides,
});
const addRecurring = (id: string, overrides: Row = {}) =>
  db.recurringExpense.push({
    id, description: "Mensal", defaultAmount: 50, dayOfMonth: 5, type: "EXPENSE", origin: "Conta Exemplo", categoryId: null, isActive: true,
    autoGenerate: true, userId: "ana", spaceId: context.spaceId, ...overrides,
  });

beforeEach(() => {
  for (const name of ["transaction", "recurringExpense", "category", "categoryTag", "billPayment", "origin", "installment", "budget", "settings"]) db[name] = [];
  Object.assign(context, { userId: "ana", spaceId: null, role: "ADMIN" });
});

describe("sentido do valor ao editar", () => {
  it.each([
    ["saída, com o valor sem sinal do formulário", -100, 80, -80],
    ["saída, com o valor original", -100, -100, -100],
    ["entrada", 100, 80, 80],
    ["entrada corrigida para saída", 100, -80, -80],
  ])("transferência de %s", async (_name, saved, sent, expected) => {
    const { id } = add({ type: "TRANSFER", amount: saved });
    const { status, data } = await call(updateTransaction, id as string, edit({ type: "TRANSFER", amount: sent }));
    expect(status).toBe(200);
    expect(data.amount).toBe(expected);
  });

  it.each([
    ["gasto que vira transferência continua saindo", "EXPENSE", -100, "TRANSFER", -100],
    ["entrada que vira transferência continua entrando", "INCOME", 100, "TRANSFER", 100],
    ["transferência que vira gasto sai", "TRANSFER", 100, "EXPENSE", -100],
    ["transferência que vira entrada entra", "TRANSFER", -100, "INCOME", 100],
  ])("%s", async (_name, type, saved, nextType, expected) => {
    const { id } = add({ type, amount: saved });
    expect((await call(updateTransaction, id as string, edit({ type: nextType }))).data.amount).toBe(expected);
  });
});

describe("transferência que saiu ou entrou", () => {
  const transfer = (overrides: Row = {}) => edit({ type: "TRANSFER", ...overrides });

  it.each([
    ["sem informar, saiu", {}, -100],
    ["saiu", { transferDirection: "OUT" }, -100],
    ["entrou", { transferDirection: "IN" }, 100],
    ["sentido desconhecido vale como não informado", { transferDirection: "x" }, -100],
  ])("ao criar: %s", async (_name, overrides, expected) => {
    const { status, data } = await call(createTransaction, "", transfer(overrides));
    expect(status).toBe(201);
    expect(data).toMatchObject({ type: "TRANSFER", amount: expected });
  });

  it("vale para cada parcela", async () => {
    await call(createTransaction, "", transfer({ isInstallment: true, totalInstallments: 2 }));
    expect(db.transaction.map((row) => row.amount)).toEqual([-100, -100]);
  });

  it.each([
    ["saída corrigida para entrada", -100, "IN", 100],
    ["entrada corrigida para saída", 100, "OUT", -100],
  ])("ao editar: %s", async (_name, saved, transferDirection, expected) => {
    const { id } = add({ type: "TRANSFER", amount: saved });
    expect((await call(updateTransaction, id as string, transfer({ transferDirection }))).data.amount).toBe(expected);
  });

  it("gasto e receita ignoram o sentido", async () => {
    expect((await call(createTransaction, "", edit({ transferDirection: "IN" }))).data.amount).toBe(-100);
    expect((await call(createTransaction, "", edit({ type: "INCOME", transferDirection: "OUT" }))).data.amount).toBe(100);
  });

  it("fica fora dos totais de gasto e renda", async () => {
    add({ amount: -40 });
    await call(createTransaction, "", transfer());
    await call(createTransaction, "", transfer({ transferDirection: "IN" }));
    const response = await summary(new NextRequest("http://localhost/api?month=12&year=2026"));
    expect((await response.json()).summary).toEqual({ income: 0, expense: 40, balance: -40 });
  });
});

describe("detalhe da recorrente", () => {
  it("não traz lançamentos da lixeira", async () => {
    addRecurring("mensal");
    add({ id: "ativo", recurringExpenseId: "mensal" });
    add({ id: "excluido", recurringExpenseId: "mensal", deletedAt: new Date(2026, 11, 11) });
    const { data } = await call(recurringDetail, "mensal");
    expect(data.transactions.map((transaction: Row) => transaction.id)).toEqual(["ativo"]);
  });
});

describe("lançamento privado em um espaço", () => {
  beforeEach(() => {
    context.spaceId = "space-1";
  });

  describe("gerado por recorrente", () => {
    const generated = async () => (await call(generateRecurring, "mensal", { month: 3, year: 2027 })).data.isPrivate ?? false;

    it("nasce privado quando ela só tem lançamentos privados", async () => {
      addRecurring("mensal");
      add({ recurringExpenseId: "mensal", isPrivate: true });
      expect(await generated()).toBe(true);
    });

    it.each([
      ["não tem lançamentos", []],
      ["tem algum lançamento comum", [true, false]],
    ])("nasce comum quando ela %s", async (_name, flags) => {
      addRecurring("mensal");
      for (const isPrivate of flags) add({ recurringExpenseId: "mensal", isPrivate });
      expect(await generated()).toBe(false);
    });

    it("na conta pessoal não muda", async () => {
      context.spaceId = null;
      addRecurring("mensal");
      add({ recurringExpenseId: "mensal", isPrivate: true });
      expect(await generated()).toBe(false);
    });
  });

  describe("marca de privado", () => {
    it("quem criou pode marcar e desmarcar", async () => {
      const { id } = add();
      expect((await call(updateTransaction, id as string, edit({ isPrivate: true }))).data.isPrivate).toBe(true);
      expect((await call(updateTransaction, id as string, edit({ isPrivate: false }))).data.isPrivate).toBe(false);
    });

    it.each(["ADMIN", "MEMBER"])("%s não muda a de outra pessoa, mas edita o resto", async (role) => {
      const row = add();
      Object.assign(context, { userId: "bob", role });
      expect((await call(updateTransaction, row.id as string, edit({ isPrivate: true, amount: 70 }))).status).toBe(403);
      expect(row).toMatchObject({ isPrivate: false, amount: -100 });
      for (const unchanged of [{}, { isPrivate: false }]) {
        expect((await call(updateTransaction, row.id as string, edit({ amount: 70, ...unchanged }))).status).toBe(200);
      }
      expect(row).toMatchObject({ isPrivate: false, amount: -70 });
    });

    it("sem autor gravado, ninguém muda", async () => {
      const row = add({ createdByUserId: null });
      expect((await call(updateTransaction, row.id as string, edit({ isPrivate: true }))).status).toBe(403);
      expect(row.isPrivate).toBe(false);
    });

    it("na conta pessoal não há restrição", async () => {
      context.spaceId = null;
      const row = add({ createdByUserId: null });
      expect((await call(updateTransaction, row.id as string, edit({ isPrivate: true }))).status).toBe(200);
    });
  });
});

describe("nome dos meses nas faturas", () => {
  it("escreve março com cedilha no período e no saldo anterior", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 3, 10, 12));
    try {
      db.origin.push({ id: "card", type: "CREDIT_CARD", name: "Cartão", userId: "ana", spaceId: null });
      db.billPayment.push({ id: "p", billMonth: 3, billYear: 2027, origin: "Cartão", paymentType: "PARTIAL", amountCarried: 10, userId: "ana" });
      const { data } = await call(bills, "");
      expect(data.bills.map((bill: Row) => bill.label)).toContain("Março 2027");
      expect(data.bills[0].carryover.fromBill).toBe("Março/2027");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("contagem de lançamentos", () => {
  const get = async (handler: unknown, query: string) =>
    (await (handler as (request: NextRequest) => Promise<Response>)(new NextRequest(`http://localhost/api?${query}`))).json();
  const REVIEW = "categoryId=uncategorized&type=EXPENSE&month=12&year=2026";

  beforeEach(() => {
    context.spaceId = "space-1";
    add();
    add({ amount: -30, description: "Mercado Exemplo", categoryId: "mercado", origin: "Cartão Exemplo" });
    add({ amount: 500, type: "INCOME" });
    add({ date: new Date(2026, 10, 30, 12) });
    add({ deletedAt: new Date(2026, 11, 12) });
    add({ isPrivate: true });
    add({ userId: "bob", createdByUserId: "bob" });
    add({ isInstallment: true, installmentId: "grupo", isFixed: true, tags: '["casa"]' });
  });

  it.each([
    "", REVIEW, "month=12&year=2026", "year=2026", "startDate=2026-11-01&endDate=2026-11-30", "search=Mercado", "type=INCOME",
    "origin=Cart%C3%A3o%20Exemplo", "isFixed=true", "isInstallment=true", "isInstallment=true&standalone=true", "tag=casa",
    "minAmount=40&maxAmount=200", "minAmount=40", "maxAmount=40", "includeDeleted=true",
  ])("é o tamanho da lista com os mesmos filtros: %s", async (query) => {
    for (const [userId, role] of [["ana", "ADMIN"], ["bob", "ADMIN"], ["bob", "MEMBER"], ["bob", "LIMITED"]]) {
      Object.assign(context, { userId, role });
      expect(await get(countTransactions, query)).toEqual({ count: (await get(listTransactions, query)).length });
    }
  });

  it("não conta o privado de outra pessoa nem o que o papel não permite ver", async () => {
    const count = async (userId: string, role: string) => {
      Object.assign(context, { userId, role });
      return (await get(countTransactions, REVIEW)).count;
    };
    expect(await count("ana", "ADMIN")).toBe(4);
    expect(await count("bob", "MEMBER")).toBe(3);
    expect(await count("bob", "LIMITED")).toBe(1);
  });

  it("deixa de fora só a compra sem nome que ainda é provisória, quando pedido", async () => {
    const link = (sourceStatus: string, disposition = sourceStatus === "PENDING" ? "pending" : "created") => ({
      creditKind: null,
      sourceStatus,
      disposition,
    });
    const unnamed = "Compra a Vista sem Juros MasterCard";
    add({ description: unnamed, pluggyLinks: [link("PENDING")] });
    add({ description: "COMPRA A VISTA SEM JUROS VISA", pluggyLinks: [link("PENDING")] });
    // Confirmada sem nome: só a pessoa pode categorizar, continua contando.
    add({ description: unnamed, pluggyLinks: [link("POSTED")] });
    add({ description: unnamed, pluggyLinks: [link("PENDING"), link("POSTED")] });
    add({ description: unnamed });
    // Provisória com nome: continua contando.
    add({ description: "Loja Exemplo", pluggyLinks: [link("PENDING")] });
    add({ description: unnamed, categoryId: "mercado", pluggyLinks: [link("PENDING")] });
    Object.assign(context, { userId: "ana", role: "ADMIN" });
    const PENDING = `${REVIEW}&excludePendingUnnamed=true`;
    expect((await get(countTransactions, REVIEW)).count).toBe(10);
    expect((await get(countTransactions, PENDING)).count).toBe(8);
  });
});
