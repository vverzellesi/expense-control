import type { CashFlowData } from "./cash-flow";

type Account = CashFlowData["accounts"][number];
type Period = CashFlowData["period"];

/** Dias do mais recente para o mais antigo. No mesmo dia, o último registrado vem primeiro. */
export function groupByDay<T extends { date: string }>(rows: T[]): { date: string; rows: T[] }[] {
  const days = new Map<string, T[]>();
  for (const row of rows) days.set(row.date, [row, ...(days.get(row.date) ?? [])]);
  return Array.from(days, ([date, items]) => ({ date, rows: items })).sort((a, b) => b.date.localeCompare(a.date));
}

/** Maiores valores primeiro, sem olhar se entrou ou saiu. No empate, o mais recente. */
export function largestFirst<T extends { date: string; cents: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents) || b.date.localeCompare(a.date));
}

const headingFormatter = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** "2026-12-23" vira "quarta-feira, 23 de dezembro". */
export function dayHeading(day: string): string {
  return headingFormatter.format(new Date(day + "T12:00:00Z"));
}

const short = (day: string) => day.slice(8, 10) + "/" + day.slice(5, 7);

/**
 * Contas com extrato no período e até quando ele vai, como "Conta até 23/12" ou
 * "Conta de 05/12 a 22/12" quando o extrato começa depois do início do mês.
 */
export function statementCoverage(accounts: Account[], period: Period): string[] {
  return accounts
    .filter((account) => account.coverage !== "none")
    .map((account) => {
      const until = account.updated && period.through && account.updated > period.through ? period.through : account.updated;
      const from = account.from && account.from > period.start ? account.from : null;
      const range = until ? (from ? `de ${short(from)} a ${short(until)}` : `até ${short(until)}`) : "sem data de atualização";
      return `${account.name} ${range}${account.reconnected ? ", conta reconectada" : ""}`;
    });
}

/** Contas sem nenhum movimento do banco no período. */
export const withoutStatement = (accounts: Account[]) => accounts.filter((account) => account.coverage === "none");
