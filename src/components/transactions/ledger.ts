import { normalizeMerchant, stripInstallmentMarker } from "@/lib/merchant-normalizer";
import { parseDateLocal, toLocalDateString } from "@/lib/utils";
import type { Category, Transaction } from "@/types";

/** Dia do lançamento em AAAA-MM-DD, o mesmo que a API usa para filtrar por data. */
export function dayOf({ date }: Pick<Transaction, "date">): string {
  return typeof date === "string" ? date.slice(0, 10) : toLocalDateString(date);
}

export const isInstallment = (transaction: Transaction): boolean =>
  transaction.isInstallment || !!transaction.installmentId;

/** Nome sem "(3/10)" quando a parcela já aparece ao lado. */
export function displayName(transaction: Transaction): string {
  return isInstallment(transaction) ? stripInstallmentMarker(transaction.description) : transaction.description;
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

/** Saída sem categoria: a mesma regra do contador do menu. */
export const needsReview = (transaction: Transaction): boolean =>
  transaction.type === "EXPENSE" && !transaction.categoryId;

/** Transferência não recebe categoria: ela fica fora dos totais. */
export const canCategorize = (transaction: Transaction): boolean => transaction.type !== "TRANSFER";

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
