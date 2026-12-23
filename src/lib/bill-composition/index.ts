import type { CardStatement, CardStatementsResponse, StatementItem } from "@/lib/card-statements/types";
import type { SpendingSegment } from "@/lib/spending";

const segments = ["current", "inheritedInstallments", "fixed", "debtCost"] as const;
export type BillInput = Pick<CardStatement, "items" | "totalCents" | "differenceCents" | "dueDate">;

const adjustments = ["refund", "credit", "previous", "payment", "advance", "unknown", "difference"] as const;
const order = [...segments, ...adjustments];
export type BillRow = Omit<StatementItem, "kind"> & { kind: StatementItem["kind"] | "difference" };

export function itemType(item: BillRow) {
  if (item.kind === "difference") return "difference";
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

export function groupItems(bill: BillInput, by: "type" | "category") {
  const rows: BillRow[] = [...bill.items];
  if (bill.differenceCents) {
    rows.push({
      kind: "difference",
      description: "Diferença sem detalhe",
      id: null,
      date: null,
      cents: bill.differenceCents,
    });
  }
  const groups = new Map<string, BillRow[]>();
  for (const row of rows) {
    const key = by === "type" ? itemType(row) : row.category || "Sem categoria";
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  const keys = by === "type" ? order : Array.from(groups.keys()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  return keys.flatMap((key) => {
    const items = groups.get(key);
    if (!items) return [];
    items.sort((a, b) => b.cents - a.cents);
    return [{ key, items, cents: items.reduce((sum, item) => sum + item.cents, 0) }];
  });
}

// Distribui apenas o arredondamento visual em décimos de ponto percentual.
function shares(amounts: Record<SpendingSegment, number>) {
  const total = segments.reduce((sum, key) => sum + amounts[key], 0);
  if (total <= 0) return null;
  const exact = segments.map((key) => (amounts[key] * 1000) / total);
  const tenths = exact.map(Math.floor);
  const left = 1000 - tenths.reduce((sum, value) => sum + value, 0);
  const ranked = exact
    .map((value, i) => ({ i, fraction: value - tenths[i] }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const { i } of ranked.slice(0, left)) tenths[i]++;
  return tenths.map((n) => n / 1000);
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
  const percentages = shares(amounts);
  const parts = segments.map((segment, index) => {
    const cents = amounts[segment];
    const previousCents = prior?.amounts[segment] ?? null;
    return {
      segment,
      cents,
      previousCents,
      differenceCents: previousCents === null ? null : cents - previousCents,
      share: percentages?.[index] ?? null,
    };
  });
  const groups = groupItems(bill, "type");
  return {
    installments,
    parts,
    groups,
    extras: groups.filter((group) => !segments.some((key) => key === group.key)),
  };
}
