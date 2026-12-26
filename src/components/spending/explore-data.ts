import { monthName, compareMonths, shiftMonth, type ComparisonItem, type MonthValue } from "@/components/common";
import type { BillFlags } from "./BillMarker";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { reviewNote, type ReviewCounts } from "@/components/transactions/review-counts";
import { displayNames } from "@/lib/spending-views/merchant-name";
import type {
  ExploreEntry,
  ExploreGroupRow,
  ExploreLevel,
  ExplorePurchaseRow,
  ExploreResult,
} from "@/lib/spending-views/explore";
import { seriesEnd, spanRange, transactionsHref, viewHref, type DayRange, type SpendingView } from "./view";

export interface MonthTotal extends MonthValue {
  value: number;
}

export interface SpendingItem extends ExploreEntry {
  purchase: Omit<ExplorePurchaseRow, "entries">;
}

export interface ExploreData {
  view: SpendingView;
  result: ExploreResult;
  /** No mês, doze meses, com o mês em andamento até hoje. Em 12 meses e ano, os meses do recorte. */
  bars: (MonthTotal & BillFlags)[];
  /** Primeiro e último dia do recorte de 12 meses ou ano. null no mês. */
  range: DayRange | null;
  /** Lançamentos do período, do mais recente ao mais antigo. Vazio na lista por categoria ou conta. */
  items: SpendingItem[];
  scheduledItems: SpendingItem[];
  /** Gasto do período sem filtros, para "Parte do total". Só no detalhe de categoria. */
  overall: number | null;
}

export class ExploreError extends Error {
  constructor(readonly status: number) {
    super(`Explorar gastos respondeu ${status}`);
  }
}

interface ExploreQuery {
  period: MonthValue | DayRange;
  level: ExploreLevel;
  seriesMonths: number;
  categoryId?: string | null;
  merchant?: string | null;
}

async function fetchExplore(query: ExploreQuery, signal?: AbortSignal): Promise<ExploreResult> {
  const params = new URLSearchParams(
    "startDate" in query.period
      ? { startDate: query.period.startDate, endDate: query.period.endDate }
      : { month: String(query.period.month), year: String(query.period.year) }
  );
  params.set("level", query.level);
  params.set("seriesMonths", String(query.seriesMonths));
  if (query.categoryId) params.set("categoryId", query.categoryId);
  if (query.merchant) params.set("merchant", query.merchant);
  const response = await fetch(`/api/spending/explore?${params}`, { signal });
  if (!response.ok) throw new ExploreError(response.status);
  return response.json();
}

export function itemsOf(result: ExploreResult, rows = result.rows): SpendingItem[] {
  return result.level === "transaction" ? flattenPurchases(rows as ExplorePurchaseRow[]) : [];
}

