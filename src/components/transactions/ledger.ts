import { monthName } from "@/components/common/month";
import { isUnnamedCardPurchase, merchantLabel } from "@/lib/merchant-display";
import { normalizeMerchant, stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { isPendingCardEntry, type SpendingTransaction } from "@/lib/spending";
import { parseDateLocal, toLocalDateString } from "@/lib/utils";
import type { Category, Transaction } from "@/types";

/** Dia do lançamento em AAAA-MM-DD, o mesmo que a API usa para filtrar por data. */
export function dayOf({ date }: Pick<Transaction, "date">): string {
  return typeof date === "string" ? date.slice(0, 10) : toLocalDateString(date);
}

export const isInstallment = (transaction: Transaction): boolean =>
  transaction.isInstallment || !!transaction.installmentId;

/** Nome legível, sem "(3/10)" quando a parcela já aparece ao lado. O texto do banco fica no detalhe. */
export function displayName(transaction: Transaction): string {
  const description = isInstallment(transaction) ? stripInstallmentMarker(transaction.description) : transaction.description;
  return merchantLabel(description) || description;
}

/** "3 de 10", ou null fora de uma compra parcelada. */
export function installmentLabel(transaction: Transaction): string | null {
  const total = transaction.totalInstallments || transaction.installment?.totalInstallments;
  if (!isInstallment(transaction) || !transaction.currentInstallment || !total) return null;
  return transaction.currentInstallment + " de " + total;
}

export function parseTags(tags: string | null | undefined): string[] {
  if (!tags) return [];
  try {
    const parsed = JSON.parse(tags);
    return Array.isArray(parsed) ? parsed.filter((tag) => typeof tag === "string") : [];
  } catch {
    return [];
  }
}

/** Transferência não recebe categoria: ela fica fora dos totais. */
export const canCategorize = (transaction: Transaction): boolean => transaction.type !== "TRANSFER";

/**
 * Compra provisória do cartão que o banco ainda não nomeou. Não dá para escolher a
 * categoria antes de saber o que foi: ela fica pendente do banco. Sem nome e já
 * confirmada, volta a pedir categoria, porque o nome pode nunca vir.
 */
export const awaitsBankName = (transaction: Transaction & Pick<SpendingTransaction, "pluggyLinks">): boolean =>
  !transaction.categoryId &&
  canCategorize(transaction) &&
  isUnnamedCardPurchase(transaction.description) &&
  isPendingCardEntry(transaction as unknown as SpendingTransaction);

/** Saída sem categoria que a pessoa consegue categorizar: a mesma regra do contador do menu. */
export const needsReview = (transaction: Transaction): boolean =>
  transaction.type === "EXPENSE" && !transaction.categoryId && !awaitsBankName(transaction);

export function normalizeText(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

const toCents = (value: number) => Math.round(Math.abs(value) * 100);

const sumOf = (transactions: Transaction[], type: Transaction["type"]): number =>
  transactions.reduce((sum, item) => (item.type === type ? sum + toCents(item.amount) : sum), 0) / 100;

export interface Totals {
  expense: number;
  income: number;
  difference: number;
}

/** Totais em reais, sem transferências. */
export function totalsOf(transactions: Transaction[]): Totals {
  const expense = sumOf(transactions, "EXPENSE");
  const income = sumOf(transactions, "INCOME");
  return { expense, income, difference: Math.round((income - expense) * 100) / 100 };
}

export interface DayGroup {
  day: string;
  label: string;
  /** Soma das saídas do dia. */
  expense: number;
  transactions: Transaction[];
}

/** "Hoje, quarta-feira, 23". Fora da visão de um mês, inclui mês e, se preciso, ano. */
export function dayLabel(day: string, today: Date, withMonth = false): string {
  const date = parseDateLocal(day);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "long" });
  const number = withMonth
    ? date.toLocaleDateString("pt-BR", {
        day: "numeric",
        month: "long",
        ...(date.getFullYear() !== today.getFullYear() && { year: "numeric" }),
      })
    : String(date.getDate());
  const text = weekday + ", " + number;
  if (day === toLocalDateString(today)) return "Hoje, " + text;
  if (day === toLocalDateString(yesterday)) return "Ontem, " + text;
  return text[0].toUpperCase() + text.slice(1);
}

/** A API ordena só por data, então o empate dentro do dia precisa de uma ordem fixa. */
function newestFirst(a: Transaction, b: Transaction): number {
  return String(b.createdAt).localeCompare(String(a.createdAt)) || a.id.localeCompare(b.id);
}

export function groupByDay(transactions: Transaction[], today: Date, withMonth = false): DayGroup[] {
  const days = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const day = dayOf(transaction);
    const items = days.get(day);
    if (items) items.push(transaction);
    else days.set(day, [transaction]);
  }
  return Array.from(days)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, items]) => ({
      day,
      label: dayLabel(day, today, withMonth),
      expense: sumOf(items, "EXPENSE"),
      transactions: items.sort(newestFirst),
    }));
}

export interface MonthGroup {
  /** AAAA-MM. */
  key: string;
  label: string;
  /** Soma das saídas do mês. */
  expense: number;
  days: DayGroup[];
}

