import { withCycles } from "./card-cycle-data";
import prisma from "@/lib/db";
import { mentionsBill } from "@/lib/card-bill";
import { endOfBusinessToday } from "@/lib/date-utils";
import { detailedBillCheck, detailWindow, type Bill } from "@/lib/recurring-bills";
import { loadSpending, type SpendingContext } from "@/lib/spending-data";

export async function loadRecurringCards(ctx: SpendingContext) {
  const cards = await prisma.origin.findMany({ where: { ...ctx.ownerFilter, type: "CREDIT_CARD" }, select: { id: true, name: true, billingCycleDay: true, dueDateDay: true } });
  return withCycles(ctx, cards);
}

/** Tira as faturas cujas compras já contam. Só consulta o banco se alguma citar fatura. */
export async function withoutDetailedBills<T extends Bill & { type: string }>(ctx: SpendingContext, recurrings: T[]): Promise<T[]> {
  if (!recurrings.some(({ description }) => mentionsBill(description))) return recurrings;
  const cards = await loadRecurringCards(ctx);
  if (cards.length === 0) return recurrings;
  const endOfToday = endOfBusinessToday();
  const { expenses } = await loadSpending(ctx, ...detailWindow(endOfToday, cards), { origins: cards.map(card => card.name) });
  const isDetailed = detailedBillCheck(expenses, cards, endOfToday);
  return recurrings.filter((recurring) => recurring.type !== "EXPENSE" || !isDetailed(recurring));
}
