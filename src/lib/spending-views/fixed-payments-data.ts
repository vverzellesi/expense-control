import prisma from "@/lib/db";
import { visibleRecurring, visibleTransactions } from "@/lib/space-access";
import type { SpendingContext } from "@/lib/spending-data";
import { unlinkedFixedPayments } from "./fixed-payments";
import type { DateRange } from "./period";

/** Meses antes do período em que se procura como cada fixa aparece no extrato. */
const HISTORY_MONTHS = 12;

/** Lançamentos visíveis do período que são pagamento de fixa, embora sem vínculo com o cadastro. */
export async function loadFixedPayments(ctx: SpendingContext, [start, end]: DateRange): Promise<Set<string>> {
  const [recurrings, candidates] = await Promise.all([
    prisma.recurringExpense.findMany({
      where: { ...visibleRecurring(ctx), type: "EXPENSE" },
      select: { id: true, description: true, origin: true, categoryId: true, defaultAmount: true },
    }),
    prisma.transaction.findMany({
      where: {
        ...visibleTransactions(ctx),
        deletedAt: null,
        type: "EXPENSE",
        isInstallment: false,
        investmentTransaction: null,
        date: { gte: new Date(start.getFullYear(), start.getMonth() - HISTORY_MONTHS, 1), lte: end },
      },
      select: { id: true, date: true, amount: true, origin: true, categoryId: true, description: true, recurringExpenseId: true },
    }),
  ]);
  return unlinkedFixedPayments(recurrings, candidates);
}
