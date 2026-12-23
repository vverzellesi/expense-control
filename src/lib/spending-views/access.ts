import prisma from "@/lib/db";
import type { AuthContext } from "@/lib/auth-utils";
import { getMonthBoundaries } from "@/lib/date-utils";
import { canViewIncomes, seesOnlyOwn, visibleTransactions } from "@/lib/space-access";
import {
  buildSpendingLedger,
  findBillReferences,
  type BillEvent,
  type LedgerEntry,
  type SpendingEntry,
} from "@/lib/spending";
import { loadSpending, SPENDING_SELECT } from "@/lib/spending-data";
import { mentionsBill } from "@/lib/card-bill";

export interface VisibleSpending {
  expenses: SpendingEntry[];
  /** null quando o papel no espaço não permite ver renda. */
  incomes: LedgerEntry[] | null;
  /** null quando o membro só vê os próprios lançamentos. */
  billEvents: BillEvent[] | null;
}

export async function loadVisibleSpending(
  ctx: AuthContext,
  start: Date,
  end: Date,
  filter: Parameters<typeof loadSpending>[3] = {}
): Promise<VisibleSpending> {
  if (ctx.permissions && !ctx.permissions.canViewTransactions()) throw new Error("Forbidden");
  if (!ctx.spaceId) {
    const ownerFilter = { userId: ctx.userId, spaceId: null };
    return loadSpending({ ...ctx, ownerFilter }, start, end, filter);
  }

  // BillPayment e as conexões bancárias pertencem à pessoa. No espaço, inclusive na
  // dedução de fatura nomeada, somente lançamentos visíveis podem alterar os valores.
  const where = {
    ...visibleTransactions(ctx),
    deletedAt: null,
    investmentTransaction: null,
    type: { in: ["EXPENSE", "INCOME"] },
  };
  const select = { ...SPENDING_SELECT, pluggyLinks: false } as const;
  const transactions = await prisma.transaction.findMany({
    where: {
      ...where,
      date: { gte: start, lte: end },
      ...(filter.origins && { origin: { in: filter.origins } }),
      ...(filter.categoryIds && { categoryId: { in: filter.categoryIds } }),
    },
    select,
    orderBy: { date: "asc" },
  });
  const origins = transactions.some((tx) => mentionsBill(tx.description))
    ? await prisma.origin.findMany({
        where: { spaceId: ctx.spaceId, type: "CREDIT_CARD" },
        select: { name: true, type: true, billingCycleDay: true },
      })
    : [];
  const bills = findBillReferences(transactions, [], origins);
  const cardActivity =
    bills.length === 0
      ? []
      : await prisma.transaction.findMany({
          where: {
            ...where,
            origin: { in: Array.from(new Set(bills.map((bill) => bill.origin))) },
            date: {
              gte: new Date(
                Math.min(
                  ...bills.map((bill) => getMonthBoundaries(bill.billYear, bill.billMonth - 1)[0].getTime())
                )
              ),
              lte: end,
            },
          },
          select,
        });
  const ledger = buildSpendingLedger({ transactions, origins, cardActivity });
  return {
    expenses: ledger.expenses,
    incomes: canViewIncomes(ctx) ? ledger.incomes : null,
    billEvents: seesOnlyOwn(ctx) ? null : ledger.billEvents,
  };
}