/** Um item por lançamento, do mais recente ao mais antigo. */
export function flattenPurchases(rows: ExplorePurchaseRow[]): SpendingItem[] {
  return rows
    .flatMap(({ entries, ...purchase }) => entries.map((entry) => ({ ...entry, purchase })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
}

export async function loadExplore(
  view: SpendingView,
  today: MonthValue,
  signal?: AbortSignal
): Promise<ExploreData> {
  const { period, span, categoryId, merchant, groupBy } = view;
  const filters = { categoryId, merchant };
  const level = merchant ? "transaction" : categoryId ? "merchant" : groupBy;
  const needsItems = !merchant && (categoryId !== null || groupBy === "merchant");

  if (span !== "month") {
    // As barras são os próprios meses do recorte, então a soma delas é o total.
    const range = spanRange(view, today);
    const seriesMonths = compareMonths(monthOf(range.endDate), monthOf(range.startDate)) + 1;
    const [result, purchases, overall] = await Promise.all([
      fetchExplore({ period: range, level, seriesMonths, ...filters }, signal),
      needsItems ? fetchExplore({ period: range, level: "transaction", seriesMonths: 0, ...filters }, signal) : null,
      categoryId && !merchant ? fetchExplore({ period: range, level: "category", seriesMonths: 0 }, signal) : null,
    ]);
    const detail = purchases ?? result;
    return {
      view,
      result,
      range,
      bars: result.series.map(({ total, ...month }) => ({ ...month, value: total })),
      items: itemsOf(detail),
      scheduledItems: itemsOf(detail, detail.scheduledRows ?? []),
      overall: overall?.comparison.current ?? null,
    };
  }

  const end = seriesEnd(period, today);
  const endsHere = compareMonths(end, period) === 0;
  const [result, series, purchases, overall] = await Promise.all([
    // Sete meses bastam para a média dos seis anteriores quando as barras vêm à parte.
    fetchExplore({ period, level, seriesMonths: endsHere ? 12 : 7, ...filters }, signal),
    endsHere ? null : fetchExplore({ period: end, level, seriesMonths: 12, ...filters }, signal),
    needsItems ? fetchExplore({ period, level: "transaction", seriesMonths: 0, ...filters }, signal) : null,
    categoryId && !merchant ? fetchExplore({ period, level: "category", seriesMonths: 0 }, signal) : null,
  ]);
  const detail = purchases ?? result;
  return {
    view,
    result,
    range: null,
    bars: (series ?? result).series.map(({ total, ...month }) => ({ ...month, value: total })),
    items: itemsOf(detail),
    scheduledItems: itemsOf(detail, detail.scheduledRows ?? []),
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

/** Os textos que mudam com o recorte: mês, 12 meses ou ano. */
export interface PeriodLabels {
  /** Acima do número principal. */
  total: string;
  /** Fecha "a mais que ...": "em novembro até o dia 23", "nos 12 meses anteriores", "em 2025". */
  comparison: string;
  /** Legenda da marca nas listas. */
  legend: string;
  /** Título da coluna de diferença. */
  difference: string;
  /** Fecha "Nenhum lançamento ...": "em dezembro", "nos 12 meses", "em 2026". */
  inPeriod: string;
  /** Usado depois de "em", como em "3 lançamentos em dezembro". */
  shortName: string;
  /** Cabeçalho da lista de lançamentos. */
  title: string;
  /** Fecha "Sem comparação com ...". */
  previousName: string;
}

const abbreviation = (month: MonthValue) => monthName(month).slice(0, 3) + ".";

/** "jan. a dez. de 2026" ou "fev. de 2025 a jan. de 2026". */
export function rangeName(start: MonthValue, end: MonthValue): string {
  return start.year === end.year
    ? `${abbreviation(start)} a ${abbreviation(end)} de ${end.year}`
    : `${abbreviation(start)} de ${start.year} a ${abbreviation(end)} de ${end.year}`;
}

export function periodLabels({ view, result }: Pick<ExploreData, "view" | "result">): PeriodLabels {
  const { period } = result;
  const current = period.status === "current";
  const today = `${dayOf(period.comparisonEndDate)} de ${monthName(monthOf(period.comparisonEndDate))}`;
  if (view.span === "12m") {
    const [start, end] = [monthOf(period.startDate), monthOf(period.endDate)];
    const before = monthOf(period.previousEndDate);
    return {
      total: current ? `Gasto de ${abbreviation(start)} de ${start.year} até hoje, ${today}` : `Gasto de ${rangeName(start, end)}`,
      comparison: current
        ? `nos 12 meses anteriores, até ${dayOf(period.previousEndDate)} de ${abbreviation(before)} de ${before.year}`
        : "nos 12 meses anteriores",
      legend: "12 meses anteriores",
      difference: "Contra anterior",
      inPeriod: "nos 12 meses",
      shortName: "12 meses",
      title: capitalize(rangeName(start, end)),
      previousName: "os 12 meses anteriores",
    };
  }
  if (view.span === "year") {
    const year = Number(period.startDate.slice(0, 4));
    const until = `${dayOf(period.previousEndDate)} de ${monthName(monthOf(period.previousEndDate))}`;
    return {
      total: current ? `Gasto em ${year} até hoje, ${today}` : `Gasto em ${year}`,
      comparison: current ? `em ${year - 1} até ${until}` : `em ${year - 1}`,
      legend: current ? `${year - 1} até ${dayOf(period.previousEndDate)} de ${abbreviation(monthOf(period.previousEndDate))}` : String(year - 1),
      difference: `Contra ${year - 1}`,
      inPeriod: `em ${year}`,
      shortName: String(year),
      title: String(year),
      previousName: String(year - 1),
    };
  }
  return {
    total: totalLabel(period),
    comparison: `em ${previousLabel(period)}`,
    legend: previousLabel(period),
    difference: differenceLabel(period),
    inPeriod: `em ${monthName(view.period)}`,
    shortName: monthName(view.period),
    title: titleMonth(view.period),
    previousName: monthName(shiftMonth(view.period, -1)),
  };
}

/** Mês do primeiro lançamento, ou null quando a resposta não diz. */
export function dataStartMonth({ period }: ExploreResult): MonthValue | null {
  return period.dataStartDate ? monthOf(period.dataStartDate) : null;
}

/** Por que não há comparação, quando o período anterior não está todo no histórico. */
export function noComparisonReason(data: Pick<ExploreData, "view" | "result">): string | null {
  if (data.result.period.comparable) return null;
  const start = dataStartMonth(data.result);
  const { previousName } = periodLabels(data);
  return start
    ? `Sem comparação com ${previousName}, porque os lançamentos começam em ${monthName(start)} de ${start.year}.`
    : `Sem lançamentos anteriores para comparar.`;
}

/** Meses do recorte que estão dentro do histórico. */
export function coveredMonths({ result, bars }: Pick<ExploreData, "result" | "bars">): number {
  const start = dataStartMonth(result);
  return start ? bars.filter((bar) => compareMonths(bar, start) >= 0).length : bars.length;
}

/** Total do recorte dividido pelos meses cobertos pelo histórico. */
export function monthlyAverage(data: Pick<ExploreData, "result" | "bars">): { value: number; months: number } | null {
  const months = coveredMonths(data);
  if (months === 0) return null;
  const cents = data.bars.reduce((sum, bar) => sum + Math.round(bar.value * 100), 0);
  return { value: Math.round(cents / months) / 100, months };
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

/**
 * Linhas até hoje, com "Sem categoria" por último. Ela leva à revisão quando há o que
 * categorizar, com a mesma contagem do menu (reviewCounts).
 */
export function comparisonItems(
  { view, result, range }: ExploreData,
  reviewCounts: ReviewCounts | null = null
): (ComparisonItem & { count: number })[] {
  const isCategory = result.level === "category";
  const scope = range ?? view.period;
  const rows = (result.rows as ExploreGroupRow[])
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
  // Nome de exibição só para mostrar. Nome igual a outro mostra o texto de antes, e nome longo
  // que começa igual a outro mostra também o fim.
  const names = result.level === "merchant" ? displayNames(rows.map(({ label, name }) => ({ label, original: name }))) : null;
  return rows.map(({ key, label, count, comparison }, index) => {
      const display = names?.[index];
      const item = {
        id: key,
        name: display ? display.original ?? display.shown : label,
        ...(display && !display.original && display.shown !== display.full && { fullName: display.full }),
        count,
        value: comparison.current,
        previous: comparison.previous === 0 ? null : comparison.previous,
      };
      if (isCategory && key === UNCATEGORIZED_ID) {
        const { note, canReview } = reviewNote(reviewCounts);
        return {
          ...item,
          previous: null,
          note,
          href: canReview
            ? transactionsHref(scope, { categoryId: UNCATEGORIZED_ID })
            : viewHref({ ...view, categoryId: UNCATEGORIZED_ID, transactionId: null }),
        };
      }
      if (result.level === "origin") return { ...item, href: transactionsHref(scope, { origin: key }) };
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
