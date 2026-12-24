import prisma from "@/lib/db";
import { mentionsBill } from "@/lib/card-bill";
import { withCycles } from "@/lib/card-cycle-data";
import { canSeeTransaction, canViewIncomes, seesOnlyOwn, type AccessContext } from "@/lib/space-access";
import {
  billCycle,
  buildSpendingLedger,
  DEFAULT_CLOSING_DAY,
  findBillReferences,
  type LedgerEntry,
  type SpendingLedger,
} from "@/lib/spending";

export type SpendingContext = AccessContext & { spaceId?: string | null };

/** Campos que as regras de src/lib/spending.ts precisam. */
export const SPENDING_SELECT = {
  id: true,
  description: true,
  amount: true,
  date: true,
  type: true,
  origin: true,
  categoryId: true,
  category: { select: { name: true, color: true } },
  isFixed: true,
  isInstallment: true,
  installmentId: true,
  currentInstallment: true,
  totalInstallments: true,
  recurringExpenseId: true,
  installment: { select: { startDate: true, totalInstallments: true } },
  investmentTransaction: { select: { id: true } },
  pluggyLinks: { select: { creditKind: true, disposition: true, sourceStatus: true, billId: true } },
  createdByUserId: true,
  isPrivate: true,
} as const;

const BILL_PAYMENT_SELECT = {
  billMonth: true,
  billYear: true,
  origin: true,
  totalBillAmount: true,
  amountPaid: true,
  amountCarried: true,
  paymentType: true,
  interestAmount: true,
  entryTransactionId: true,
  carryoverTransactionId: true,
  linkedTransactionId: true,
  installmentId: true,
  installment: { select: { totalInstallments: true } },
} as const;

/** BillPayment só tem userId: no espaço compartilhado valem os pagamentos dos membros. */
export function billPaymentOwner(ctx: SpendingContext) {
  return ctx.spaceId ? { user: { spaceMemberships: { some: { spaceId: ctx.spaceId } } } } : { userId: ctx.userId };
}

/**
 * Aplica as permissões do espaço depois das regras de gasto, para que o valor de cada
 * lançamento seja igual para todos os membros. O detalhe da fatura soma todas as compras do
 * cartão, por isso não vai para quem não pode ver alguma delas.
 */
function visibleLedger(
  ctx: SpendingContext,
  ledger: SpendingLedger,
  transactions: Array<{ id: string; origin: string; createdByUserId: string | null; isPrivate: boolean }>
): SpendingLedger {
  const incomes = canViewIncomes(ctx) ? ledger.incomes : [];
  const hidden = transactions.filter((transaction) => !canSeeTransaction(ctx, transaction));
  const hiddenIds = new Set(hidden.map(({ id }) => id));
  const hiddenOrigins = new Set(hidden.map(({ origin }) => origin));
  const isVisible = ({ transaction }: LedgerEntry) => !hiddenIds.has(transaction.id);
  return {
    expenses: ledger.expenses.filter(isVisible),
    incomes: incomes.filter(isVisible),
    billEvents: seesOnlyOwn(ctx) ? [] : ledger.billEvents.filter(({ origin }) => !hiddenOrigins.has(origin)),
  };
}

/**
 * Gasto e renda do período pelas regras de src/lib/spending.ts. As compras dos ciclos
 * de fatura só são buscadas quando há pagamento de fatura ou saldo rolado no período.
 * Só devolve o que o papel da pessoa no espaço permite ver.
 */
export async function loadSpending(
  ctx: SpendingContext,
  start: Date,
  end: Date,
  filter: { origins?: string[]; categoryIds?: string[] } = {}
): Promise<SpendingLedger> {
  const [transactions, billPayments] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        ...ctx.ownerFilter,
        deletedAt: null,
        type: { in: ["EXPENSE", "INCOME"] },
        investmentTransaction: null,
        date: { gte: start, lte: end },
        ...(filter.origins && { origin: { in: filter.origins } }),
        ...(filter.categoryIds && { categoryId: { in: filter.categoryIds } }),
      },
      select: SPENDING_SELECT,
      orderBy: { date: "asc" },
    }),
    prisma.billPayment.findMany({ where: billPaymentOwner(ctx), select: BILL_PAYMENT_SELECT }),
  ]);

  const hasBill = transactions.some(({ description }) => mentionsBill(description));
  if (!hasBill && findBillReferences(transactions, billPayments).length === 0) {
    return visibleLedger(ctx, buildSpendingLedger({ transactions, billPayments }), transactions);
  }

  const [rows, closingDaySetting] = await Promise.all([
    prisma.origin.findMany({ where: { ...ctx.ownerFilter }, select: { id: true, name: true, type: true, billingCycleDay: true, dueDateDay: true } }),
    prisma.settings.findUnique({ where: { key_userId: { key: "billClosingDay", userId: ctx.userId } } }),
  ]);
  const origins = await withCycles(ctx, rows);
  const savedClosingDay = Number(closingDaySetting?.value);
  const defaultClosingDay =
    Number.isInteger(savedClosingDay) && savedClosingDay >= 1 && savedClosingDay <= 31 ? savedClosingDay : DEFAULT_CLOSING_DAY;
  const references = findBillReferences(transactions, billPayments, origins, defaultClosingDay);
  if (references.length === 0) return visibleLedger(ctx, buildSpendingLedger({ transactions, billPayments }), transactions);
  const originNames = Array.from(new Set(references.map((reference) => reference.origin)));

  const cycles = references.map((reference) => {
    return billCycle(reference, origins.find((origin) => origin.name === reference.origin), defaultClosingDay);
  });
  const cardActivity = await prisma.transaction.findMany({
    where: {
      ...ctx.ownerFilter,
      deletedAt: null,
      type: { in: ["EXPENSE", "INCOME"] },
      investmentTransaction: null,
      origin: { in: originNames },
      date: {
        gte: new Date(Math.min(...cycles.map(([cycleStart]) => cycleStart.getTime()))),
        lte: new Date(Math.max(...cycles.map(([, cycleEnd]) => cycleEnd.getTime()))),
      },
    },
    select: SPENDING_SELECT,
  });
  const ledger = buildSpendingLedger({ transactions, billPayments, cardActivity, origins, defaultClosingDay });
  return visibleLedger(ctx, ledger, [...transactions, ...cardActivity]);
}
