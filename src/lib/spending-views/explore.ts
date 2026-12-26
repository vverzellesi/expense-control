/** Exploração do gasto por categoria, conta, estabelecimento e lançamento. Sem banco. */
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { getMonthBoundaries } from "@/lib/date-utils";
import { groupStandaloneParcels, type Parcel, type StandaloneParcel } from "@/lib/installment-schedule";
import { stripInstallmentMarker } from "@/lib/merchant-normalizer";
import {
  billEvidenceOf,
  type BillEvent,
  categoryOf,
  countPurchases,
  entriesBetween,
  groupEntries,
  perTransaction,
  totalOf,
  type SpendingEntry,
} from "@/lib/spending";
import { calendarEntries, calendarItem } from "./calendar";
import { merchantKey, merchantName, merchantNames } from "./merchant-name";
import { toLocalDateString } from "@/lib/utils";
import {
  compareTotals,
  comparisonWindow,
  type Comparison,
  type DateRange,
  type PeriodStatus,
} from "./period";

export const EXPLORE_LEVELS = ["category", "origin", "merchant", "transaction"] as const;
export type ExploreLevel = (typeof EXPLORE_LEVELS)[number];
type GroupLevel = Exclude<ExploreLevel, "transaction">;
export const DEFAULT_SERIES_MONTHS = 6;
export const MAX_SERIES_MONTHS = 24;

export interface ExploreFilters {
  /** "uncategorized" para gasto sem categoria. */
  categoryId: string | null;
  /** Nome normalizado, igual à key das linhas de estabelecimento. */
  merchant: string | null;
  origins: string[];
}

/** Linha dos níveis categoria, conta e estabelecimento. */
export interface ExploreGroupRow {
  /** Valor do filtro para descer um nível: categoryId, origin ou merchant. */
  key: string;
  name: string;
  /** Nome de exibição. No estabelecimento vem de merchantNames; nos outros níveis é o próprio nome. */
  label: string;
  /** Só no nível categoria. */
  color: string | null;
  total: number;
  /** % do total. null quando o total não é positivo. */
  share: number | null;
  /** Compras, sem contar estornos. */
  count: number;
  comparison: Comparison;
}

export interface ExploreEntry {
  id: string;
  /** AAAA-MM-DD */
  date: string;
  description: string;
  origin: string;
  /** Quanto conta como gasto; negativo em estorno. */
  amount: number;
  /** Valor gravado, sem sinal. Só difere de amount em pagamento ou saldo de fatura. */
  recordedAmount: number;
  installmentNumber: number | null;
  pending: boolean;
}

/** Linha do nível lançamento: uma compra, com as parcelas dela que caem no período. */
export interface ExplorePurchaseRow {
  key: string;
  kind: "single" | "installment" | "refund";
  description: string;
  merchant: string;
  /** Nome de exibição do estabelecimento, o mesmo das linhas agrupadas. */
  merchantName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  origin: string;
  total: number;
  share: number | null;
  installment: { totalInstallments: number | null } | null;
  entries: ExploreEntry[];
}

export interface ExploreResult {
  level: ExploreLevel;
  period: {
    startDate: string;
    endDate: string;
    status: PeriodStatus;
    /** Último dia considerado em comparison.current: hoje, se o período ainda está aberto. */
    comparisonEndDate: string;
    previousStartDate: string;
    previousEndDate: string;
    /**
     * O período anterior inteiro está dentro do histórico. Sem isso a comparação
     * mediria a falta de lançamentos, e não uma mudança de gasto.
     */
    comparable: boolean;
    /** AAAA-MM-DD do primeiro lançamento do espaço. null sem lançamentos; ausente se desconhecido. */
    dataStartDate?: string | null;
  };
  filters: ExploreFilters;
  /** Nome de exibição de filters.merchant. null sem esse filtro. */
  merchantName: string | null;
  /** Soma das linhas no intervalo comparado. */
  total: number;
  confirmed: number;
  pending: number;
  pendingCount: number;
  scheduled: number;
  /** Só no detalhe de lançamento do período em andamento. */
  scheduledRows?: ExplorePurchaseRow[];
  count: number;
  comparison: Comparison;
  rows: ExploreGroupRow[] | ExplorePurchaseRow[];
  /** Meses até o mês em que o período termina, com os mesmos filtros. */
  series: Array<{ month: number; year: number; total: number; status: PeriodStatus; hasAdjustment: boolean; hasUndetailedBills: boolean }>;
}

