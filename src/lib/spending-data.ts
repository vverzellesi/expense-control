import prisma from "@/lib/db";
import type { AuthContext } from "@/lib/auth-utils";
import { getBillCycle } from "@/lib/date-utils";
import {
  buildSpendingLedger,
  DEFAULT_CLOSING_DAY,
  findBillReferences,
  type SpendingLedger,
} from "@/lib/spending";

export type SpendingContext = Pick<AuthContext, "userId" | "ownerFilter"> & { spaceId?: string | null };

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
  pluggyLinks: { select: { creditKind: true } },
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
 * Gasto e renda do período pelas regras de src/lib/spending.ts. As compras dos ciclos
 * de fatura só são buscadas quando há pagamento de fatura ou saldo rolado no período.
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

  const references = findBillReferences(transactions, billPayments);
  if (references.length === 0) return buildSpendingLedger({ transactions, billPayments });

  const originNames = Array.from(new Set(references.map((reference) => reference.origin)));
  const [origins, closingDaySetting] = await Promise.all([
    prisma.origin.findMany({
      where: { ...ctx.ownerFilter, name: { in: originNames } },
      select: { name: true, type: true, billingCycleDay: true },
    }),
    prisma.settings.findUnique({ where: { key_userId: { key: "billClosingDay", userId: ctx.userId } } }),
  ]);
  const savedClosingDay = Number(closingDaySetting?.value);
  const defaultClosingDay =
    Number.isInteger(savedClosingDay) && savedClosingDay >= 1 && savedClosingDay <= 31 ? savedClosingDay : DEFAULT_CLOSING_DAY;

  const cycles = references.map((reference) => {
    const closingDay = origins.find((origin) => origin.name === reference.origin)?.billingCycleDay ?? defaultClosingDay;
    return getBillCycle(reference.billYear, reference.billMonth, closingDay);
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
  return buildSpendingLedger({ transactions, billPayments, cardActivity, origins, defaultClosingDay });
}
