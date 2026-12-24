import { compareMonths, shiftMonth, type MonthValue } from "@/components/common";

const GROUPS = ["category", "origin", "merchant"] as const;
export type GroupBy = (typeof GROUPS)[number];
const SPANS = ["month", "12m", "year"] as const;
/** Recorte do período: o mês, os doze meses que terminam nele ou o ano dele. */
export type Span = (typeof SPANS)[number];

/** Tudo o que a tela mostra vem do endereço, para voltar e compartilhar funcionarem. */
export interface SpendingView {
  /** No recorte de doze meses, o último mês. No de ano, um mês do ano. */
  period: MonthValue;
  span: Span;
  categoryId: string | null;
  merchant: string | null;
  /** Só vale na lista inicial. */
  groupBy: GroupBy;
  /** Lançamento aberto no painel. */
  transactionId: string | null;
}

const SERIES_MONTHS = 12;

function parsePeriod(params: Pick<URLSearchParams, "get">): MonthValue | null {
  const month = params.get("month") ?? "";
  const year = params.get("year") ?? "";
  if (!/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return null;
  const period = { month: Number(month), year: Number(year) };
  return period.month >= 1 && period.month <= 12 && period.year >= 1900 ? period : null;
}

/** Mês ausente ou inválido vira o mês atual. */
export function parseView(params: Pick<URLSearchParams, "get">, today: MonthValue): SpendingView {
  return {
    period: parsePeriod(params) ?? { month: today.month, year: today.year },
    span: SPANS.find((span) => span === params.get("span")) ?? "month",
    categoryId: params.get("categoryId") || null,
    merchant: params.get("merchant") || null,
    groupBy: GROUPS.find((group) => group === params.get("level")) ?? "category",
    transactionId: params.get("transactionId") || null,
  };
}

export function viewHref({ period, span, categoryId, merchant, groupBy, transactionId }: SpendingView): string {
  const params = new URLSearchParams({ month: String(period.month), year: String(period.year) });
  if (span !== "month") params.set("span", span);
  if (categoryId) params.set("categoryId", categoryId);
  if (merchant) params.set("merchant", merchant);
  if (groupBy !== "category") params.set("level", groupBy);
  if (transactionId) params.set("transactionId", transactionId);
  return `/gastos?${params}`;
}

export interface DayRange {
  /** AAAA-MM-DD. */
  startDate: string;
  endDate: string;
}

/** Primeiro e último dia do recorte. O ano em andamento vai até o fim do mês atual. */
export function spanRange({ period, span }: Pick<SpendingView, "period" | "span">, today: MonthValue): DayRange {
  const first =
    span === "12m" ? shiftMonth(period, -11) : span === "year" ? { month: 1, year: period.year } : period;
  const last =
    span !== "year" ? period : period.year < today.year ? { month: 12, year: period.year } : { month: today.month, year: period.year };
  const pad = (value: number) => String(value).padStart(2, "0");
  const lastDay = new Date(last.year, last.month, 0).getDate();
  return {
    startDate: `${first.year}-${pad(first.month)}-01`,
    endDate: `${last.year}-${pad(last.month)}-${pad(lastDay)}`,
  };
}

/** Lançamentos da categoria ou as saídas da conta, no mês ou no intervalo. */
export function transactionsHref(
  period: MonthValue | DayRange,
  filter: { categoryId: string } | { origin: string }
): string {
  const params = new URLSearchParams("origin" in filter ? { ...filter, type: "EXPENSE" } : filter);
  if ("startDate" in period) {
    params.set("startDate", period.startDate);
    params.set("endDate", period.endDate);
  } else {
    params.set("month", String(period.month));
    params.set("year", String(period.year));
  }
  return `/transactions?${params}`;
}

/**
 * Último mês das doze barras. As janelas andam em blocos de doze meses a partir de
 * hoje, para que as barras fiquem no lugar quando a pessoa escolhe uma delas.
 */
export function seriesEnd(period: MonthValue, today: MonthValue): MonthValue {
  const distance = compareMonths(today, period);
  return distance < 0 ? period : shiftMonth(today, -Math.floor(distance / SERIES_MONTHS) * SERIES_MONTHS);
}