type Purchase = ReturnType<typeof perTransaction>[number];

const merchantOf = merchantKey;

const shareOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 10000) / 100 : null);

/** Intervalo que buildExplore precisa receber carregado. */
export function exploreRange(period: DateRange, seriesMonths: number, now: Date = new Date()): DateRange {
  const [start] = comparisonWindow(period, now).previous;
  if (seriesMonths === 0) return [start, period[1]];
  const [year, month] = [period[1].getFullYear(), period[1].getMonth() + 1];
  const [seriesStart] = getMonthBoundaries(year, month - seriesMonths + 1);
  return [seriesStart < start ? seriesStart : start, getMonthBoundaries(year, month)[1]];
}

const GROUP_KEYS: Record<GroupLevel, (entry: SpendingEntry) => string> = {
  category: ({ transaction }) => categoryOf(transaction).categoryId,
  origin: ({ transaction }) => transaction.origin,
  merchant: merchantOf,
};

export function groupRows(
  level: GroupLevel,
  current: SpendingEntry[],
  previous: SpendingEntry[]
): ExploreGroupRow[] {
  const total = totalOf(current);
  const [all, before] = [current, previous].map((list) => groupEntries(list, GROUP_KEYS[level]));
  const names = level === "merchant" ? merchantNames(current, previous) : null;
  const keys = Array.from(new Set([...Array.from(all.keys()), ...Array.from(before.keys())]));
  return keys
    .map((key) => {
      const group = all.get(key) ?? [];
      const value = totalOf(group);
      const category = level === "category" ? categoryOf((group[0] ?? before.get(key)![0]).transaction) : null;
      return {
        key,
        name: category?.categoryName ?? key,
        label: category?.categoryName ?? (names ? names.get(key) ?? merchantName(key) : key),
        color: category?.categoryColor ?? null,
        total: value,
        share: shareOf(value, total),
        count: countPurchases(group),
        comparison: compareTotals(value, totalOf(before.get(key) ?? [])),
      };
    })
    .sort((a, b) => b.total - a.total || b.comparison.previous - a.comparison.previous || a.name.localeCompare(b.name));
}

/** Compra a que cada parcela pertence: o grupo gravado ou, sem ele, a regra das parcelas avulsas. */
function purchaseKeys(purchases: Purchase[]): Map<Purchase, string> {
  const keys = new Map<Purchase, string>();
  const standalone = new Map<Parcel, Purchase>();
  for (const purchase of purchases) {
    const { transaction, isRefund } = purchase;
    if (!transaction.isInstallment || isRefund) continue;
    if (transaction.installmentId) {
      keys.set(purchase, transaction.installmentId);
      continue;
    }
    const parcel: StandaloneParcel = {
      id: transaction.id,
      description: transaction.description,
      origin: transaction.origin,
      date: transaction.date,
      amount: transaction.amount,
      currentInstallment: transaction.currentInstallment ?? null,
      totalInstallments: transaction.totalInstallments ?? null,
    };
    standalone.set(parcel, purchase);
  }
  for (const { id, parcels } of groupStandaloneParcels(Array.from(standalone.keys()) as StandaloneParcel[])) {
    for (const parcel of parcels) keys.set(standalone.get(parcel)!, id);
  }
  return keys;
}

