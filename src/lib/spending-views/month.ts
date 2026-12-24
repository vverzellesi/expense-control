/** Visão do mês: totais, acumulado por dia, motivos da diferença e alertas. Sem banco. */
import { getMonthBoundaries } from "@/lib/date-utils";
import { merchantLabel } from "@/lib/merchant-display";
import { normalizeMerchant, stripInstallmentMarker } from "@/lib/merchant-normalizer";
import {
  billEvidenceOf,
  categoryOf,
  entriesBetween,
  groupEntries,
  refundsOf,
  segmentsOf,
  type SpendingSegment,
  totalOf,
  type BillEvidence,
  type SpendingEntry,
} from "@/lib/spending";
import { calendarEntries, calendarItem } from "./calendar";
import { groupRows, type ExploreGroupRow } from "./explore";
import { buildAlerts, type SpendingAlert } from "./alerts";
import type { VisibleSpending } from "./access";
import { compareTotals, comparisonWindow, type Comparison, type PeriodStatus } from "./period";

/** Meses anteriores usados na média dos gastos incomuns. */
export const HISTORY_MONTHS = 6;
const MERCHANTS_PER_DRIVER = 5;

export interface DriverMerchant {
  merchant: string;
  current: number;
  previous: number;
  difference: number;
}

export interface CategoryDriver {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  current: number;
  previous: number;
  difference: number;
  /** Os que mais pesaram, em valor absoluto. */
  merchants: DriverMerchant[];
  /** Demais estabelecimentos com diferença; fecha a soma da categoria. */
  otherMerchants: { count: number; difference: number };
}

export interface MonthOverview {
  period: { month: number; year: number; status: PeriodStatus };
  totals: {
    /** Registrado até o corte. Em consulta de mês futuro, projeção já lançada. */
    expense: number;
    expenseToDate: number;
    expenseScheduled: number;
    /** null sem permissão para ver renda. */
    income: number | null;
    /** income − expense */
    balance: number | null;
  };
  comparison: {
    /** sameDay no mês corrente; fullMonth nos demais. */
    basis: "sameDay" | "fullMonth";
    throughDay: number;
    previousThroughDay: number;
    expense: Comparison;
    /** Mês anterior inteiro. */
    previousMonth: { month: number; year: number; expense: number };
  };
  /** Acumulado até o fim de cada dia. null nos dias fora da comparação daquele mês. */
  daily: Array<{ day: number; current: number | null; previous: number | null }>;
  /** Categorias com diferença, da maior para a menor. Somam comparison.expense.difference. */
  drivers: CategoryDriver[];
  alerts: SpendingAlert[];
  refunds: { total: number; count: number };
  /** null para o membro que só vê os próprios lançamentos. */
  billEvidence: BillEvidence | null;
}

const merchantOf = ({ transaction, isRefund }: SpendingEntry) => normalizeMerchant(transaction.description, { isRefund });

/**
 * Nome de exibição de cada estabelecimento, pela descrição original do lançamento de maior valor.
 * A chave continua a de normalizeMerchant, que já perdeu as maiúsculas e não serve para exibir.
 * Sem o marcador de parcela, como na chave, porque a linha soma as parcelas.
 */
function merchantLabels(...lists: SpendingEntry[][]): Map<string, string> {
  const largest = new Map<string, SpendingEntry>();
  for (const list of lists) {
    const seen = new Map<string, SpendingEntry>();
    for (const entry of list) {
      const key = merchantOf(entry);
      if (largest.has(key)) continue;
      const best = seen.get(key);
      if (!best || Math.abs(entry.amount) > Math.abs(best.amount)) seen.set(key, entry);
    }
    seen.forEach((entry, key) => largest.set(key, entry));
  }
  return new Map(Array.from(largest, ([key, { transaction }]) => [key, merchantLabel(stripInstallmentMarker(transaction.description))]));
}

