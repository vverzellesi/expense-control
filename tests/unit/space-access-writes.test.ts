import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Permissões do espaço compartilhado nos endpoints de escrita e nas checagens da importação.
 * O papel limitado só altera o que lançou e não mexe em investimentos. O banco é um arquivo
 * em memória que aplica os filtros e as gravações.
 */
type Row = Record<string, unknown>;
type Role = "ADMIN" | "MEMBER" | "LIMITED" | "PERSONAL";

const { db, context } = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  context: { role: "LIMITED" as string },
}));

vi.mock("@/lib/auth-utils", async () => {
  const { NextResponse } = await import("next/server");
  const { SpacePermissions } = await import("@/lib/space-context");
  const forbiddenResponse = () => NextResponse.json({}, { status: 403 });
  const personal = () => context.role === "PERSONAL";
  return {
    getAuthContext: vi.fn(async () => ({
      userId: "leo",
      spaceId: personal() ? null : "space-1",
      permissions: personal() ? null : new SpacePermissions(context.role as "LIMITED"),
      ownerFilter: personal() ? { userId: "leo" } : { spaceId: "space-1" },
    })),
    unauthorizedResponse: () => NextResponse.json({}, { status: 401 }),
    forbiddenResponse,
    handleApiError: (error: Error) =>
      error.message === "Forbidden" ? forbiddenResponse() : NextResponse.json({ error: error.message }, { status: 500 }),
  };
});

vi.mock("@/lib/db", () => {
  const PARENT_KEY: Record<string, string> = { installment: "installmentId", recurringExpense: "recurringExpenseId" };
  const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);
  const childrenOf = (name: string, row: Row) => db.transaction.filter((t) => t[PARENT_KEY[name]] === row.id);

  const matches = (name: string, row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([field, condition]) => {
      if (condition === undefined) return true;
      if (field === "OR") return (condition as Row[]).some((option) => matches(name, row, option));
      if (field === "transactions") {
        const { some, none } = condition as { some?: Row; none?: Row };
        const children = childrenOf(name, row);
        return (
          (!some || children.some((child) => matches("transaction", child, some))) &&
          (!none || !children.some((child) => matches("transaction", child, none)))
        );
      }
      const value = comparable(row[field] ?? null) as number;
      if (condition === null || typeof condition !== "object" || condition instanceof Date) return value === comparable(condition);
      return Object.entries(condition).every(([operator, raw]) => {
        const expected = comparable(raw) as number;
        if (operator === "in") return (raw as unknown[]).includes(row[field]);
        // Como no Prisma, "not" com um valor não traz os registros nulos.
        if (operator === "not") return expected === null ? value !== null : value !== null && value !== expected;
        if (operator === "gte") return value >= expected;
        if (operator === "lte") return value <= expected;
        if (operator === "lt") return value !== null && value < expected;
        if (operator === "contains") return String(value).includes(String(raw));
        if (operator === "mode") return true;
        throw new Error(`operador não suportado no teste: ${operator}`);
      });
    });

  const model = (name: string) => {
    const rows = (where?: Row) => db[name].filter((row) => matches(name, row, where));
    const read = (row: Row, { include, select }: { include?: Row; select?: Row } = {}) => {
      const relations = include ?? select ?? {};
      const result = { ...row };
      if (relations.transactions && PARENT_KEY[name]) {
        const nested = (relations.transactions as { where?: Row }).where;
        result.transactions = childrenOf(name, row).filter((t) => matches("transaction", t, nested));
      }
      if (relations.recurringExpense) {
        result.recurringExpense = db.recurringExpense.find((r) => r.id === row.recurringExpenseId) ?? null;
      }
      if (relations._count) result._count = { investments: 0 };
      return result;
    };
    const single = (where: Row) => {
      const [row] = rows(where);
      if (!row) throw new Error("P2025");
      return row;
    };
    const findFirst = async (query: { where?: Row }) => {
      const [row] = rows(query.where);
      return row ? read(row, query) : null;
    };
    const remove = (removed: Row[]) => {
      db[name] = db[name].filter((row) => !removed.includes(row));
      return { count: removed.length };
    };
    return {
      findFirst,
      findUnique: findFirst,
      findUniqueOrThrow: async ({ where }: { where: Row }) => single(where),
      findMany: async (query: { where?: Row } = {}) => rows(query.where).map((row) => read(row, query)),
      count: async ({ where }: { where?: Row } = {}) => rows(where).length,
      create: async ({ data, ...query }: { data: Row }) => {
        const row = { id: `${name}-novo-${db[name].length}`, ...data };
        db[name].push(row);
        return read(row, query);
      },
      update: async ({ where, data, ...query }: { where: Row; data: Row }) => read(Object.assign(single(where), data), query),
      updateMany: async ({ where, data }: { where?: Row; data: Row }) => ({
        count: rows(where).map((row) => Object.assign(row, data)).length,
      }),
      delete: async ({ where }: { where: Row }) => remove([single(where)]),
      deleteMany: async ({ where }: { where?: Row }) => remove(rows(where)),
    };
  };
  const client: object = new Proxy({}, {
    get: (_target, name: string) =>
      name === "$transaction"
        ? async (work: unknown) => (typeof work === "function" ? work(client) : Promise.all(work as unknown[]))
        : model(name),
  });
  return { default: client };
});

