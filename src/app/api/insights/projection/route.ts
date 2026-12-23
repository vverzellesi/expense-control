import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { visibleRecurring } from "@/lib/space-access";
import { getBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import { calculateProjection } from "@/lib/projection";
import { withoutDetailedBills } from "@/lib/recurring-bills-data";
import { loadSpending } from "@/lib/spending-data";
import { totalOf } from "@/lib/spending";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const { searchParams } = new URL(request.url);
    const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1));
    const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()));
    const today = getBusinessToday().day;

    const [startDate, endDate] = getMonthBoundaries(year, month);
    const todayEnd = new Date(year, month - 1, today, 23, 59, 59, 999);

    const [ledger, pendingRecurring] = await Promise.all([
      loadSpending(ctx, startDate, endDate),
      // Active recurring expenses not yet generated this month
      prisma.recurringExpense.findMany({
        where: {
          ...visibleRecurring(ctx),
          isActive: true,
          type: "EXPENSE",
          autoGenerate: true,
          dayOfMonth: { gt: today },
          transactions: {
            none: { date: { gte: startDate, lte: endDate }, deletedAt: null },
          },
        },
        include: { category: true },
      }),
    ]);

    const recurringExpenses = await withoutDetailedBills(ctx, pendingRecurring);

    // O que já está gravado com data futura no mês é pendente, não gasto até hoje.
    const isPending = ({ transaction }: { transaction: { date: Date } }) => transaction.date > todayEnd;
    const currentExpenses = totalOf(ledger.expenses.filter((entry) => !isPending(entry)));
    const pending = ledger.expenses.filter(isPending);
    const income = totalOf(ledger.incomes);

    const result = calculateProjection({
      currentExpenses,
      income,
      pendingRecurring: [
        ...recurringExpenses.map((r) => ({
          description: r.description,
          defaultAmount: r.defaultAmount,
          categoryName: r.category?.name,
        })),
        ...pending
          .filter(({ transaction }) => !transaction.isInstallment)
          .map(({ transaction, amount }) => ({
            description: transaction.description,
            defaultAmount: amount,
            categoryName: transaction.category?.name,
          })),
      ],
      pendingInstallments: pending
        .filter(({ transaction }) => transaction.isInstallment)
        .map(({ transaction, amount }) => ({
          description: transaction.description,
          installmentAmount: amount,
          categoryName: transaction.category?.name,
        })),
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "calcular projeção");
  }
}
