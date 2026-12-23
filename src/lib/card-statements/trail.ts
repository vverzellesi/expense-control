import type { AuthContext } from "@/lib/auth-utils";
import { isInSpace } from "@/lib/space-access";
import { listCards, readBank } from "./data";
import { civilDay, monthKey } from "./statements";

export interface PurchaseTrailItem {
  id: string;
  description: string;
  origin: string;
  amount: number;
  date: string;
  dueDate: string;
  billTotal: number;
  paidDate: string | null;
  paidAmount: number | null;
}

export async function loadPurchaseTrail(ctx: AuthContext, year: number, month: number): Promise<PurchaseTrailItem[]> {
  if (ctx.spaceId || isInSpace(ctx)) return [];
  const bank = await readBank(ctx, await listCards(ctx));
  if (!bank) return [];
  const key = monthKey(year, month);
  const today = civilDay(new Date());
  return bank.statements.flatMap(bill => bill.items.flatMap(item => {
    if (!item.id || !item.date?.startsWith(key) || item.date > today || item.cents <= 0 || bill.totalCents <= 0 ||
        (item.kind !== "purchase" && item.kind !== "installment")) return [];
    return [{
      id: item.id, description: item.description, origin: bank.origin, amount: item.cents / 100, date: item.date,
      dueDate: bill.dueDate, billTotal: bill.totalCents / 100, paidDate: bill.paidDate,
      paidAmount: bill.paidCents === null ? null : bill.paidCents / 100,
    }];
  }));
}
