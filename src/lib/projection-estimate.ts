/**
 * Estimativas dos meses futuros, usadas pela Projeção e pelo Simulador. Módulo sem
 * acesso a banco: quem busca os dados é `projection-estimate-data.ts`.
 *
 * DIA A DIA. Mediana, nos últimos meses fechados, do gasto corrente de src/lib/spending.ts:
 * o que não é fixo, recorrente, parcela herdada nem juros. A primeira parcela de uma compra
 * nova entra, porque é gasto novo do mês. As parcelas seguintes e as fixas já aparecem nos
 * meses futuros pelo próprio cadastro, então ficam de fora para não contar duas vezes. Pelo mesmo
 * motivo sai o lançamento que parece o pagamento de uma fixa cadastrada sem cobrança vinculada no
 * mês, como o boleto do aluguel que só traz o nome do banco emissor (ver recurringLookalikes).
 *
 * RENDA. Só o que se repete: receitas recorrentes cadastradas. Sem nenhuma cadastrada, vale a
 * mediana das receitas marcadas como fixas nos meses fechados. Entradas únicas não se repetem.
 */
import { near } from "./commitments/forecast";
import { stripInstallmentMarker } from "./merchant-normalizer";
import type { LedgerEntry, SpendingEntry } from "./spending";

/** Meses fechados olhados para trás. */
export const ESTIMATE_MONTHS = 6;
/** Com menos meses fechados que isto, não há estimativa do dia a dia. */
export const MIN_ESTIMATE_MONTHS = 3;

export interface EstimateMonth {
  year: number;
  /** 1 a 12. */
  month: number;
  amount: number;
}

export interface DayToDayEstimate {
  /** Mediana mensal. Null quando há menos de MIN_ESTIMATE_MONTHS meses fechados. */
  amount: number | null;
  /** Meses fechados considerados, do mais antigo ao mais recente. */
  months: EstimateMonth[];
  minimumMonths: number;
  /** Lançamentos que ficaram fora por parecerem o pagamento de uma fixa cadastrada. */
  excluded: RecurringLookalike[];
}

/** Fixa ativa, com o valor usado nos meses futuros. */
export interface RecurringReference {
  id: string;
  description: string;
  origin: string;
  categoryId: string | null;
  amount: number;
}

export interface RecurringLookalike {
  recurringId: string;
  recurringDescription: string;
  description: string;
  year: number;
  month: number;
  amount: number;
}

export type FutureIncomeSource = "recurring" | "fixed" | "none";

export interface FutureIncome {
  /** Renda mensal prevista. */
  amount: number;
  source: FutureIncomeSource;
  /** Meses usados quando a fonte é "fixed". */
  months: EstimateMonth[];
}

export interface InstallmentEnd {
  description: string;
  /** Mês da última parcela. */
  year: number;
  month: number;
  /** Quanto deixa de sair a partir do mês seguinte. */
  amount: number;
}

type MonthRef = { year: number; month: number };

const toCents = (value: number) => Math.round(value * 100);
const fromCents = (cents: number) => cents / 100 || 0;
const indexOf = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const refIndex = ({ year, month }: MonthRef) => year * 12 + month - 1;

/** Meses fechados até o anterior ao de now, a partir do primeiro mês com lançamento. */
export function closedMonths(now: Date, entries: LedgerEntry[], limit = ESTIMATE_MONTHS): MonthRef[] {
  const current = indexOf(now);
  const first = entries.reduce((min, { transaction }) => Math.min(min, indexOf(transaction.date)), current);
  const start = Math.max(current - limit, first);
  return Array.from({ length: current - start }, (_, i) => ({
    year: Math.floor((start + i) / 12),
    month: ((start + i) % 12) + 1,
  }));
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const cents = values.map(toCents).sort((a, b) => a - b);
  const middle = Math.floor(cents.length / 2);
  const value = cents.length % 2 ? cents[middle] : Math.round((cents[middle - 1] + cents[middle]) / 2);
  return fromCents(value);
}

/** Gasto do dia a dia: corrente e sem vínculo com cadastro de recorrente nem marca de fixo. */
export function isDayToDay({ segment, transaction }: SpendingEntry): boolean {
  return segment === "current" && !transaction.recurringExpenseId && !transaction.isFixed;
}

function monthlyTotals<T extends LedgerEntry>(entries: T[], months: MonthRef[], include: (entry: T) => boolean): EstimateMonth[] {
  const cents = new Map(months.map((month) => [refIndex(month), 0]));
  for (const entry of entries) {
    const index = indexOf(entry.transaction.date);
    if (!cents.has(index) || !include(entry)) continue;
    cents.set(index, cents.get(index)! + toCents(entry.amount));
  }
  return months.map((month) => ({ ...month, amount: fromCents(cents.get(refIndex(month))!) }));
}

