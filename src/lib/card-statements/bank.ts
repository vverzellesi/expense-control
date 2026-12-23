import { z } from "zod";
import { toBusinessDate } from "@/lib/pluggy/dates";
import { computeBillResidue, MAX_BILL_GAP_DAYS } from "@/lib/pluggy/reconcile";
import { consecutive, statementItem } from "./statements";
import type { CardStatement, StatementItem, StatementKind } from "./types";

export interface BankLine {
  details?: Pick<StatementItem, "category" | "segment" | "installment" | "recurringId" | "installmentId" | "refund">;
  billId: string | null;
  id: string | null;
  date: string;
  sourceDate: string;
  description: string;
  direction: "DEBIT" | "CREDIT";
  kind: StatementKind;
  cents: number;
  confirmed: boolean;
  pending?: boolean;
}

const check = z.object({
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => toBusinessDate(value) !== null),
  totalCents: z.int(), debitsCents: z.int().nonnegative(), creditsCents: z.int().nonnegative(),
  transactions: z.int().nonnegative(), previousTotalCents: z.int().nullable(),
  residueCents: z.int().nullable(),
  reason: z.enum(["first_in_series", "gap_in_series", "foreign_currency"]).nullable(),
});
const checks = z.object({ accounts: z.array(z.object({
  accountType: z.enum(["CREDIT", "BANK"]), status: z.string(),
  bills: z.object({ list: z.array(check), orphanTransactions: z.literal(0) }).nullish(),
})) });

type Debit = { date: string; cents: number };
type Check = z.infer<typeof check>;

function sameComposition(bill: Check, lines: BankLine[]) {
  if (!lines.length || lines.length !== bill.transactions) return false;
  let debits = 0, credits = 0;
  for (const line of lines) {
    if (line.direction === "DEBIT") debits += line.cents;
    else credits += line.cents;
  }
  return debits === bill.debitsCents && credits === bill.creditsCents;
}

function fromCheck(bill: Check, lines: BankLine[], updatedAt: string | null): CardStatement {
  const items = lines.map(statementItem);
  const previous = bill.reason === null ? bill.previousTotalCents : null;
  if (previous !== null) {
    items.unshift({ kind: "previous", description: "Total da fatura anterior", cents: previous, id: null, date: null });
  }
  return {
    source: "bank", status: "closed", updatedAt, dueDate: bill.dueDate,
    startDate: null, closingDate: null, totalCents: bill.totalCents,
    paidCents: null, paidDate: null, balanceCents: bill.totalCents <= 0 ? 0 : null,
    items, excluded: [],
    differenceCents: computeBillResidue({ ...bill, previousTotalCents: previous ?? 0 }),
  };
}

function nearDue(date: string, due: string) {
  const days = (Date.parse(due) - Date.parse(date)) / 86400000;
  return days === 0 || days === 1;
}

// O crédito é lançado na próxima fatura. A data de pagamento vem do débito
// confirmado em conta, mesmo que o crédito ainda esteja pendente no cartão.
function applyPayment(statement: CardStatement, list: Check[], index: number, nextLines: BankLine[] | null,
  lines: BankLine[], debits: Debit[]) {
  const due = statement.dueDate;
  const next = list[index + 1];
  const credits = lines.filter(l => (l.kind === "payment" || l.kind === "advance") && l.direction === "CREDIT" && nearDue(l.sourceDate, due));
  if (credits.length !== 1 || credits[0].kind !== "payment") return;
  const [payment] = credits;
  if (next) {
    if (!nextLines?.includes(payment) || !consecutive(due, next.dueDate) || next.reason !== null ||
        next.previousTotalCents !== statement.totalCents || next.residueCents === null || next.residueCents < 0 ||
        Date.parse(next.dueDate) - Date.parse(due) > MAX_BILL_GAP_DAYS * 86400000) return;
  } else if (payment.billId || !payment.pending) return;
  const { cents, sourceDate } = payment;
  if (cents <= 0 || cents > statement.totalCents) return;
  const matches = debits.filter(d => d.cents === cents && Math.abs(Date.parse(d.date) - Date.parse(sourceDate)) <= 86400000);
  if (matches.length !== 1 || !nearDue(matches[0].date, due)) return;
  const [{ date }] = matches;
  if (list.some((bill, i) => i !== index && (nearDue(date, bill.dueDate) || nearDue(sourceDate, bill.dueDate)))) return;
  if (lines.some(l => l !== payment && (l.kind === "payment" || l.kind === "advance") && l.cents === cents &&
      Math.abs(Date.parse(l.sourceDate) - Date.parse(date)) <= 86400000)) return;
  statement.paidDate = date;
  statement.paidCents = cents;
  statement.balanceCents = statement.totalCents - cents;
  statement.status = statement.balanceCents === 0 ? "paid" : "partial";
}

export function matchBills(raw: unknown, lines: BankLine[], debits: Debit[] = [], updatedAt: string | null = null): CardStatement[] {
  const parsed = checks.safeParse(raw);
  if (!parsed.success) return [];
  const cards = parsed.data.accounts.filter(account => account.accountType === "CREDIT");
  if (cards.length !== 1 || cards[0].status !== "ok" || !cards[0].bills) return [];
  const list = cards[0].bills.list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const groups = new Map<string, BankLine[]>();
  for (const line of lines) {
    if (!line.billId) continue;
    const group = groups.get(line.billId) ?? [];
    group.push(line);
    groups.set(line.billId, group);
  }

  // O resumo persistido não tem billId. Exigimos unicidade em ambos os sentidos.
  const matched = list.map(bill => {
    const candidates = Array.from(groups.values()).filter(group => sameComposition(bill, group));
    if (candidates.length !== 1 || bill.reason === "foreign_currency") return null;
    const [group] = candidates;
    if (group.some(line => !line.confirmed) || list.some(other => other !== bill && (
      sameComposition(other, group) || other.dueDate.slice(0, 7) === bill.dueDate.slice(0, 7)
    ))) return null;
    if (bill.reason === null && (bill.previousTotalCents === null ||
        computeBillResidue({ ...bill, previousTotalCents: bill.previousTotalCents }) !== bill.residueCents)) return null;
    return group;
  });
  return list.flatMap((bill, index) => {
    const group = matched[index];
    if (!group) return [];
    const statement = fromCheck(bill, group, updatedAt);
    applyPayment(statement, list, index, matched[index + 1] ?? null, lines, debits);
    return [statement];
  });
}
