import { compareMonths, shiftMonth, type MonthValue } from "@/components/common";

/** Tudo o que a tela mostra vem do endereço, para voltar e compartilhar funcionarem. */
export interface SpendingView {
  period: MonthValue;
  categoryId: string | null;
  merchant: string | null;
  /** Só vale na lista inicial. */
  groupBy: "category" | "merchant";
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
    categoryId: params.get("categoryId") || null,
    merchant: params.get("merchant") || null,
    groupBy: params.get("level") === "merchant" ? "merchant" : "category",
    transactionId: params.get("transactionId") || null,
  };
}

export function viewHref({ period, categoryId, merchant, groupBy, transactionId }: SpendingView): string {
  const params = new URLSearchParams({ month: String(period.month), year: String(period.year) });
  if (categoryId) params.set("categoryId", categoryId);
  if (merchant) params.set("merchant", merchant);
  if (groupBy === "merchant") params.set("level", "merchant");
  if (transactionId) params.set("transactionId", transactionId);
  return `/gastos?${params}`;
}

export function transactionsHref(period: MonthValue, categoryId?: string | null): string {
  const params = new URLSearchParams();
  if (categoryId) params.set("categoryId", categoryId);
  params.set("month", String(period.month));
  params.set("year", String(period.year));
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
