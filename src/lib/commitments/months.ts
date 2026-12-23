import { MONTH_LABELS } from "@/lib/constants";

/** Mês como número contínuo, para somar e comparar sem lidar com a virada do ano. */
export const monthIndexOf = (date: Date) => date.getFullYear() * 12 + date.getMonth();

export const monthKey = (index: number) => Math.floor(index / 12) + "-" + String((index % 12) + 1).padStart(2, "0");

export const monthLabel = (index: number) => MONTH_LABELS[index % 12] + "/" + String(Math.floor(index / 12)).slice(2);

/** Dia do mês às 12h, limitado ao último dia (31 em fevereiro vira 28 ou 29). */
export function dayInMonth(index: number, day: number): Date {
  const year = Math.floor(index / 12);
  const month = index % 12;
  return new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()), 12);
}

export const toCents = (value: number) => Math.round(value * 100);
export const fromCents = (cents: number) => cents / 100 || 0;
export const sumAmounts = (values: number[]) => fromCents(values.reduce((sum, value) => sum + toCents(value), 0));
