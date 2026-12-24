import prisma from "@/lib/db";
import type { AuthContext } from "@/lib/auth-utils";
import { endOfBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import { groupStandaloneParcels, summarizePurchase } from "@/lib/installment-schedule";
import { loadRecurringCards } from "@/lib/recurring-bills-data";
import {
  canViewIncomes,
  visibleInstallments,
  visibleRecurring,
  visibleTransactions,
  isInSpace,
} from "@/lib/space-access";
import { buildSpendingLedger } from "@/lib/spending";
import { loadSpending, SPENDING_SELECT } from "@/lib/spending-data";
import { buildCommitments, historyStart, type CommitmentParcel, type CommitmentPurchase } from "./commitments";
import type { CommitmentsResponse } from "./types";

const CATEGORY_SELECT = { select: { name: true, color: true } } as const;
// Basta saber se há vínculo. Nenhum dado bancário entra na resposta do espaço.
const LINK_CHECK = { select: { creditKind: true }, take: 1 } as const;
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

  const shared = isInSpace(ctx);
  const scope = shared ? ctx : {
    ...ctx, ownerFilter: { userId: ctx.userId, AND: [{ spaceId: null }] },
  };
  const visible = { ...visibleTransactions(scope), deletedAt: null, investmentTransaction: null };
  const parcelSelect = { ...PARCEL_SELECT, pluggyLinks: shared ? LINK_CHECK : false } as const;
  const [groups, singles, active, cards] = await Promise.all([
    prisma.installment.findMany({
      where: visibleInstallments(scope),
      select: {
        id: true,
        description: true,
        totalInstallments: true,
        installmentAmount: true,
        transactions: { where: { ...visible, type: "EXPENSE" }, select: parcelSelect },
        _count: shared && { select: { transactions: { where: { deletedAt: null } } } },
      },
    }),
    prisma.transaction.findMany({
      where: {
        ...visible,
        type: "EXPENSE",
        isInstallment: true,
        installmentId: null,
      },
      select: parcelSelect,
      orderBy: { date: "asc" },
    }),
    prisma.recurringExpense.findMany({
      where: { ...visibleRecurring(scope), isActive: true, type: "EXPENSE" },
      select: {
        id: true,
        description: true,
        ...(shared && { transactions: { where: visible, select: { id: true, pluggyLinks: LINK_CHECK } } }),
        defaultAmount: true,
        dayOfMonth: true,
        origin: true,
        categoryId: true,
        category: CATEGORY_SELECT,
      },
      orderBy: { description: "asc" },
    }),
    loadRecurringCards(scope),
  ]);

  const local = (row: { id: string; pluggyLinks?: unknown[] }) => !shared || !row.pluggyLinks?.length;
  const standalone = singles.filter(local);
  const recurrings = active.filter(({ transactions }) => !shared || !transactions.length || transactions.some(local));
  // Um grupo parcialmente visível não pode projetar as parcelas privadas que faltam.
  const complete = groups.filter(({ transactions, _count }) =>
    !shared || (transactions.length === _count.transactions && transactions.every(local))
  );
  const purchases: CommitmentPurchase[] = [
    ...complete.map(({ transactions, ...group }) => ({ ...group, source: "group" as const, parcels: transactions })),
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
  const start = historyStart(endOfToday);
  // BillPayment pertence à pessoa. No espaço, calcule o livro apenas com as
  // transações visíveis, sem consultar pagamentos ou configurações pessoais.
  const ledger = shared
    ? await prisma.transaction.findMany({
        where: {
          ...visible, date: { gte: start, lte: ledgerEnd },
          type: { in: canViewIncomes(ctx) ? ["EXPENSE", "INCOME"] : ["EXPENSE"] },
        },
        select: { ...SPENDING_SELECT, pluggyLinks: LINK_CHECK },
        orderBy: { date: "asc" },
      }).then((rows) => buildSpendingLedger({ transactions: rows.filter(local) }))
    : await loadSpending(scope, start, ledgerEnd);

  return buildCommitments({
    endOfToday,
    purchases,
    recurrings,
    cards,
    ledger,
    ledgerEnd,
    canViewIncome: canViewIncomes(ctx),
  });
}