import { DELETE as deleteInstallment } from "@/app/api/installments/route";
import { POST as cancelInstallment } from "@/app/api/installments/[id]/cancel/route";
import { DELETE as deleteInvestmentCategory } from "@/app/api/investment-categories/[id]/route";
import { POST as createInvestmentCategory } from "@/app/api/investment-categories/route";
import { DELETE as deleteInvestment, PUT as updateInvestment } from "@/app/api/investments/[id]/route";
import { POST as deposit } from "@/app/api/investments/[id]/deposit/route";
import { PUT as updateValue } from "@/app/api/investments/[id]/value/route";
import { POST as withdraw } from "@/app/api/investments/[id]/withdraw/route";
import { POST as createInvestment } from "@/app/api/investments/route";
import { PUT as updateOrigin } from "@/app/api/origins/route";
import { POST as generateRecurring } from "@/app/api/recurring/[id]/generate/route";
import { DELETE as deleteRecurring, PUT as updateRecurring } from "@/app/api/recurring/[id]/route";
import { POST as createRecurring } from "@/app/api/recurring/route";
import { POST as makeRecurring } from "@/app/api/transactions/[id]/make-recurring/route";
import { DELETE as deleteTransaction, PUT as updateTransaction } from "@/app/api/transactions/[id]/route";
import { POST as checkDuplicates } from "@/app/api/transactions/check-duplicates/route";
import { POST as checkRecurring } from "@/app/api/transactions/check-recurring-matches/route";
import { POST as createTransaction } from "@/app/api/transactions/route";
import { DELETE as purgeTrash, PUT as restoreTrash } from "@/app/api/transactions/trash/route";

const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12);

function addTransaction(id: string, owner: string, overrides: Row = {}) {
  db.transaction.push({
    id, description: `Loja ${owner}`, amount: -100, date: noon(2026, 12, 10), type: "EXPENSE", origin: "Cartão", categoryId: null,
    isFixed: false, isInstallment: false, installmentId: null, currentInstallment: null, totalInstallments: null, recurringExpenseId: null,
    deletedAt: null, isPrivate: false, userId: owner, createdByUserId: owner, spaceId: "space-1", ...overrides,
  });
}

