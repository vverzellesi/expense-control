import type { MonthValue } from "@/components/common";
import { UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "@/lib/constants";
import { formatCurrency, formatDate, parseDateLocal, toLocalDateString } from "@/lib/utils";
import type { TransactionType } from "@/types";

export interface DateRange {
  /** AAAA-MM-DD. */
  startDate: string;
  endDate: string;
}

export interface TransactionFilters {
  month: MonthValue;
  /** Intervalo livre. Quando existe, vale no lugar do mês. */
  range: DateRange | null;
  search: string;
  /** Com busca, "all" procura em todo o histórico até hoje e "period" só no mês ou intervalo. */
  scope: "all" | "period";
  /** Id da categoria, UNCATEGORIZED_ID ou vazio. */
  categoryId: string;
  /** Nome da conta, como na API. */
  origin: string;
  type: TransactionType | "";
  isFixed: boolean;
  isInstallment: boolean;
  tag: string;
  minAmount: string;
  maxAmount: string;
}

export const TYPE_LABELS: Record<TransactionType, string> = {
  EXPENSE: "Saídas",
  INCOME: "Entradas",
  TRANSFER: "Transferências",
};

export const monthOf = (date: Date): MonthValue => ({ month: date.getMonth() + 1, year: date.getFullYear() });

export function monthRange({ month, year }: MonthValue): DateRange {
  return {
    startDate: toLocalDateString(new Date(year, month - 1, 1)),
    endDate: toLocalDateString(new Date(year, month, 0)),
  };
}

/** Os últimos N meses, contando o atual, até hoje. */
export function lastMonths(count: number, today: Date): DateRange {
  return {
    startDate: toLocalDateString(new Date(today.getFullYear(), today.getMonth() - count + 1, 1)),
    endDate: toLocalDateString(today),
  };
}

export const activeRange = (filters: TransactionFilters): DateRange => filters.range ?? monthRange(filters.month);

/** Busca com termo e sem pedir "Só dezembro": vale para todo o histórico. */
export const searchesHistory = (filters: Pick<TransactionFilters, "search" | "scope">): boolean =>
  filters.search.trim() !== "" && filters.scope !== "period";

/** Um intervalo que cobre exatamente um mês vira aquele mês. */
export function periodFromRange(range: DateRange): Pick<TransactionFilters, "month" | "range"> {
  const month = monthOf(parseDateLocal(range.endDate));
  const whole = monthRange(month);
  const isWhole = whole.startDate === range.startDate && whole.endDate === range.endDate;
  return { month, range: isWhole ? null : range };
}

export function emptyFilters(today: Date): TransactionFilters {
  return {
    month: monthOf(today),
    range: null,
    search: "",
    scope: "all",
    categoryId: "",
    origin: "",
    type: "",
    isFixed: false,
    isInstallment: false,
    tag: "",
    minAmount: "",
    maxAmount: "",
  };
}

function validDate(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return toLocalDateString(parseDateLocal(value)) === value ? value : null;
}

function validAmount(value: string | null): string {
  return value && Number(value) >= 0 && Number.isFinite(Number(value)) ? value : "";
}

/** Lê os filtros do endereço. Valor inválido é ignorado. */
export function parseFilters(params: URLSearchParams, today: Date): TransactionFilters {
  const filters = emptyFilters(today);
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  if (Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 1900) {
    filters.month = { month, year };
  }

  const start = validDate(params.get("startDate"));
  const end = validDate(params.get("endDate"));
  if (start && end) {
    const [startDate, endDate] = [start, end].sort();
    Object.assign(filters, periodFromRange({ startDate, endDate }));
  }

  const type = params.get("type") ?? "";
  if (type in TYPE_LABELS) filters.type = type as TransactionType;

  let min = validAmount(params.get("minAmount"));
  let max = validAmount(params.get("maxAmount"));
  if (min && max && Number(min) > Number(max)) [min, max] = [max, min];

  return {
    ...filters,
    search: params.get("search") ?? "",
    scope: params.get("scope") === "period" ? "period" : "all",
    categoryId: params.get("categoryId") ?? "",
    origin: params.get("origin") ?? "",
    isFixed: params.get("isFixed") === "true",
    isInstallment: params.get("isInstallment") === "true",
    tag: params.get("tag") ?? "",
    minAmount: min,
    maxAmount: max,
  };
}

function setCommonParams(params: URLSearchParams, filters: TransactionFilters) {
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  if (filters.origin) params.set("origin", filters.origin);
  if (filters.type) params.set("type", filters.type);
  if (filters.isFixed) params.set("isFixed", "true");
  if (filters.isInstallment) params.set("isInstallment", "true");
  if (filters.tag) params.set("tag", filters.tag);
  if (filters.minAmount) params.set("minAmount", filters.minAmount);
  if (filters.maxAmount) params.set("maxAmount", filters.maxAmount);
}

/** Endereço da tela. O mês atual fica implícito. */
export function toPageQuery(filters: TransactionFilters, today: Date): string {
  const params = new URLSearchParams();
  const current = monthOf(today);
  if (filters.range) {
    params.set("startDate", filters.range.startDate);
    params.set("endDate", filters.range.endDate);
  } else if (filters.month.month !== current.month || filters.month.year !== current.year) {
    params.set("month", String(filters.month.month));
    params.set("year", String(filters.month.year));
  }
  if (filters.search) {
    params.set("search", filters.search);
    if (filters.scope === "period") params.set("scope", "period");
  }
  setCommonParams(params, filters);
  return params.toString();
}

/**
 * Consulta de /api/transactions. No histórico, a API faz a busca e corta em hoje,
 * para não trazer todos os lançamentos. No mês, a lista já está na tela e a busca
 * roda nela, sem nova consulta a cada letra.
 */
export function toApiQuery(filters: TransactionFilters, today: Date): string {
  const params = searchesHistory(filters)
    ? new URLSearchParams({ search: filters.search.trim(), until: toLocalDateString(today) })
    : new URLSearchParams({ ...activeRange(filters) });
  setCommonParams(params, filters);
  return params.toString();
}

export interface FilterTag {
  key: string;
  label: string;
  /** O que muda nos filtros ao remover a etiqueta. */
  clear: Partial<TransactionFilters>;
}

export function describeFilters(filters: TransactionFilters, categoryName?: string): FilterTag[] {
  const tags: FilterTag[] = [];
  const { range, minAmount: min, maxAmount: max } = filters;
  if (range && !searchesHistory(filters)) {
    const label = formatDate(range.startDate) + " a " + formatDate(range.endDate);
    tags.push({ key: "range", label, clear: { range: null } });
  }
  if (filters.search) tags.push({ key: "search", label: "“" + filters.search + "”", clear: { search: "", scope: "all" } });
  if (filters.categoryId) {
    const label = filters.categoryId === UNCATEGORIZED_ID ? UNCATEGORIZED_NAME : categoryName ?? "Categoria";
    tags.push({ key: "categoryId", label, clear: { categoryId: "" } });
  }
  if (filters.origin) tags.push({ key: "origin", label: filters.origin, clear: { origin: "" } });
  if (filters.type) tags.push({ key: "type", label: TYPE_LABELS[filters.type], clear: { type: "" } });
  if (min || max) {
    const [from, to] = [formatCurrency(Number(min)), formatCurrency(Number(max))];
    const label = min && max ? from + " a " + to : min ? "A partir de " + from : "Até " + to;
    tags.push({ key: "amount", label, clear: { minAmount: "", maxAmount: "" } });
  }
  if (filters.isFixed) tags.push({ key: "isFixed", label: "Fixas", clear: { isFixed: false } });
  if (filters.isInstallment) tags.push({ key: "isInstallment", label: "Parceladas", clear: { isInstallment: false } });
  if (filters.tag) tags.push({ key: "tag", label: "#" + filters.tag, clear: { tag: "" } });
  return tags;
}
