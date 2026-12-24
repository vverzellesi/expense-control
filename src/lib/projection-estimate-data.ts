import { getMonthBoundaries } from "@/lib/date-utils";
import {
  closedMonths,
  estimateDayToDay,
  ESTIMATE_MONTHS,
  fixedIncomeMonths,
  type DayToDayEstimate,
  type EstimateMonth,
} from "@/lib/projection-estimate";
import { loadSpending, type SpendingContext } from "@/lib/spending-data";

export interface HistoryEstimates {
  dayToDay: DayToDayEstimate;
  /** Receitas fixas sem cadastro, por mês fechado. Vazio sem permissão para ver receitas. */
  fixedIncome: EstimateMonth[];
}

/** Dia a dia e receitas fixas dos meses fechados, pelas regras de gasto de src/lib/spending.ts. */
export async function loadHistoryEstimates(ctx: SpendingContext, now: Date): Promise<HistoryEstimates> {
  const [start] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 1 - ESTIMATE_MONTHS);
  const [, end] = getMonthBoundaries(now.getFullYear(), now.getMonth());
  const ledger = await loadSpending(ctx, start, end);
  const months = closedMonths(now, [...ledger.expenses, ...ledger.incomes]);
  return {
    dayToDay: estimateDayToDay(ledger.expenses, months),
    fixedIncome: fixedIncomeMonths(ledger.incomes, months),
  };
}
