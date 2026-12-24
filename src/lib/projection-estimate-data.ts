import { getMonthBoundaries } from "@/lib/date-utils";
import {
  closedMonths,
  estimateDayToDay,
  ESTIMATE_MONTHS,
  fixedIncomeMonths,
  type DayToDayEstimate,
  type EstimateMonth,
  type RecurringReference,
} from "@/lib/projection-estimate";
import { loadSpending, type SpendingContext } from "@/lib/spending-data";

export interface HistoryEstimates {
  dayToDay: DayToDayEstimate;
  /** Receitas fixas sem cadastro, por mês fechado. Vazio sem permissão para ver receitas. */
  fixedIncome: EstimateMonth[];
}

/** Fixas de despesa no formato que a estimativa usa. */
export function expenseReferences(
  recurrings: Array<{ id: string; description: string; origin: string; categoryId: string | null; type: string; effectiveAmount: number }>
): RecurringReference[] {
  return recurrings
    .filter(({ type }) => type === "EXPENSE")
    .map(({ id, description, origin, categoryId, effectiveAmount }) => ({
      id, description, origin, categoryId, amount: Math.abs(effectiveAmount),
    }));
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
