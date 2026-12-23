import prisma from "@/lib/db";
import type { AuthContext } from "@/lib/auth-utils";
import { endOfBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import { groupStandaloneParcels, summarizePurchase } from "@/lib/installment-schedule";
import {
  canViewIncomes,
  visibleInstallments,
  visibleRecurring,
  visibleTransactions,
  visibleTransactionsOnly,
} from "@/lib/space-access";
import { loadSpending } from "@/lib/spending-data";
import { buildCommitments, historyStart, type CommitmentParcel, type CommitmentPurchase } from "./commitments";
import type { CommitmentsResponse } from "./types";

const CATEGORY_SELECT = { select: { name: true, color: true } } as const;
const PARCEL_SELECT = {
  id: true,
  description: true,
  date: true,
  amount: true,
  origin: true,
  category: CATEGORY_SELECT,
  currentInstallment: true,
  totalInstallments: true,
} as const;

export async function loadCommitments(ctx: AuthContext): Promise<CommitmentsResponse> {
  const endOfToday = endOfBusinessToday();

  const [groups, standalone, recurrings, cards] = await Promise.all([
    prisma.installment.findMany({
      where: visibleInstallments(ctx),
      select: {
        id: true,
        description: true,
        totalInstallments: true,
        installmentAmount: true,
        transactions: { where: { ...visibleTransactionsOnly(ctx), deletedAt: null, type: "EXPENSE" }, select: PARCEL_SELECT },
      },
    }),
    prisma.transaction.findMany({
      where: {
        ...visibleTransactions(ctx),
        deletedAt: null,
        type: "EXPENSE",
        isInstallment: true,
        installmentId: null,
        investmentTransaction: null,
      },
      select: PARCEL_SELECT,
      orderBy: { date: "asc" },
    }),
    prisma.recurringExpense.findMany({
      where: { ...visibleRecurring(ctx), isActive: true, type: "EXPENSE" },
      select: {
        id: true,
        description: true,
        defaultAmount: true,
        dayOfMonth: true,
        origin: true,
        categoryId: true,
        category: CATEGORY_SELECT,
      },
      orderBy: { description: "asc" },
    }),
    prisma.origin.findMany({ where: { ...ctx.ownerFilter, type: "CREDIT_CARD" }, select: { name: true } }),
  ]);

  const purchases: CommitmentPurchase[] = [
    ...groups.map(({ transactions, ...group }) => ({ ...group, source: "group" as const, parcels: transactions })),
    ...groupStandaloneParcels(standalone).map((purchase) => ({
      ...purchase,
      source: "standalone" as const,
      // groupStandaloneParcels devolve os mesmos objetos recebidos.
      parcels: purchase.parcels as CommitmentParcel[],
    })),
  ];

  // O livro de gastos precisa ir até a última parcela e cobrir ao menos o mês seguinte.
  const lastDate = [
    new Date(endOfToday.getFullYear(), endOfToday.getMonth() + 1, 1),
    ...standalone.map(({ date }) => date),
    ...purchases.map((purchase) => summarizePurchase(purchase, endOfToday)?.endDate ?? endOfToday),
  ].reduce((latest, date) => (date > latest ? date : latest));
  const [, ledgerEnd] = getMonthBoundaries(lastDate.getFullYear(), lastDate.getMonth() + 1);
  const ledger = await loadSpending(ctx, historyStart(endOfToday), ledgerEnd);

  return buildCommitments({
    endOfToday,
    purchases,
    recurrings,
    cards: cards.map(({ name }) => name),
    ledger,
    ledgerEnd,
    canViewIncome: canViewIncomes(ctx),
  });
}
