import type { CardStatement, CardStatementsResponse, StatementItem } from "@/lib/card-statements/types";
import type { SpendingSegment } from "@/lib/spending";

const segments = ["current", "inheritedInstallments", "fixed", "debtCost"] as const;
export type BillInput = Pick<CardStatement, "items" | "totalCents" | "differenceCents" | "dueDate">;

export function itemType(item: StatementItem) {
  if (item.kind === "previous" || item.kind === "advance" || item.kind === "payment") return item.kind;
  if (item.kind === "credit") return item.refund ? (item.segment ?? "refund") : "credit";
  return item.segment ?? "unknown";
}

export function amountsByType(items: StatementItem[]) {
  const amounts: Record<SpendingSegment, number> = {
    current: 0,
    inheritedInstallments: 0,
    fixed: 0,
    debtCost: 0,
  };
  for (const item of items) {
    const type = itemType(item);
    if (type === "current" || type === "inheritedInstallments" || type === "fixed" || type === "debtCost") {
      amounts[type] += item.cents;
    }
  }
  return amounts;
}

export function composeBill(bill: BillInput, prior?: CardStatementsResponse["previous"]) {
  const amounts = amountsByType(bill.items);
  const installments = { ending: 0, releasedCents: 0, continuingCents: 0 };
  for (const item of bill.items) {
    if (!item.installment || item.kind !== "installment") continue;
    const { current, total } = item.installment;
    if (current < 1 || current > total || total <= 1) continue;
    if (current === total) {
      installments.ending++;
      installments.releasedCents += item.cents;
    } else {
      installments.continuingCents += item.cents;
    }
  }
  const parts = segments.map((segment) => {
    const cents = amounts[segment];
    const previousCents = prior?.amounts[segment] ?? null;
    return {
      segment,
      cents,
      previousCents,
      differenceCents: previousCents === null ? null : cents - previousCents,
      share: bill.totalCents > 0 ? cents / bill.totalCents : null,
    };
  });
  return { installments, parts };
}
