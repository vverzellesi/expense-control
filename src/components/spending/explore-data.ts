import { monthName, compareMonths, type ComparisonItem, type MonthValue } from "@/components/common";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import type {
  ExploreEntry,
  ExploreGroupRow,
  ExploreLevel,
  ExplorePurchaseRow,
  ExploreResult,
} from "@/lib/spending-views/explore";
import { seriesEnd, transactionsHref, viewHref, type SpendingView } from "./view";

export interface MonthTotal extends MonthValue {
  value: number;
}

export interface SpendingItem extends ExploreEntry {
  purchase: Omit<ExplorePurchaseRow, "entries">;
}

export interface ExploreData {
  view: SpendingView;
  result: ExploreResult;
  /** Doze meses, com o mês em andamento até hoje. */
  bars: MonthTotal[];
  /** Lançamentos do período, do mais recente ao mais antigo. Vazio na lista por categoria ou conta. */
  items: SpendingItem[];
  /** Gasto do período sem filtros, para "Parte do total". Só no detalhe de categoria. */
  overall: number | null;
}

export class ExploreError extends Error {
  constructor(readonly status: number) {
    super(`Explorar gastos respondeu ${status}`);
  }
}

interface ExploreQuery {
  period: MonthValue;
  level: ExploreLevel;
  seriesMonths: number;
  categoryId?: string | null;
  merchant?: string | null;
}

async function fetchExplore(query: ExploreQuery, signal?: AbortSignal): Promise<ExploreResult> {
  const params = new URLSearchParams({
    month: String(query.period.month),
    year: String(query.period.year),
    level: query.level,
    seriesMonths: String(query.seriesMonths),
  });
  if (query.categoryId) params.set("categoryId", query.categoryId);
  if (query.merchant) params.set("merchant", query.merchant);
  const response = await fetch(`/api/spending/explore?${params}`, { signal });
  if (!response.ok) throw new ExploreError(response.status);
  return response.json();
}

