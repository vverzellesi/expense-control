/**
 * Recorrente que é fatura de cartão. Quando as compras do cartão estão gravadas, cada uma já
 * conta na própria data e a fatura não pode somar de novo. Sem compras gravadas, ela é o
 * único registro do gasto e continua contando. Módulo sem acesso a banco.
 */
import { billedCards, mentionsBill } from "@/lib/card-bill";
import { entriesBetween, findBillReferences, type SpendingEntry } from "@/lib/spending";

export interface Bill {
  description: string;
  origin: string;
}

/** Do começo do mês passado até hoje: compras deste período mostram que o cartão está detalhado. */
export function detailWindow(endOfToday: Date): [Date, Date] {
  return [new Date(endOfToday.getFullYear(), endOfToday.getMonth() - 1, 1), endOfToday];
}

/** expenses precisa cobrir detailWindow. */
export function detailedBillCheck(expenses: SpendingEntry[], cards: string[], endOfToday: Date): (bill: Bill) => boolean {
  const detailed = new Set(
    entriesBetween(expenses, ...detailWindow(endOfToday))
      .filter(({ transaction, isRefund }) => {
        const isBill = mentionsBill(transaction.description) || findBillReferences([transaction], []).length > 0;
        return !isRefund && !isBill;
      })
      .map(({ transaction }) => transaction.origin)
  );
  return ({ description, origin }) => {
    const billed = billedCards(description, cards, origin);
    return billed.length > 0 && billed.every((card) => detailed.has(card));
  };
}
