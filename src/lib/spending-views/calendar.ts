import { entriesBetween, isPendingCardEntry, totalOf, type LedgerEntry } from "@/lib/spending";
import { toLocalDateString } from "@/lib/utils";
import type { ComparisonWindow, DateRange } from "./period";

/** O provisório compõe o registrado. Data futura tem precedência sobre o estado da fonte. */
export function calendarEntries<T extends LedgerEntry>(loaded: T[], period: DateRange, window: ComparisonWindow) {
  const entries = entriesBetween(loaded, ...period);
  const current = entriesBetween(entries, ...window.current);
  const future =
    window.status === "future"
      ? entries
      : entries.filter(({ transaction }) => transaction.date > window.current[1]);
  const recorded = window.status === "future" ? [] : current;
  const pending: T[] = [];
  const confirmed: T[] = [];
  for (const entry of recorded) {
    if (isPendingCardEntry(entry.transaction)) pending.push(entry);
    else confirmed.push(entry);
  }
  return {
    current,
    future,
    recorded,
    confirmed: totalOf(confirmed),
    pending: totalOf(pending),
    pendingCount: pending.length,
    scheduled: totalOf(future),
  };
}

export function calendarItem({ transaction, amount }: LedgerEntry) {
  return {
    id: transaction.id,
    date: toLocalDateString(transaction.date),
    description: transaction.description,
    origin: transaction.origin,
    amount,
    pending: isPendingCardEntry(transaction),
    installmentNumber: transaction.currentInstallment ?? null,
  };
}
