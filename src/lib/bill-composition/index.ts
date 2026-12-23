import type { SpendingSegment } from "../spending";

export const segments = ["current", "inheritedInstallments", "fixed", "debtCost"] as const;

export type BillItem = {
  id: string;
  description: string;
  category?: string | null;
  /** Débitos positivos, créditos negativos. */
  cents: number;
} & (
  | { kind: "expense"; segment: SpendingSegment; installment?: { current: number; total: number } }
  | { kind: "refund"; originalSegment?: SpendingSegment }
  | { kind: "balance" | "credit" }
);

export interface BillInput {
  cardId: string;
  /** Vencimento civil em AAAA-MM-DD. */
  dueDate: string;
  /** Sem documento, usar apenas a soma estimada dos itens disponíveis. */
  bankTotalCents: number | null;
  /** Uma linha por lançamento da composição, sem pagamentos de liquidação. */
  items: readonly BillItem[];
}

export function itemType(item: BillItem) {
  if (item.kind === "expense") return item.segment;
  if (item.kind === "refund") return item.originalSegment ?? "refund";
  return item.kind;
}

function summarize(bill: BillInput) {
  const amounts: Record<ReturnType<typeof itemType>, number> = {
    current: 0,
    inheritedInstallments: 0,
    fixed: 0,
    debtCost: 0,
    balance: 0,
    refund: 0,
    credit: 0,
  };
  const installments = { ending: 0, releasedCents: 0, continuingCents: 0 };
  let recorded = 0;
  for (const item of bill.items) {
    amounts[itemType(item)] += item.cents;
    recorded += item.cents;
    if (item.kind !== "expense" || !item.installment) continue;
    const { current, total } = item.installment;
    if (current < 1 || current > total || total <= 1) continue;
    if (current === total) {
      installments.ending++;
      installments.releasedCents += item.cents;
    } else {
      installments.continuingCents += item.cents;
    }
  }
  const totalCents = bill.bankTotalCents ?? (bill.items.length ? recorded : null);
  return {
    amounts,
    installments,
    totalCents,
    unexplainedCents: bill.bankTotalCents === null ? null : bill.bankTotalCents - recorded,
  };
}

/** A seleção da fatura imediatamente anterior cabe à origem dos dados. */
export function composeBill(bill: BillInput, previous?: BillInput) {
  const summary = summarize(bill);
  const prior =
    previous && previous.cardId === bill.cardId && previous.dueDate < bill.dueDate && previous.items.length
      ? summarize(previous)
      : null;
  const parts = segments.map((segment) => {
    const cents = summary.amounts[segment];
    const previousCents = prior?.amounts[segment] ?? null;
    return {
      segment,
      cents,
      previousCents,
      differenceCents: previousCents === null ? null : cents - previousCents,
      share: summary.totalCents && summary.totalCents > 0 ? cents / summary.totalCents : null,
    };
  });
  return { ...summary, parts, prior };
}