export function itemsOf(result: ExploreResult): SpendingItem[] {
  if (result.level !== "transaction") return [];
  return (result.rows as ExplorePurchaseRow[])
    .flatMap(({ entries, ...purchase }) => entries.map((entry) => ({ ...entry, purchase })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
}

/** A série traz o mês inteiro. No mês em andamento, a barra para em hoje, como o total. */
function barsOf(result: ExploreResult): MonthTotal[] {
  return result.series.map(({ month, year, total, status }, index) => ({
    month,
    year,
    value:
      status === "current" && index === result.series.length - 1 ? result.comparison.current : total,
  }));
}

export async function loadExplore(
  view: SpendingView,
  today: MonthValue,
  signal?: AbortSignal
): Promise<ExploreData> {
  const { period, categoryId, merchant, groupBy } = view;
  const filters = { categoryId, merchant };
  const level = merchant ? "transaction" : categoryId ? "merchant" : groupBy;
  const end = seriesEnd(period, today);
  const endsHere = compareMonths(end, period) === 0;
  const needsItems = !merchant && (categoryId !== null || groupBy === "merchant");

  const [result, series, purchases, overall] = await Promise.all([
    // Sete meses bastam para a média dos seis anteriores quando as barras vêm à parte.
    fetchExplore({ period, level, seriesMonths: endsHere ? 12 : 7, ...filters }, signal),
    endsHere ? null : fetchExplore({ period: end, level, seriesMonths: 12, ...filters }, signal),
    needsItems ? fetchExplore({ period, level: "transaction", seriesMonths: 0, ...filters }, signal) : null,
    categoryId && !merchant ? fetchExplore({ period, level: "category", seriesMonths: 0 }, signal) : null,
  ]);
  return {
    view,
    result,
    bars: barsOf(series ?? result),
    items: itemsOf(purchases ?? result),
    overall: overall?.comparison.current ?? null,
  };
}

const dayOf = (date: string) => Number(date.slice(8, 10));
const monthOf = (date: string): MonthValue => ({ month: Number(date.slice(5, 7)), year: Number(date.slice(0, 4)) });

/** "novembro até o dia 23" no mês em andamento e "novembro" nos fechados. */
export function previousLabel({ status, previousEndDate }: ExploreResult["period"]): string {
  const name = monthName(monthOf(previousEndDate));
  return status === "current" ? `${name} até o dia ${dayOf(previousEndDate)}` : name;
}

export function differenceLabel({ previousEndDate }: ExploreResult["period"]): string {
  return `Contra ${monthName(monthOf(previousEndDate)).slice(0, 3)}.`;
}

export function totalLabel({ status, comparisonEndDate }: ExploreResult["period"]): string {
  const name = monthName(monthOf(comparisonEndDate));
  if (status === "current") return `Gasto até hoje, ${dayOf(comparisonEndDate)} de ${name}`;
  return status === "future" ? `Já lançado para ${name}` : `Gasto em ${name}`;
}

/** Gasto já gravado com data depois de hoje. Fica fora do total, que para em hoje. */
export function afterToday({ total, comparison, period }: ExploreResult): number {
  return period.status === "current" ? Math.round((total - comparison.current) * 100) / 100 : 0;
}

/** Média dos seis meses anteriores, sem contar os vazios antes do primeiro gasto. */
export function previousAverage(series: ExploreResult["series"]): { value: number; months: number } | null {
  const before = series.slice(0, -1).slice(-6);
  const first = before.findIndex(({ total }) => total !== 0);
  if (first < 0) return null;
  const counted = before.slice(first);
  return { value: counted.reduce((sum, { total }) => sum + total, 0) / counted.length, months: counted.length };
}

export function highestMonth(bars: MonthTotal[]): MonthTotal | null {
  const highest = bars.reduce<MonthTotal | null>((top, bar) => (!top || bar.value > top.value ? bar : top), null);
  return highest && highest.value > 0 ? highest : null;
}

/** Três meses anteriores com gasto, do mais recente ao mais antigo. */
export function earlierMonths({ series }: ExploreResult): MonthTotal[] {
  return series
    .slice(0, -1)
    .slice(-3)
    .reverse()
    .filter(({ total }) => total !== 0)
    .map(({ month, year, total }) => ({ month, year, value: total }));
}

/** Linha com a maior diferença. null quando não há mais de uma para comparar. */
export function biggestChange(rows: ExploreGroupRow[]): ExploreGroupRow | null {
  if (rows.length < 2) return null;
  const top = rows.reduce((a, b) => (Math.abs(b.comparison.difference) > Math.abs(a.comparison.difference) ? b : a));
  return top.comparison.difference === 0 ? null : top;
}

/** Categoria com mais gasto em cada estabelecimento, para escolher o ícone. */
export function categoryByMerchant(items: SpendingItem[]): Map<string, string> {
  const totals = new Map<string, Map<string, number>>();
  for (const { amount, purchase } of items) {
    const byCategory = totals.get(purchase.merchant) ?? new Map<string, number>();
    byCategory.set(purchase.categoryId, (byCategory.get(purchase.categoryId) ?? 0) + amount);
    totals.set(purchase.merchant, byCategory);
  }
  return new Map(
    Array.from(totals, ([merchant, byCategory]) => [
      merchant,
      Array.from(byCategory).reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    ])
  );
}

/** Linhas até hoje, com "Sem categoria" por último e levando à revisão. */
export function comparisonItems({ view, result }: ExploreData): (ComparisonItem & { count: number })[] {
  const isCategory = result.level === "category";
  return (result.rows as ExploreGroupRow[])
    .filter(({ key, comparison, total }) => {
      if (isCategory && key === UNCATEGORIZED_ID) return total !== 0;
      return comparison.current !== 0 || comparison.previous !== 0;
    })
    .sort(
      (a, b) =>
        Number(isCategory && a.key === UNCATEGORIZED_ID) - Number(isCategory && b.key === UNCATEGORIZED_ID) ||
        b.comparison.current - a.comparison.current ||
        b.comparison.previous - a.comparison.previous
    )
    .map(({ key, name, count, comparison }) => {
      const item = {
        id: key,
        name,
        count,
        value: comparison.current,
        previous: comparison.previous === 0 ? null : comparison.previous,
      };
      if (isCategory && key === UNCATEGORIZED_ID) {
        return {
          ...item,
          previous: null,
          note: count > 0 ? `Revisar ${count} ${count === 1 ? "lançamento" : "lançamentos"}` : "Revisar lançamentos",
          href: transactionsHref(view.period, { categoryId: UNCATEGORIZED_ID }),
        };
      }
      if (result.level === "origin") return { ...item, href: transactionsHref(view.period, { origin: key }) };
      return { ...item, href: viewHref({ ...view, [isCategory ? "categoryId" : "merchant"]: key, transactionId: null }) };
    });
}

export interface MerchantSummary {
  count: number;
  average: number | null;
  last: string | null;
}

export function merchantSummary(items: SpendingItem[]): MerchantSummary {
  const purchases = items.filter(({ purchase }) => purchase.kind !== "refund");
  const total = purchases.reduce((sum, { amount }) => sum + amount, 0);
  return {
    count: purchases.length,
    average: purchases.length > 0 ? total / purchases.length : null,
    last: purchases[0]?.date ?? null,
  };
}

/** "Parcela 3 de 10" ou "Estorno", quando for o caso. */
export function itemKind({ installmentNumber, purchase }: SpendingItem): string | null {
  if (purchase.kind === "refund") return "Estorno";
  if (purchase.kind !== "installment") return null;
  const total = purchase.installment?.totalInstallments;
  if (!installmentNumber) return total ? `Parcelado em ${total}` : "Parcela";
  return total ? `Parcela ${installmentNumber} de ${total}` : `Parcela ${installmentNumber}`;
}

const localDate = (date: string) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, dayOf(date), 12);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const shortDate = (date: string) => `${dayOf(date)} ${monthName(monthOf(date)).slice(0, 3)}`;
export const dayAndMonth = (date: string) => `${dayOf(date)} de ${monthName(monthOf(date))}`;
export const weekday = (date: string) => capitalize(localDate(date).toLocaleDateString("pt-BR", { weekday: "long" }));
export const fullDate = (date: string) => `${weekday(date)}, ${dayAndMonth(date)}`;
export const titleMonth = (period: MonthValue) => capitalize(monthName(period));
