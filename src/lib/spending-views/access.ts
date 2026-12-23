import prisma from "@/lib/db";
import type { AuthContext } from "@/lib/auth-utils";
import type { BillEvent, LedgerEntry, SpendingEntry } from "@/lib/spending";
import { loadSpending } from "@/lib/spending-data";

export interface VisibleSpending {
  expenses: SpendingEntry[];
  /** null quando o papel no espaço não permite ver renda. */
  incomes: LedgerEntry[] | null;
  /** null quando o membro só vê os próprios lançamentos: a fatura inclui compras de outros. */
  billEvents: BillEvent[] | null;
}

/**
 * loadSpending com as permissões do espaço aplicadas. O membro limitado só vê os próprios
 * lançamentos, a mesma regra de /api/transactions. As regras de gasto rodam antes do corte,
 * para que o valor de cada lançamento seja igual para todos os membros.
 */
export async function loadVisibleSpending(
  ctx: AuthContext,
  start: Date,
  end: Date,
  filter?: Parameters<typeof loadSpending>[3]
): Promise<VisibleSpending> {
  const canViewIncomes = ctx.permissions?.canViewIncomes() ?? true;
  const canViewAll = ctx.permissions?.canViewAllTransactions() ?? true;
  if (canViewAll) {
    const { expenses, incomes, billEvents } = await loadSpending(ctx, start, end, filter);
    return { expenses, incomes: canViewIncomes ? incomes : null, billEvents };
  }

  const [ledger, own] = await Promise.all([
    loadSpending(ctx, start, end, filter),
    prisma.transaction.findMany({
      where: { ...ctx.ownerFilter, createdByUserId: ctx.userId, deletedAt: null, date: { gte: start, lte: end } },
      select: { id: true },
    }),
  ]);
  const ownIds = new Set(own.map(({ id }) => id));
  const onlyOwn = <T extends LedgerEntry>(entries: T[]) => entries.filter(({ transaction }) => ownIds.has(transaction.id));
  return {
    expenses: onlyOwn(ledger.expenses),
    incomes: canViewIncomes ? onlyOwn(ledger.incomes) : null,
    billEvents: null,
  };
}
