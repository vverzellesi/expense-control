/**
 * Recorrente que é fatura de cartão. Quando as compras do cartão estão gravadas, cada uma já
 * conta na própria data e a fatura não pode somar de novo. Sem compras gravadas, ela é o
 * único registro do gasto e continua contando. Módulo sem acesso a banco.
 */
import { billedCards, mentionsBill } from "@/lib/card-bill";
import { getBillCycle, hasEffectiveChange, monthKey, type CycleCard } from "./card-cycle";
import { DEFAULT_CLOSING_DAY, findBillReferences, type SpendingEntry } from "@/lib/spending";

export interface Bill {
  description: string;
  origin: string;
}

export type RecurringCard = CycleCard & { name: string };

function windowFor(card: RecurringCard, today: Date): [Date, Date] {
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  if (!hasEffectiveChange(card, monthKey(year, month))) return [new Date(year, month - 2, 1), today];
  const [start, end] = getBillCycle(year, month, DEFAULT_CLOSING_DAY, card);
  return [start, end < today ? end : today];
}

export function detailWindow(today: Date, cards: RecurringCard[]): [Date, Date] {
  return [new Date(Math.min(...cards.map(card => windowFor(card, today)[0].getTime()))), today];
}

export function detailedBillCheck(expenses: SpendingEntry[], cards: RecurringCard[], endOfToday: Date): (bill: Bill) => boolean {
  const windows = new Map(cards.map(card => [card.name, windowFor(card, endOfToday)]));
  const detailed = new Set<string>();
  for (const { transaction, isRefund } of expenses) {
    const window = windows.get(transaction.origin);
    if (!window || isRefund || transaction.date < window[0] || transaction.date > window[1]) continue;
    if (!mentionsBill(transaction.description) && !findBillReferences([transaction], []).length) {
      detailed.add(transaction.origin);
    }
  }
  const names = Array.from(windows.keys());
  return ({ description, origin }) => {
    const billed = billedCards(description, names, origin);
    return billed.length > 0 && billed.every((card) => detailed.has(card));
  };
}