function addPerson(owner: string) {
  addTransaction(`compra-${owner}`, owner);
  addTransaction(`apagada-${owner}`, owner, { deletedAt: noon(2026, 1, 1) });
  db.recurringExpense.push({
    id: `recorrente-${owner}`, description: `Academia ${owner}`, defaultAmount: 80, dayOfMonth: 5, type: "EXPENSE", origin: "Cartão",
    categoryId: null, isActive: true, autoGenerate: true, userId: owner, spaceId: "space-1",
  });
  addTransaction(`cobranca-${owner}`, owner, { description: `Academia ${owner}`, recurringExpenseId: `recorrente-${owner}` });
  db.installment.push({
    id: `parcelamento-${owner}`, description: `Geladeira ${owner}`, totalInstallments: 2, installmentAmount: 50, totalAmount: 100,
    startDate: noon(2020, 1, 10), origin: "Cartão", userId: owner, spaceId: "space-1",
  });
  [noon(2020, 1, 10), noon(2090, 2, 10)].forEach((date, i) =>
    addTransaction(`parcela-${owner}-${i + 1}`, owner, {
      description: `Geladeira ${owner} ${i + 1}/2`, amount: -50, date, isInstallment: true, installmentId: `parcelamento-${owner}`,
      currentInstallment: i + 1, totalInstallments: 2,
    })
  );
}