function diffBy(current: SpendingEntry[], previous: SpendingEntry[], keyOf: (entry: SpendingEntry) => string) {
  const currentGroups = groupEntries(current, keyOf);
  const previousGroups = groupEntries(previous, keyOf);
  const keys = Array.from(new Set([...Array.from(currentGroups.keys()), ...Array.from(previousGroups.keys())]));
  return keys
    .map((key) => {
      const now = currentGroups.get(key) ?? [];
      const before = previousGroups.get(key) ?? [];
      const { change: _change, ...totals } = compareTotals(totalOf(now), totalOf(before));
      return { key, now, before, ...totals };
    })
    .filter(({ difference }) => difference !== 0)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference) || a.key.localeCompare(b.key));
}

export function buildDrivers(current: SpendingEntry[], previous: SpendingEntry[]): CategoryDriver[] {
  return diffBy(current, previous, ({ transaction }) => categoryOf(transaction).categoryId).map(
    ({ now, before, key: _key, ...totals }) => {
      const merchants = diffBy(now, before, merchantOf).map(({ key, current, previous, difference }) => ({
        merchant: key, current, previous, difference,
      }));
      const rest = merchants.slice(MERCHANTS_PER_DRIVER);
      return {
        ...categoryOf((now[0] ?? before[0]).transaction),
        ...totals,
        merchants: merchants.slice(0, MERCHANTS_PER_DRIVER),
        otherMerchants: {
          count: rest.length,
          difference: Math.round(rest.reduce((cents, { difference }) => cents + difference * 100, 0)) / 100,
        },
      };
    }
  );
}

/** Total acumulado em cada dia, do dia 1 a lastDay. */
function cumulativeByDay(entries: SpendingEntry[], lastDay: number): number[] {
  const byDay = groupEntries(entries, ({ transaction }) => String(transaction.date.getDate()));
  let cents = 0;
  return Array.from({ length: lastDay }, (_, i) => {
    cents += Math.round(totalOf(byDay.get(String(i + 1)) ?? []) * 100);
    return cents / 100;
  });
}

/** Intervalo que buildMonthOverview precisa receber carregado. */
export function monthOverviewRange(year: number, month: number): [Date, Date] {
  return [getMonthBoundaries(year, month - HISTORY_MONTHS)[0], getMonthBoundaries(year, month)[1]];
}

export type MonthItem = ReturnType<typeof calendarItem> & {
  segment?: SpendingSegment;
  kind: "income" | "expense" | "refund" | "interest";
};

export interface CalendarOverview extends MonthOverview {
  totals: MonthOverview["totals"] & {
    expenseConfirmed: number;
    expensePending: number;
    incomeScheduled: number | null;
    incomePending: number | null;
    incomeConfirmed: number | null;
  };
  breakdown: Array<Comparison & { segment: SpendingSegment }>;
  details: {
    expenses: MonthItem[];
    incomes: MonthItem[] | null;
    futureExpenses: MonthItem[];
    futureIncomes: MonthItem[] | null;
  };
  scope: "personal" | "space" | "own";
  asOf: string;
  updatedAt: string | null;
  /** O cálculo de fatura usa ciclos estimados. Não há histórico da regra de fechamento. */
  cycleUncertain: { current: boolean; previous: boolean } | null;
  categories: ExploreGroupRow[];
  /** label é o nome de exibição; key e name seguem como chave de agrupamento e de filtro. */
  merchants: Array<ExploreGroupRow & { label: string }>;
  extras: {
    savingsGoal: number | null;
    budgets: Array<{
      categoryId: string;
      categoryName: string;
      budgetAmount: number;
      spent: number;
    }>;
  };
}

function expenseItem(entry: SpendingEntry): MonthItem {
  return {
    ...calendarItem(entry),
    segment: entry.segment,
    kind: entry.isRefund ? "refund" : entry.segment === "debtCost" ? "interest" : "expense",
  };
}

