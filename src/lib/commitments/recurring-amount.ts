/**
 * Valor de uma recorrente nos meses futuros. Usado por Compromissos, Projeção e Simulador, para
 * os três mostrarem o mesmo valor. O mês corrente não usa esta regra: o que já foi cobrado é
 * fato, e o que falta segue a última cobrança.
 *
 * As cobranças são somadas por mês. Se os dois últimos meses têm valores próximos (até 7%,
 * o mesmo limite da revisão de duplicidade), vale o último, para um reajuste aparecer logo.
 * Se não têm, o valor varia: vale a mediana dos 3 últimos meses, ou a média com só 2.
 * Com um mês, vale ele. Sem cobrança, o valor do cadastro.
 */
import { near } from "./forecast";
import { fromCents, monthIndexOf, toCents } from "./months";

export type FutureAmountMethod = "last" | "median" | "average" | "single" | "default";

export interface FutureAmount {
  amount: number;
  method: FutureAmountMethod;
}

/** Quantos meses entram na mediana. */
export const FUTURE_AMOUNT_MONTHS = 3;

export function futureRecurringAmount(charges: Array<{ date: Date; amount: number }>, defaultAmount: number): FutureAmount {
  const byMonth = new Map<number, number>();
  for (const { date, amount } of charges) {
    const month = monthIndexOf(date);
    byMonth.set(month, (byMonth.get(month) ?? 0) + toCents(Math.abs(amount)));
  }
  const months = Array.from(byMonth.keys()).sort((a, b) => a - b).slice(-FUTURE_AMOUNT_MONTHS);
  const cents = months.map((month) => byMonth.get(month)!);
  if (cents.length === 0) return { amount: fromCents(toCents(Math.abs(defaultAmount))), method: "default" };
  if (cents.length === 1) return { amount: fromCents(cents[0]), method: "single" };
  const [previous, last] = cents.slice(-2);
  if (near(last, previous)) return { amount: fromCents(last), method: "last" };
  if (cents.length === 2) return { amount: fromCents(Math.round((previous + last) / 2)), method: "average" };
  const sorted = [...cents].sort((a, b) => a - b);
  return { amount: fromCents(sorted[1]), method: "median" };
}

/** Frase curta para quando o valor futuro não é a última cobrança. */
export function futureAmountNote(method: FutureAmountMethod | undefined): string | null {
  if (method === "median") return "valor varia, estimativa pela mediana de 3 meses";
  if (method === "average") return "valor varia, estimativa pela média de 2 meses";
  return null;
}
