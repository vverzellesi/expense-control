import {
  historyStart,
  isBillPayment,
  paymentCandidates,
  recordedRows,
  type CommitmentRecurring,
} from "@/lib/commitments/commitments";
import { forecastReviews } from "@/lib/commitments/forecast";
import { monthIndexOf } from "@/lib/commitments/months";
import { futureRecurringAmount, type FutureAmount } from "@/lib/commitments/recurring-amount";
import { reconstructRecurringPayments, recognizedPayments, type RecurringPayment } from "@/lib/commitments/recurring-payments";
import { endOfBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import {
  closedMonths,
  estimateDayToDay,
  fixedIncomeMonths,
  type DayToDayEstimate,
  type EstimateMonth,
  type RecognizedPayment,
} from "@/lib/projection-estimate";
import { isPendingCardEntry, type SpendingLedger } from "@/lib/spending";
import { loadSpending, type SpendingContext } from "@/lib/spending-data";

export interface HistoryEstimates {
  dayToDay: DayToDayEstimate;
  /** Receitas fixas sem cadastro, por mês fechado. Vazio sem permissão para ver receitas. */
  fixedIncome: EstimateMonth[];
}

export interface FutureRecurring extends FutureAmount {
  /** Última cobrança vinculada até hoje, ou o cadastro. É o que falta no mês corrente, como em Compromissos. */
  lastAmount: number;
  /**
   * Meses futuros (ano * 12 + mês - 1) com cobrança vinculada já lançada. Nesses meses vale o
   * lançado, como em Compromissos. Parcela vinculada conta como parcela, então o valor aqui é zero.
   */
  scheduled: Map<number, number>;
}

/** Valor da recorrente num mês seguinte ao corrente. */
export const futureAmountIn = (recurring: FutureRecurring, monthIndex: number) =>
  recurring.scheduled.get(monthIndex) ?? recurring.amount;

export interface RecurringBase {
  byId: Map<string, FutureRecurring>;
  /** Recorrentes com cobrança vinculada no mês corrente. */
  chargedThisMonth: Set<string>;
  /** Recorrentes que parecem já pagas no mês corrente, pela mesma revisão de Compromissos. */
  paidLooking: Set<string>;
  /** Lançamentos sem vínculo reconhecidos como pagamento de uma fixa. */
  recognized: Map<string, RecognizedPayment>;
  ledger: SpendingLedger;
}

export interface BaseRecurring {
  id: string;
  description: string;
  type: string;
  origin: string;
  categoryId: string | null;
  defaultAmount: number;
  dayOfMonth: number;
}

const toCents = (value: number) => Math.round(value * 100);

/**
 * Valores das recorrentes pela mesma regra de Compromissos: histórico de pagamentos de cada fixa
 * (cobranças vinculadas mais os lançamentos sem vínculo que parecem dela), valor futuro
 * (recurring-amount.ts) e cobranças já lançadas com data futura. horizonEnd é o fim do último
 * mês projetado.
 */
export async function loadRecurringBase(ctx: SpendingContext, recurrings: BaseRecurring[], horizonEnd: Date): Promise<RecurringBase> {
  const endOfToday = endOfBusinessToday();
  const currentMonth = monthIndexOf(endOfToday);
  const [, endOfMonth] = getMonthBoundaries(endOfToday.getFullYear(), endOfToday.getMonth() + 1);
  const ledger = await loadSpending(ctx, historyStart(endOfToday), horizonEnd > endOfMonth ? horizonEnd : endOfMonth);

  const rows = Array.from(recordedRows(ledger, endOfToday).values());
  const expenses = recurrings.filter(({ type }) => type === "EXPENSE");
  const payments = reconstructRecurringPayments(expenses, paymentCandidates(rows, endOfToday, isBillPayment));
  // Receita recorrente: só as entradas vinculadas ao cadastro.
  for (const { transaction, amount } of ledger.incomes) {
    const id = transaction.recurringExpenseId;
    if (!id || transaction.date > endOfToday || isPendingCardEntry(transaction)) continue;
    const list = payments.get(id) ?? [];
    list.push({ transactionId: transaction.id, date: transaction.date, amount, description: transaction.description, source: "linked" });
    payments.set(id, list);
  }

  const chargedThisMonth = new Set<string>();
  const scheduled = new Map<string, Map<number, number>>();
  const future = [
    ...rows.map(({ transaction, cents }) => ({ transaction, cents })),
    ...ledger.incomes.map(({ transaction, amount }) => ({ transaction, cents: toCents(amount) })),
  ];
  for (const { transaction, cents } of future) {
    const id = transaction.recurringExpenseId;
    if (!id) continue;
    const month = monthIndexOf(transaction.date);
    if (month === currentMonth) chargedThisMonth.add(id);
    if (transaction.date <= endOfToday || month <= currentMonth || isPendingCardEntry(transaction)) continue;
    const months = scheduled.get(id) ?? new Map<number, number>();
    const isParcel = !!transaction.isInstallment || !!transaction.installmentId;
    months.set(month, (toCents(months.get(month) ?? 0) + (isParcel ? 0 : Math.abs(cents))) / 100);
    scheduled.set(id, months);
  }

  const byId = new Map<string, FutureRecurring>();
  for (const recurring of recurrings) {
    const list: RecurringPayment[] = (payments.get(recurring.id) ?? []).sort((a, b) => a.date.getTime() - b.date.getTime());
    const last = list.filter(({ source }) => source === "linked").pop();
    byId.set(recurring.id, {
      ...futureRecurringAmount(list, recurring.defaultAmount),
      lastAmount: last?.amount ?? Math.abs(recurring.defaultAmount),
      scheduled: scheduled.get(recurring.id) ?? new Map(),
    });
  }

  const asCommitment = (recurring: BaseRecurring): CommitmentRecurring => ({ ...recurring, category: null });
  const reviews = forecastReviews(
    rows.filter(({ transaction }) => !isPendingCardEntry(transaction)),
    expenses.filter(({ id }) => !chargedThisMonth.has(id)).map(asCommitment),
    endOfToday,
    (transaction) => !!transaction.isInstallment || !!transaction.installmentId || isBillPayment(transaction)
  );

  const descriptions = new Map(recurrings.map(({ id, description }) => [id, description]));
  const recognized = new Map<string, RecognizedPayment>();
  recognizedPayments(payments).forEach(({ recurringId }, transactionId) => {
    recognized.set(transactionId, { recurringId, recurringDescription: descriptions.get(recurringId) ?? "" });
  });

  return { byId, chargedThisMonth, paidLooking: new Set(reviews.map(({ recurringId }) => recurringId)), recognized, ledger };
}

/** Dia a dia e receitas fixas dos meses fechados, sem os pagamentos de fixa reconhecidos. */
export function historyEstimates(now: Date, base: RecurringBase): HistoryEstimates {
  const { ledger } = base;
  const months = closedMonths(now, [...ledger.expenses, ...ledger.incomes]);
  return {
    dayToDay: estimateDayToDay(ledger.expenses, months, base.recognized),
    fixedIncome: fixedIncomeMonths(ledger.incomes, months),
  };
}