interface Call {
  handler: unknown;
  id?: string;
  query?: string;
  body?: unknown;
}
async function call({ handler, id = "", query = "", body }: Call) {
  const request = new NextRequest(`http://localhost/api?${query}`, {
    method: "POST",
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const response = await (handler as (request: NextRequest, extra: unknown) => Promise<Response>)(request, {
    params: Promise.resolve({ id }),
  });
  return { status: response.status, text: await response.text() };
}

const RECURRING = { description: "Nova", defaultAmount: 1, dayOfMonth: 1, type: "EXPENSE", origin: "Cartão" };
const TRANSACTION = { description: "Nova", amount: 1, date: "2026-12-01", type: "EXPENSE", origin: "Cartão" };

/** Escritas sobre os registros de uma pessoa. */
const recordWrites = (owner: string): Record<string, Call> => ({
  "alterar recorrente": { handler: updateRecurring, id: `recorrente-${owner}`, body: RECURRING },
  "excluir recorrente": { handler: deleteRecurring, id: `recorrente-${owner}` },
  "gerar recorrente": { handler: generateRecurring, id: `recorrente-${owner}`, body: { month: 3, year: 2027 } },
  "tornar recorrente": { handler: makeRecurring, id: `compra-${owner}`, body: {} },
  "cancelar parcelamento": { handler: cancelInstallment, id: `parcelamento-${owner}` },
  "excluir parcelamento": { handler: deleteInstallment, query: `id=parcelamento-${owner}` },
  "restaurar da lixeira": { handler: restoreTrash, body: { id: `apagada-${owner}` } },
  "excluir da lixeira": { handler: purgeTrash, query: `id=apagada-${owner}` },
  "alterar lançamento": { handler: updateTransaction, id: `compra-${owner}`, body: TRANSACTION },
  "excluir lançamento": { handler: deleteTransaction, id: `compra-${owner}` },
});

const investmentWrites: Record<string, Call> = {
  "criar investimento": { handler: createInvestment, body: { name: "Novo", categoryId: "cat-inv", initialValue: 10 } },
  "alterar investimento": { handler: updateInvestment, id: "inv", body: { name: "Novo" } },
  "excluir investimento": { handler: deleteInvestment, id: "inv" },
  aportar: { handler: deposit, id: "inv", body: { amount: 10 } },
  resgatar: { handler: withdraw, id: "inv", body: { amount: 10 } },
  "atualizar valor": { handler: updateValue, id: "inv", body: { currentValue: 10 } },
  "criar categoria de investimento": { handler: createInvestmentCategory, body: { name: "Nova", color: "#111111" } },
  "excluir categoria de investimento": { handler: deleteInvestmentCategory, id: "cat-inv" },
};

const snapshot = () => JSON.stringify(db);
const find = (table: string, id: string) => db[table].find((row) => row.id === id);

describe("permissões do espaço nas escritas", () => {
  beforeEach(() => {
    for (const name of [
      "space", "settings", "transaction", "installment", "recurringExpense", "origin", "category", "investment", "investmentTransaction", "investmentCategory",
    ]) db[name] = [];
    addPerson("leo");
    addPerson("ana");
    db.space.push({ id: "space-1", createdBy: "leo" });
    db.origin.push({ id: "cartao", name: "Cartão", type: "CREDIT_CARD", creditLimit: 1000, userId: "leo", spaceId: "space-1" });
    db.investmentCategory.push({ id: "cat-inv", name: "Renda Fixa", isDefault: false, userId: "leo", spaceId: "space-1" });
    db.investment.push({
      id: "inv", name: "Reserva", categoryId: "cat-inv", currentValue: 500, totalInvested: 400, totalWithdrawn: 0, userId: "leo", spaceId: "space-1",
    });
  });

  describe("acesso limitado", () => {
    beforeEach(() => {
      context.role = "LIMITED";
    });

    it.each(Object.keys(recordWrites("ana")))("não pode %s de outra pessoa", async (name) => {
      const before = snapshot();
      const { status, text } = await call(recordWrites("ana")[name]);
      expect([403, 404]).toContain(status);
      expect(text).not.toContain("ana");
      expect(snapshot()).toBe(before);
    });

    it.each(Object.keys(investmentWrites))("não pode %s", async (name) => {
      const before = snapshot();
      expect((await call(investmentWrites[name])).status).toBe(403);
      expect(snapshot()).toBe(before);
    });

    it.each(Object.keys(recordWrites("leo")))("continua podendo %s próprio", async (name) => {
      const before = snapshot();
      expect((await call(recordWrites("leo")[name])).status).toBeLessThan(300);
      expect(snapshot()).not.toBe(before);
    });

    it("continua criando lançamento, parcelamento e recorrente", async () => {
      expect((await call({ handler: createTransaction, body: TRANSACTION })).status).toBe(201);
      expect((await call({ handler: createTransaction, body: { ...TRANSACTION, isInstallment: true, totalInstallments: 3 } })).status).toBe(201);
      expect((await call({ handler: createRecurring, body: RECURRING })).status).toBe(201);
    });

    it("cancela parcelamento próprio com todas as parcelas no futuro", async () => {
      find("transaction", "parcela-leo-1")!.date = noon(2090, 1, 10);
      const { status, text } = await call(recordWrites("leo")["cancelar parcelamento"]);
      expect(status).toBe(200);
      expect(JSON.parse(text)).toMatchObject({ cancelledCount: 2, remainingCount: 0 });
    });

    it.each([
      ["outra pessoa", "ana"],
      ["autor desconhecido", null],
    ])("não altera parcelamento que tem parcela de %s", async (_name, createdByUserId) => {
      find("transaction", "parcela-leo-2")!.createdByUserId = createdByUserId;
      const before = snapshot();
      expect((await call(recordWrites("leo")["cancelar parcelamento"])).status).toBe(404);
      expect((await call(recordWrites("leo")["excluir parcelamento"])).status).toBe(404);
      expect(snapshot()).toBe(before);
    });

    it("esvaziar a lixeira apaga só os próprios lançamentos", async () => {
      const { status, text } = await call({ handler: purgeTrash, query: "cleanOld=true" });
      expect(status).toBe(200);
      expect(JSON.parse(text).count).toBe(1);
      expect(find("transaction", "apagada-leo")).toBeUndefined();
      expect(find("transaction", "apagada-ana")).toBeDefined();
    });

    it("gerar recorrente já lançada por outra pessoa não devolve o lançamento dela", async () => {
      find("transaction", "cobranca-leo")!.createdByUserId = "ana";
      const { status, text } = await call({ handler: generateRecurring, id: "recorrente-leo", body: { month: 12, year: 2026 } });
      expect(status).toBe(400);
      expect(JSON.parse(text)).toEqual({ error: "Já existe uma transação para este mês" });
    });

    it("não renomeia origem usada em lançamento de outra pessoa", async () => {
      const before = snapshot();
      expect((await call({ handler: updateOrigin, query: "id=cartao", body: { name: "Outro" } })).status).toBe(403);
      expect(snapshot()).toBe(before);
    });

    it("checagem de duplicata só considera os próprios lançamentos", async () => {
      const check = async (owner: string) => {
        const transactions = [
          { description: `Loja ${owner}`, amount: -100, date: "2026-12-10" },
          { description: `Academia ${owner} mensal`, amount: -999, date: "2026-12-20" },
          { description: `Geladeira ${owner} 2/2`, amount: -50, date: "2026-02-10" },
        ];
        const { status, text } = await call({ handler: checkDuplicates, body: { transactions, origin: "Cartão" } });
        expect(status).toBe(200);
        return JSON.parse(text);
      };
      expect((await check("leo")).duplicates).toEqual([0, 1]);
      expect((await check("leo")).relatedInstallments).toMatchObject([{ relatedTransactionId: "parcela-leo-1" }]);

      db.transaction = db.transaction.filter((row) => row.createdByUserId === "ana");
      expect(await check("ana")).toEqual({ duplicates: [], hasDuplicates: false, relatedInstallments: [], hasRelatedInstallments: false });
    });

    it("checagem de recorrente só considera as próprias", async () => {
      const check = async (owner: string) => {
        const transactions = [{ description: `Academia ${owner}`, amount: -80, date: "2026-12-10" }];
        return JSON.parse((await call({ handler: checkRecurring, body: { transactions, origin: "Cartão" } })).text);
      };
      expect((await check("leo")).matches).toMatchObject([{ recurringExpenseId: "recorrente-leo", hasExistingTransaction: true }]);

      // Lançamento de outra pessoa na própria recorrente também não aparece.
      find("transaction", "cobranca-leo")!.createdByUserId = "ana";
      expect((await check("leo")).matches).toMatchObject([{ hasExistingTransaction: false }]);

      db.recurringExpense = db.recurringExpense.filter((row) => row.userId === "ana");
      const other = await check("ana");
      expect(other).toMatchObject({ matches: [], unmatched: [{ reason: "no_match", candidates: [] }] });
    });
  });

  describe.each(["ADMIN", "MEMBER"] as const)("%s", (role) => {
    beforeEach(() => {
      context.role = role;
    });

    it.each(Object.keys({ ...recordWrites("ana"), ...investmentWrites }))("pode %s de qualquer pessoa do espaço", async (name) => {
      const before = snapshot();
      expect((await call({ ...recordWrites("ana"), ...investmentWrites }[name])).status).toBeLessThan(300);
      expect(snapshot()).not.toBe(before);
    });

    it("esvazia a lixeira inteira, renomeia origem e vê duplicatas de todos", async () => {
      expect(JSON.parse((await call({ handler: purgeTrash, query: "cleanOld=true" })).text).count).toBe(2);
      const transactions = [{ description: "Loja ana", amount: -100, date: "2026-12-10" }];
      expect(JSON.parse((await call({ handler: checkDuplicates, body: { transactions } })).text).duplicates).toEqual([0]);
      expect((await call({ handler: updateOrigin, query: "id=cartao", body: { name: "Outro" } })).status).toBe(200);
      expect(new Set(db.transaction.map((row) => row.origin))).toEqual(new Set(["Outro"]));
    });
  });

  it("conta pessoal não tem restrição", async () => {
    context.role = "PERSONAL";
    for (const write of Object.values({ ...recordWrites("leo") }).slice(0, 5)) {
      expect((await call(write)).status).toBeLessThan(300);
      for (const name of ["transaction", "installment", "recurringExpense"]) db[name] = [];
      addPerson("leo");
    }
    for (const name of ["criar investimento", "aportar", "resgatar", "atualizar valor", "excluir investimento"]) {
      expect((await call(investmentWrites[name])).status).toBeLessThan(300);
    }
  });
});