export function buildMonthOverview(
  { expenses: loaded, incomes, billEvents }: VisibleSpending,
  budgets: Array<{ categoryId: string; amount: number; category?: { name: string } }>,
  { year, month, now = new Date(), scope = "personal", savingsGoal = null, updatedAt }: {
    year: number; month: number; now?: Date; scope?: CalendarOverview["scope"]; savingsGoal?: number | null; updatedAt?: Date;
  }
): CalendarOverview {
  const period = getMonthBoundaries(year, month);
  const previousMonth = getMonthBoundaries(year, month - 1);
  const window = comparisonWindow(period, now);
  const throughDay = window.current[1].getDate();
  const previousThroughDay = window.previous[1].getDate();

  const spending = calendarEntries(loaded, period, window);
  const { current, recorded } = spending;
  const receipts = incomes && calendarEntries(incomes, period, window);
  const previous = entriesBetween(loaded, ...window.previous);
  const categories = groupRows("category", current, previous);
  const byCategory = new Map(categories.map(row => [row.key, row.total]));
  const labels = merchantLabels(current, previous);

  const parts = segmentsOf(current);
  const prior = segmentsOf(previous);
  const expense = parts.total;
  const segments: SpendingSegment[] = ["current", "fixed", "inheritedInstallments", "debtCost"];
  const income = receipts && totalOf(receipts.current);
  const billEvidence = billEvents && billEvidenceOf(window.status === "future" ? [] : billEvents, ...window.current);
  const previousEvidence = billEvents && billEvidenceOf(billEvents, ...window.previous);
  const currentByDay = cumulativeByDay(current, throughDay);
  const previousByDay = cumulativeByDay(previous, previousThroughDay);

  return {
    period: { month, year, status: window.status },
    totals: {
      expense,
      expenseToDate: totalOf(recorded),
      expenseScheduled: spending.scheduled,
      expenseConfirmed: spending.confirmed,
      expensePending: spending.pending,
      incomeScheduled: receipts?.scheduled ?? null,
      incomePending: receipts?.pending ?? null,
      incomeConfirmed: receipts?.confirmed ?? null,
      income,
      balance: income === null ? null : compareTotals(income, expense).difference,
    },
    scope,
    categories,
    merchants: groupRows("merchant", current, previous).map((row) => ({
      ...row,
      label: labels.get(row.key) ?? merchantLabel(row.name),
    })),
    asOf: now.toISOString(),
    updatedAt: updatedAt?.toISOString() ?? null,
    cycleUncertain: billEvidence && previousEvidence && {
      current: billEvidence.hasAdjustment || billEvidence.hasUndetailedBills,
      previous: previousEvidence.hasAdjustment || previousEvidence.hasUndetailedBills,
    },
    breakdown: segments
      .filter(segment => parts[segment] !== 0)
      .map(segment => ({ segment, ...compareTotals(parts[segment], prior[segment]) })),
    details: {
      expenses: recorded.map(expenseItem),
      incomes: receipts && receipts.recorded.map(item => ({ ...calendarItem(item), kind: "income" })),
      futureExpenses: spending.future.map(expenseItem),
      futureIncomes: receipts && receipts.future.map(item => ({ ...calendarItem(item), kind: "income" })),
    },
    extras: {
      savingsGoal: receipts && scope === "personal" ? savingsGoal : null,
      budgets: budgets.map(({ categoryId, category, amount }) => ({
        categoryId, categoryName: category?.name ?? "Sem categoria", budgetAmount: amount,
        spent: byCategory.get(categoryId) ?? 0,
      })),
    },
    comparison: {
      basis: window.status === "current" ? "sameDay" : "fullMonth",
      throughDay,
      previousThroughDay,
      expense: compareTotals(expense, prior.total),
      previousMonth: {
        month: previousMonth[0].getMonth() + 1,
        year: previousMonth[0].getFullYear(),
        expense: totalOf(entriesBetween(loaded, ...previousMonth)),
      },
    },
    daily: Array.from({ length: Math.max(throughDay, previousThroughDay) }, (_, i) => ({
      day: i + 1,
      current: currentByDay[i] ?? null,
      previous: previousByDay[i] ?? null,
    })),
    drivers: buildDrivers(current, previous),
    alerts: buildAlerts({
      expenses: recorded,
      history: loaded.filter(({ transaction }) => transaction.date < period[0]),
      budgets,
    }),
    refunds: refundsOf(recorded),
    billEvidence,
  };
}
