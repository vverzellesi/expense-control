import { beforeEach, describe, expect, it, vi } from "vitest";

const { recurringExpense, transaction } = vi.hoisted(() => ({
  recurringExpense: { findMany: vi.fn() },
  transaction: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
}));

vi.mock("@/lib/db", () => ({
  default: {
    recurringExpense,
    transaction,
    categoryTag: { findMany: vi.fn().mockResolvedValue([]) },
    pluggyAccountLink: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/dedup", () => ({ findDuplicate: vi.fn().mockResolvedValue(null) }));

import { importTransactions } from "@/lib/import-service";

const recurring = (id: string, description: string) => ({ id, description, origin: "Conta Exemplo", categoryId: null, transactions: [] });
const row = (description: string, date = "2026-01-10") => ({ description, amount: -50, date });

describe("importTransactions: vínculo com recorrentes", () => {
  beforeEach(() => {
    transaction.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: "new", ...data }));
  });

  async function linked(descriptions: ReturnType<typeof row>[]) {
    const result = await importTransactions("user-1", descriptions, "Conta Exemplo");
    return result.created.map((created) => created.recurringExpenseId);
  }

  it("ignora palavras genéricas e escolhe a recorrente mais específica", async () => {
    recurringExpense.findMany.mockResolvedValue([
      recurring("fulano", "Pix enviado para FULANO"),
      recurring("academia", "Academia"),
      recurring("xyz", "Academia XYZ"),
    ]);
    expect(await linked([row("PIX ENVIADO PARA BELTRANO"), row("PIX ENVIADO PARA FULANO"), row("ACADEMIA XYZ"), row("ACADEMIA CENTRO")])).toEqual([
      null, "fulano", "xyz", null,
    ]);
  });

  it("vincula uma vez por mês e só marca como fixa quando vincula", async () => {
    recurringExpense.findMany.mockResolvedValue([recurring("streaming", "Streaming")]);
    expect(await linked([row("STREAMING"), row("STREAMING", "2026-01-20"), row("STREAMING", "2026-02-10")])).toEqual(["streaming", null, "streaming"]);
    expect(transaction.create.mock.calls.slice(-3).map(([{ data }]) => data.isFixed)).toEqual([true, false, true]);
  });
});