/**
 * Lançamentos do dia a dia que parecem o pagamento de uma fixa cadastrada que não tem cobrança
 * vinculada no mês. Mesmo critério da revisão de Compromissos (src/lib/commitments/forecast.ts):
 * mesma conta, mesma categoria e valor próximo. No máximo um por fixa por mês, o de valor mais próximo.
 */
export function recurringLookalikes(
  expenses: SpendingEntry[],
  months: MonthRef[],
  recurrings: RecurringReference[]
): Map<SpendingEntry, RecurringLookalike> {
  const wanted = new Set(months.map(refIndex));
  const linked = new Set<string>();
  for (const { transaction } of expenses) {
    if (transaction.recurringExpenseId) linked.add(`${transaction.recurringExpenseId}|${indexOf(transaction.date)}`);
  }
  const found = new Map<SpendingEntry, RecurringLookalike>();
  const byAmount = [...recurrings].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  for (const recurring of byAmount) {
    const reference = toCents(Math.abs(recurring.amount));
    if (!recurring.categoryId || !(recurring.origin ?? "").trim() || reference <= 0) continue;
    const closest = new Map<number, SpendingEntry>();
    for (const entry of expenses) {
      const tx = entry.transaction;
      const index = indexOf(tx.date);
      if (!wanted.has(index) || linked.has(`${recurring.id}|${index}`) || found.has(entry)) continue;
      if (entry.isRefund || !isDayToDay(entry)) continue;
      if (tx.origin !== recurring.origin || tx.categoryId !== recurring.categoryId) continue;
      const cents = toCents(entry.amount);
      if (!near(cents, reference)) continue;
      const best = closest.get(index);
      if (!best || Math.abs(cents - reference) < Math.abs(toCents(best.amount) - reference)) closest.set(index, entry);
    }
    Array.from(closest.entries()).forEach(([index, entry]) => {
      found.set(entry, {
        recurringId: recurring.id,
        recurringDescription: recurring.description,
        description: entry.transaction.description,
        year: Math.floor(index / 12),
        month: (index % 12) + 1,
        amount: entry.amount,
      });
    });
  }
  return found;
}

export function estimateDayToDay(
  expenses: SpendingEntry[],
  months: MonthRef[],
  recurrings: RecurringReference[] = []
): DayToDayEstimate {
  const lookalikes = recurringLookalikes(expenses, months, recurrings);
  const totals = monthlyTotals(expenses, months, (entry) => isDayToDay(entry) && !lookalikes.has(entry));
  return {
    amount: totals.length >= MIN_ESTIMATE_MONTHS ? median(totals.map(({ amount }) => amount)) : null,
    months: totals,
    minimumMonths: MIN_ESTIMATE_MONTHS,
    excluded: Array.from(lookalikes.values()).sort((a, b) => a.year - b.year || a.month - b.month),
  };
}

/** Receitas marcadas como fixas sem cadastro de recorrente, mês a mês. */
export function fixedIncomeMonths(incomes: LedgerEntry[], months: MonthRef[]): EstimateMonth[] {
  return monthlyTotals(incomes, months, ({ transaction }) => !!transaction.isFixed && !transaction.recurringExpenseId);
}

export function futureIncome(recurringIncome: number, fixedMonths: EstimateMonth[]): FutureIncome {
  if (recurringIncome > 0) return { amount: fromCents(toCents(recurringIncome)), source: "recurring", months: [] };
  const amount = median(fixedMonths.map(({ amount }) => amount));
  return amount > 0 ? { amount, source: "fixed", months: fixedMonths } : { amount: 0, source: "none", months: [] };
}

interface InstallmentLine {
  description: string;
  amount: number;
  currentInstallment: number;
  totalInstallments: number;
}

/** Parcelamentos cuja última parcela cai em algum dos meses, na ordem em que terminam. */
export function installmentEnds(months: Array<MonthRef & { installments: InstallmentLine[] }>): InstallmentEnd[] {
  return months
    .flatMap(({ year, month, installments }) =>
      installments
        .filter(({ currentInstallment, totalInstallments }) => currentInstallment === totalInstallments)
        .map(({ description, amount }) => ({ description: stripInstallmentMarker(description), year, month, amount }))
    )
    .sort((a, b) => a.year - b.year || a.month - b.month || b.amount - a.amount);
}
