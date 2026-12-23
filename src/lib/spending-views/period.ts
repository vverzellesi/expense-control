/**
 * Períodos das telas de gasto e o período anterior equivalente. Sem acesso a banco.
 *
 * Período que começa no dia 1 compara com o mesmo número de meses antes, do dia 1 até o
 * mesmo dia (ou até o fim do mês, se termina no fim do mês). Os demais comparam com os
 * dias imediatamente anteriores, na mesma quantidade. Se o período inclui hoje, os dois
 * lados param no mesmo ponto, como comparison.monthToDate em /api/summary.
 */
import { addMonthsClamped, endOfBusinessToday, getBusinessToday, getMonthBoundaries } from "@/lib/date-utils";

export type DateRange = [start: Date, end: Date];
export type PeriodStatus = "closed" | "current" | "future";

export interface Comparison {
  current: number;
  previous: number;
  /** current − previous, em reais. */
  difference: number;
  /** Variação em %, como em /api/summary. null quando o valor anterior é zero. */
  change: number | null;
}

export interface ComparisonWindow {
  status: PeriodStatus;
  current: DateRange;
  previous: DateRange;
}

export const MAX_PERIOD_MONTHS = 24;

const round2 = (value: number) => Math.round(value * 100) / 100 || 0;

export function compareTotals(current: number, previous: number): Comparison {
  return {
    current,
    previous,
    difference: round2(current - previous),
    change: previous !== 0 ? round2(((current - previous) / Math.abs(previous)) * 100) : null,
  };
}

export function periodStatus([start, end]: DateRange, now: Date = new Date()): PeriodStatus {
  const today = endOfBusinessToday(now);
  if (start > today) return "future";
  return end < today ? "closed" : "current";
}

/** Meses do calendário tocados pelo período. */
export function monthsSpanned([start, end]: DateRange): number {
  return (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
}

const isLastDayOfMonth = (date: Date) =>
  date.getDate() === new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

const daysBetween = (start: Date, end: Date) =>
  (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
    Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000;

function endOfDay(year: number, month: number, day: number): Date {
  return new Date(year, month, day, 23, 59, 59, 999);
}

export function comparisonWindow(period: DateRange, now: Date = new Date()): ComparisonWindow {
  const [start, end] = period;
  const status = periodStatus(period, now);
  const through = status === "current" ? endOfBusinessToday(now) : end;

  let previous: DateRange;
  if (start.getDate() === 1) {
    const months = monthsSpanned(period);
    const previousStart = new Date(start.getFullYear(), start.getMonth() - months, 1);
    const wholeMonths = status !== "current" && isLastDayOfMonth(end);
    previous = [
      previousStart,
      wholeMonths ? new Date(start.getTime() - 1) : addMonthsClamped(through, -months),
    ];
  } else {
    const [year, month, day] = [start.getFullYear(), start.getMonth(), start.getDate()];
    const previousDay = day - daysBetween(start, end) - 1;
    previous = [
      new Date(year, month, previousDay),
      endOfDay(year, month, previousDay + daysBetween(start, through)),
    ];
  }
  return { status, current: [start, through], previous };
}

function parseInteger(value: string | null): number | null {
  return value !== null && /^\d{1,4}$/.test(value) ? Number(value) : null;
}

function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  // 2026-02-30 viraria 2 de março.
  return year >= 1900 && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export type ParsedMonth =
  | { month: number; year: number; error?: undefined }
  | { month?: undefined; year?: undefined; error: string };

/** Lê month e year. Sem nenhum dos dois, usa o mês corrente em Brasília. */
export function parseMonth(params: URLSearchParams, now: Date = new Date()): ParsedMonth {
  if (!params.has("month") && !params.has("year")) {
    const { month, year } = getBusinessToday(now);
    return { month, year };
  }
  const month = parseInteger(params.get("month"));
  const year = parseInteger(params.get("year"));
  if (month === null || year === null || month < 1 || month > 12 || year < 1900) {
    return { error: "Informe month (1 a 12) e year (com quatro dígitos)" };
  }
  return { month, year };
}

export type ParsedPeriod = { period: DateRange; error?: undefined } | { period?: undefined; error: string };

/** Lê startDate e endDate (AAAA-MM-DD) ou month e year. */
export function parsePeriod(params: URLSearchParams, now: Date = new Date()): ParsedPeriod {
  const startDate = params.get("startDate");
  const endDate = params.get("endDate");
  if (startDate === null && endDate === null) {
    const parsed = parseMonth(params, now);
    return parsed.error !== undefined
      ? { error: parsed.error }
      : { period: getMonthBoundaries(parsed.year, parsed.month) };
  }

  if (params.has("month") || params.has("year")) return { error: "Use month e year ou startDate e endDate, sem misturar" };
  const start = startDate && parseDay(startDate);
  const endDay = endDate && parseDay(endDate);
  if (!start || !endDay) return { error: "Informe startDate e endDate válidos no formato AAAA-MM-DD" };
  if (endDay < start) return { error: "endDate deve ser igual ou posterior a startDate" };
  const period: DateRange = [start, endOfDay(endDay.getFullYear(), endDay.getMonth(), endDay.getDate())];
  if (monthsSpanned(period) > MAX_PERIOD_MONTHS) return { error: `O período pode ter no máximo ${MAX_PERIOD_MONTHS} meses` };
  return { period };
}