/** Meses do mais recente ao mais antigo, cada um com os seus dias. */
export function groupByMonth(transactions: Transaction[], today: Date): MonthGroup[] {
  const months = new Map<string, DayGroup[]>();
  for (const group of groupByDay(transactions, today)) {
    const key = group.day.slice(0, 7);
    const days = months.get(key);
    if (days) days.push(group);
    else months.set(key, [group]);
  }
  return Array.from(months, ([key, days]) => ({
    key,
    label: capitalize(monthName({ month: Number(key.slice(5)) })) + " de " + key.slice(0, 4),
    expense: days.reduce((cents, day) => cents + Math.round(day.expense * 100), 0) / 100,
    days,
  }));
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export interface HistoryMonth {
  month: number;
  year: number;
  /** Saídas do mês, em reais. */
  value: number;
}

export interface HistorySummary extends Totals {
  count: number;
  /** Do primeiro mês com lançamento até o mês de hoje, sem buracos. */
  months: HistoryMonth[];
  monthsWithExpense: number;
  /** Saídas divididas pelos meses que tiveram saída. null sem saídas. */
  averagePerMonth: number | null;
}

/** Resumo da busca no histórico: total, quantidade, média e uma barra por mês. */
export function historySummary(transactions: Transaction[], today: Date): HistorySummary {
  const totals = totalsOf(transactions);
  const byMonth = new Map<string, number>();
  let first: string | null = null;
  for (const transaction of transactions) {
    const key = dayOf(transaction).slice(0, 7);
    if (!first || key < first) first = key;
    if (transaction.type === "EXPENSE") byMonth.set(key, (byMonth.get(key) ?? 0) + toCents(transaction.amount));
  }

  const months: HistoryMonth[] = [];
  if (first) {
    const end = new Date(today.getFullYear(), today.getMonth(), 1);
    for (let date = parseDateLocal(first + "-01"); date <= end; date = new Date(date.getFullYear(), date.getMonth() + 1, 1)) {
      const key = toLocalDateString(date).slice(0, 7);
      months.push({ month: date.getMonth() + 1, year: date.getFullYear(), value: (byMonth.get(key) ?? 0) / 100 });
    }
  }
  const monthsWithExpense = Array.from(byMonth.values()).filter((cents) => cents > 0).length;
  return {
    ...totals,
    count: transactions.length,
    months,
    monthsWithExpense,
    averagePerMonth: monthsWithExpense > 0 ? Math.round((totals.expense / monthsWithExpense) * 100) / 100 : null,
  };
}

export const merchantKey = ({ description }: Pick<Transaction, "description">): string =>
  normalizeText(normalizeMerchant(description));

/** Outros lançamentos do mesmo estabelecimento e tipo, na ordem recebida. */
export function similarTo(transaction: Transaction, transactions: Transaction[]): Transaction[] {
  const key = merchantKey(transaction);
  return transactions.filter(
    (item) => item.id !== transaction.id && item.type === transaction.type && merchantKey(item) === key
  );
}

type Counts = Map<string, number>;

const count = (groups: Map<string, Counts>, group: string, id: string) => {
  const counts = groups.get(group) ?? new Map<string, number>();
  counts.set(id, (counts.get(id) ?? 0) + 1);
  groups.set(group, counts);
};

const byUse = (counts?: Counts): string[] =>
  Array.from(counts ?? []).sort((a, b) => b[1] - a[1]).map(([id]) => id);

/**
 * Categorias mais prováveis de cada lançamento: primeiro as já usadas no mesmo
 * estabelecimento, depois as mais usadas em lançamentos do mesmo tipo.
 *
 * recent são escolhas feitas agora. Elas só contam para o estabelecimento, para a
 * ordem geral dos botões não mudar enquanto a pessoa revisa.
 */
export function createSuggester(
  categories: Category[],
  history: Transaction[],
  recent: Transaction[] = [],
  limit = 5
): (transaction: Transaction) => Category[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const byMerchant = new Map<string, Counts>();
  const byType = new Map<string, Counts>();
  for (const item of history) {
    if (item.categoryId && canCategorize(item)) count(byType, item.type, item.categoryId);
  }
  for (const item of [...recent, ...history]) {
    if (item.categoryId && canCategorize(item)) count(byMerchant, item.type + merchantKey(item), item.categoryId);
  }

  return (transaction) => {
    const ids = new Set([
      ...byUse(byMerchant.get(transaction.type + merchantKey(transaction))),
      ...byUse(byType.get(transaction.type)),
      ...categories.map(({ id }) => id),
    ]);
    return Array.from(ids)
      .flatMap((id) => byId.get(id) ?? [])
      .slice(0, limit);
  };
}

/**
 * Corpo do PUT que troca só a categoria. A rota regrava o lançamento inteiro,
 * então todos os outros campos precisam voltar como estavam.
 */
export function categoryPayload(transaction: Transaction, categoryId: string | null, categoryTagId: string | null) {
  return {
    description: transaction.description,
    amount: Math.abs(transaction.amount),
    date: dayOf(transaction),
    type: transaction.type,
    origin: transaction.origin,
    categoryId,
    categoryTagId,
    isFixed: transaction.isFixed,
    tags: transaction.tags,
    isInstallment: transaction.isInstallment,
    currentInstallment: transaction.currentInstallment,
    totalInstallments: transaction.totalInstallments,
    isPrivate: transaction.isPrivate,
  };
}