export function purchaseRows(entries: SpendingEntry[]): ExplorePurchaseRow[] {
  const total = totalOf(entries);
  const purchases = perTransaction(entries);
  const keys = purchaseKeys(purchases);
  const names = merchantNames(entries);
  const groups = groupEntries(purchases, (purchase) => keys.get(purchase) ?? purchase.transaction.id);
  return Array.from(groups.entries())
    .map(([key, group]) => {
      const [first] = group;
      const { transaction } = first;
      const isInstallment = keys.has(first);
      const groupTotal = totalOf(group);
      return {
        key,
        kind: first.isRefund ? ("refund" as const) : isInstallment ? ("installment" as const) : ("single" as const),
        description: isInstallment ? stripInstallmentMarker(transaction.description) : transaction.description,
        merchant: merchantOf(first),
        merchantName: names.get(merchantOf(first)) ?? merchantName(transaction.description),
        ...categoryOf(transaction),
        origin: transaction.origin,
        total: groupTotal,
        share: shareOf(groupTotal, total),
        installment: isInstallment
          ? { totalInstallments: transaction.totalInstallments ?? transaction.installment?.totalInstallments ?? null }
          : null,
        entries: group.map(({ transaction: tx, amount }) => ({
          ...calendarItem({ transaction: tx, amount }),
          recordedAmount: Math.abs(tx.amount),
        })),
      };
    })
    .sort((a, b) => b.total - a.total || b.entries[0].date.localeCompare(a.entries[0].date) || a.key.localeCompare(b.key));
}

export interface ExploreOptions {
  /** Eventos visíveis da mesma consulta, já filtrados por conta e categoria identificada. */
  billEvents?: BillEvent[] | null;
  /** Data do primeiro lançamento visível, de qualquer tipo. Ausente, a comparação vale sempre. */
  dataStart?: Date | null;
  period: DateRange;
  level: ExploreLevel;
  filters: ExploreFilters;
  seriesMonths: number;
  now?: Date;
}

/** loaded precisa cobrir exploreRange. Categoria e estabelecimento são filtrados aqui; origem, na consulta. */
export function buildExplore(
  loaded: SpendingEntry[],
  { billEvents, dataStart, period, level, filters, seriesMonths, now = new Date() }: ExploreOptions
): ExploreResult {
  // O evento não identifica o estabelecimento. Sem categoria também é um filtro
  // aplicado só aqui, depois da consulta, sem vínculo seguro com o pagamento.
  const events = filters.merchant || filters.categoryId === UNCATEGORIZED_ID ? [] : billEvents ?? [];
  const selected = loaded.filter(
    (entry) =>
      (!filters.categoryId || categoryOf(entry.transaction).categoryId === filters.categoryId) &&
      (!filters.merchant || merchantOf(entry) === filters.merchant)
  );
  const window = comparisonWindow(period, now);
  const { current, pending, pendingCount, confirmed, scheduled, future } = calendarEntries(selected, period, window);
  const previous = entriesBetween(selected, ...window.previous);
  const [endYear, endMonth] = [period[1].getFullYear(), period[1].getMonth() + 1];
  // O mês do primeiro lançamento conta como coberto: a importação raramente começa no dia 1.
  const comparable =
    dataStart === undefined ||
    (dataStart !== null && new Date(dataStart.getFullYear(), dataStart.getMonth(), 1) <= window.previous[0]);

  return {
    level,
    period: {
      startDate: toLocalDateString(period[0]),
      endDate: toLocalDateString(period[1]),
      status: window.status,
      comparisonEndDate: toLocalDateString(window.current[1]),
      previousStartDate: toLocalDateString(window.previous[0]),
      previousEndDate: toLocalDateString(window.previous[1]),
      comparable,
      ...(dataStart !== undefined && { dataStartDate: dataStart && toLocalDateString(dataStart) }),
    },
    filters,
    merchantName: filters.merchant
      ? merchantNames(current, previous, selected).get(filters.merchant) ?? merchantName(filters.merchant)
      : null,
    total: totalOf(current),
    confirmed, pending, pendingCount, scheduled,
    ...(level === "transaction" && window.status === "current" && future.length > 0
      ? { scheduledRows: purchaseRows(future) } : {}),
    count: countPurchases(current),
    comparison: compareTotals(totalOf(current), totalOf(previous)),
    rows: level === "transaction" ? purchaseRows(current) : groupRows(level, current, previous),
    series: Array.from({ length: seriesMonths }, (_, i) => {
      const range = getMonthBoundaries(endYear, endMonth - seriesMonths + 1 + i);
      const interval = comparisonWindow(range, now);
      const { hasAdjustment, hasUndetailedBills } = billEvidenceOf(events, ...interval.current);
      return {
        month: range[0].getMonth() + 1,
        year: range[0].getFullYear(),
        total: totalOf(entriesBetween(selected, ...interval.current)),
        status: interval.status,
        hasAdjustment,
        hasUndetailedBills,
      };
    }),
  };
}
