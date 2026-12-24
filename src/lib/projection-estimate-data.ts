import prisma from "@/lib/db";
import { historyStart } from "@/lib/commitments/commitments";
import { futureRecurringAmount, type FutureAmount } from "@/lib/commitments/recurring-amount";
import { endOfBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import {
  closedMonths,
  estimateDayToDay,
  ESTIMATE_MONTHS,
  fixedIncomeMonths,
  type DayToDayEstimate,
  type EstimateMonth,
  type RecurringReference,
} from "@/lib/projection-estimate";
import { visibleTransactions } from "@/lib/space-access";
import { isPendingCardEntry, type SpendingTransaction } from "@/lib/spending";
import { loadSpending, type SpendingContext } from "@/lib/spending-data";

export interface HistoryEstimates {
  dayToDay: DayToDayEstimate;
  /** Receitas fixas sem cadastro, por mês fechado. Vazio sem permissão para ver receitas. */
  fixedIncome: EstimateMonth[];
}

/** Fixas de despesa no formato que a estimativa usa. */
export function expenseReferences(
  recurrings: Array<{ id: string; description: string; origin: string; categoryId: string | null; type: string; futureAmount: number }>
): RecurringReference[] {
  return recurrings
    .filter(({ type }) => type === "EXPENSE")
    .map(({ id, description, origin, categoryId, futureAmount }) => ({
      id, description, origin, categoryId, amount: futureAmount,
    }));
}

export interface FutureRecurring extends FutureAmount {
  /**
   * Meses futuros (ano * 12 + mês - 1) com cobrança vinculada já lançada. Nesses meses vale o
   * lançado, como em Compromissos. Parcela vinculada conta como parcela, então o valor aqui é zero.
   */
  scheduled: Map<number, number>;
}

/** Valor da recorrente num mês seguinte ao corrente. */
export const futureAmountIn = (recurring: FutureRecurring, monthIndex: number) =>
  recurring.scheduled.get(monthIndex) ?? recurring.amount;

/**
 * Valor de cada recorrente nos meses seguintes ao corrente, pela mesma regra de Compromissos
 * (src/lib/commitments/recurring-amount.ts): cobranças vinculadas até hoje, sem as provisórias.
 * Cobranças já lançadas com data futura valem no próprio mês.
 */
export async function loadFutureAmounts(
  ctx: SpendingContext,
  recurrings: Array<{ id: string; defaultAmount: number }>
): Promise<Map<string, FutureRecurring>> {
  const endOfToday = endOfBusinessToday();
  const ids = recurrings.map(({ id }) => id);
  const rows = ids.length
    ? await prisma.transaction.findMany({
        where: {
          ...visibleTransactions(ctx),
          recurringExpenseId: { in: ids },
          deletedAt: null,
          date: { gte: historyStart(endOfToday) },
        },
        select: {
          recurringExpenseId: true,
          amount: true,
          date: true,
          isInstallment: true,
          installmentId: true,
          pluggyLinks: { select: { creditKind: true, disposition: true, sourceStatus: true } },
        },
      })
    : [];
  const currentMonth = endOfToday.getFullYear() * 12 + endOfToday.getMonth();
  const charges = new Map<string, Array<{ date: Date; amount: number }>>();
  const scheduled = new Map<string, Map<number, number>>();
  for (const row of rows) {
    if (!row.recurringExpenseId || isPendingCardEntry(row as unknown as SpendingTransaction)) continue;
    const id = row.recurringExpenseId;
    if (row.date <= endOfToday) {
      charges.set(id, [...(charges.get(id) ?? []), { date: row.date, amount: row.amount }]);
      continue;
    }
    const month = row.date.getFullYear() * 12 + row.date.getMonth();
    if (month <= currentMonth) continue;
    const months = scheduled.get(id) ?? new Map<number, number>();
    const isParcel = row.isInstallment || !!row.installmentId;
    const cents = Math.round((months.get(month) ?? 0) * 100) + (isParcel ? 0 : Math.round(Math.abs(row.amount) * 100));
    months.set(month, cents / 100);
    scheduled.set(id, months);
  }
  return new Map(
    recurrings.map(({ id, defaultAmount }) => [
      id,
      { ...futureRecurringAmount(charges.get(id) ?? [], defaultAmount), scheduled: scheduled.get(id) ?? new Map() },
    ])
  );
}

/**
 * Dia a dia e receitas fixas dos meses fechados, pelas regras de gasto de src/lib/spending.ts.
 * recurrings são as fixas que os meses futuros já somam, para não contar o boleto delas de novo.
 */
export async function loadHistoryEstimates(
  ctx: SpendingContext,
  now: Date,
  recurrings: RecurringReference[] = []
): Promise<HistoryEstimates> {
  const [start] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 1 - ESTIMATE_MONTHS);
  const [, end] = getMonthBoundaries(now.getFullYear(), now.getMonth());
  const ledger = await loadSpending(ctx, start, end);
  const months = closedMonths(now, [...ledger.expenses, ...ledger.incomes]);
  return {
    dayToDay: estimateDayToDay(ledger.expenses, months, recurrings),
    fixedIncome: fixedIncomeMonths(ledger.incomes, months),
  };
}
