import { addMonthsToDate } from "@/lib/pluggy/dates";
import type { BankLine } from "./bank";
import type { CardStatement, StatementItem, StatementKind } from "./types";

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});
export const civilDay = (date: Date) => formatter.format(date);
export const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

interface CardRule {
  billingCycleDay: number | null;
  dueDateDay: number | null;
}

export function cycleDay(month: string, offset: number, day: number) {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number + offset, 0)).getUTCDate();
  return new Date(Date.UTC(year, number - 1 + offset, Math.min(last, day))).toISOString().slice(0, 10);
}

// A origem só guarda a regra atual. Não há vigência para projetá-la sobre o histórico.
export function forecastCycle(card: CardRule, month: string, today: string) {
  const cycle = projectedCycle(card, month);
  return cycle && cycle.startDate <= today && today <= cycle.closingDate ? cycle : null;
}

export function projectedCycle(card: CardRule, month: string) {
  const { billingCycleDay: close, dueDateDay: due } = card;
  if (!close || !due || close === due || close < 1 || due < 1 || close > 31 || due > 31) return null;
  const offset = close < due ? 0 : -1;
  const dueDate = cycleDay(month, 0, due);
  const closingDate = cycleDay(month, offset, close);
  const previous = cycleDay(month, offset - 1, close);
  if (closingDate >= dueDate) return null;
  const startDate = new Date(Date.parse(previous) + 86400000).toISOString().slice(0, 10);
  return { startDate, closingDate, dueDate };
}

/** A série pode indicar um vencimento diferente do cadastro, nunca o dia de corte. */
export function projectedDue(card: CardRule, month: string, dueDates: string[]) {
  const recent = [...dueDates].sort().slice(-3);
  if (recent.length < 3 || !consecutive(recent[2], month + "-01")) return null;
  const day = Number(recent[2].slice(-2));
  if (day === card.dueDateDay || !recent.every((date, i) => date === cycleDay(month, i - 3, day))) return null;
  return cycleDay(month, 0, day);
}

export function debitKind(description: string, installment: boolean): StatementKind {
  if (/\bJUROS\b/i.test(description) && !/\bSEM JUROS\b/i.test(description)) return "interest";
  if (/\b(TARIFA|ANUIDADE|IOF|MULTA|ENCARGOS?)\b/i.test(description)) return "fee";
  if (/\b(SALDO (ANTERIOR|ROTATIVO)|PARCELAMENTO (DE )?FATURA)\b/i.test(description)) return "previous";
  return installment ? "installment" : "purchase";
}

export function statementItem(line: BankLine): StatementItem {
  const { id, date, description, kind } = line;
  return { ...line.details, id, date, description, kind, pending: line.pending, cents: line.direction === "CREDIT" ? -line.cents : line.cents };
}

export function buildStatement(
  cycle: NonNullable<ReturnType<typeof forecastCycle>>, today: string, lines: BankLine[], updatedAt: string | null = null,
  lastClosedPurchase?: string,
): CardStatement | null {
  const items: StatementItem[] = [];
  const excluded: StatementItem[] = [];
  for (const line of lines) {
    if (line.billId || line.date > today) continue;
    const outsideCycle = line.date < cycle.startDate;
    if (outsideCycle && !(line.pending && lastClosedPurchase && line.date > lastClosedPurchase)) continue;
    const item = { ...statementItem(line), outsideCycle };
    if (line.kind === "payment" || line.kind === "advance" || line.kind === "previous") excluded.push(item);
    else items.push(item);
  }
  if (!items.length) return null;
  return {
    ...cycle, source: "estimate", status: "open", items, excluded, updatedAt,
    totalCents: items.reduce((sum, item) => sum + item.cents, 0),
    differenceCents: null, paidCents: null, paidDate: null, balanceCents: null,
  };
}

export function consecutive(previous: string, next: string) {
  return addMonthsToDate(previous, 1).slice(0, 7) === next.slice(0, 7);
}
