/**
 * Prisma em memória para testes de permissão: aplica filtros, relações e gravações nas
 * linhas de db, com o tratamento de nulos do Prisma.
 */
export type Row = Record<string, unknown>;

const PARENT_KEY: Record<string, string> = { installment: "installmentId", recurringExpense: "recurringExpenseId", category: "categoryId" };
const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);

export function createMemoryPrisma(db: Record<string, Row[]>) {
  const childrenOf = (name: string, row: Row) => (db.transaction ?? []).filter((t) => t[PARENT_KEY[name]] === row.id);

  const matches = (name: string, row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([field, condition]) => {
      if (condition === undefined || field === "user") return true;
      if (field === "OR") return (condition as Row[]).some((option) => matches(name, row, option));
      if (field === "AND") return (condition as Row[]).every((option) => matches(name, row, option));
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
        // "not" com um valor não traz os registros nulos.
        if (operator === "not") return expected === null ? value !== null : value !== null && value !== expected;
        if (operator === "gte") return value !== null && value >= expected;
        if (operator === "lte") return value !== null && value <= expected;
        if (operator === "gt") return value !== null && value > expected;
        if (operator === "lt") return value !== null && value < expected;
        if (operator === "contains") return String(value ?? "").includes(String(raw));
        throw new Error(`operador não suportado no teste: ${operator}`);
      });
    });

  const model = (name: string) => {
    const rows = (where: Row = {}) => {
      // Chave composta, como key_userId.
      const compound = Object.entries(where).find(([field]) => field.endsWith("_userId"));
      return (db[name] ?? []).filter((row) => matches(name, row, compound ? (compound[1] as Row) : where));
    };
    const read = (row: Row, { include, select }: { include?: Row; select?: Row } = {}) => {
      const relations = include ?? select ?? {};
      const result = { ...row };
      if (relations.transactions && PARENT_KEY[name]) {
        const { where } = relations.transactions as { where?: Row };
        result.transactions = childrenOf(name, row).filter((t) => matches("transaction", t, where));
      }
      if (relations.recurringExpense) result.recurringExpense = db.recurringExpense.find((r) => r.id === row.recurringExpenseId) ?? null;
      if (relations._count) {
        const { transactions } = (relations._count as { select: { transactions?: { where?: Row } } }).select;
        result._count = {
          investments: 0,
          transactions: childrenOf(name, row).filter((t) => matches("transaction", t, transactions?.where)).length,
        };
      }
      return result;
    };
    const find = (query: { where?: Row } = {}) => rows(query.where).map((row) => read(row, query));
    const single = (where: Row) => {
      const [row] = rows(where);
      if (!row) throw new Error("P2025");
      return row;
    };
    const remove = (removed: Row[]) => {
      db[name] = db[name].filter((row) => !removed.includes(row));
      return { count: removed.length };
    };
    const create = async ({ data, ...query }: { data: Row }) => {
      const row = { id: `${name}-novo-${db[name].length}`, ...data };
      db[name].push(row);
      return read(row, query);
    };
    return {
      findFirst: async (query: { where?: Row }) => find(query)[0] ?? null,
      findUniqueOrThrow: async ({ where }: { where: Row }) => single(where),
      findUnique: async (query: { where?: Row }) => find(query)[0] ?? null,
      findMany: async (query?: { where?: Row }) => find(query),
      count: async ({ where }: { where?: Row } = {}) => rows(where).length,
      aggregate: async ({ where }: { where?: Row }) => ({
        _sum: { currentValue: rows(where).reduce((sum, row) => sum + (row.currentValue as number), 0) },
      }),
      create,
      createMany: async ({ data }: { data: Row[] }) => {
        for (const item of data) await create({ data: item });
        return { count: data.length };
      },
      upsert: async () => ({}),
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
  return client;
}
