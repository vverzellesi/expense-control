import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { canViewIncomes, visibleRecurring, visibleTransactions } from "@/lib/space-access";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadProjectedParcels } from "@/lib/installment-data";
import { withoutDetailedBills } from "@/lib/recurring-bills-data";
import { loadSpending } from "@/lib/spending-data";
import { entriesBetween, totalOf } from "@/lib/spending";
import { futureIncome, installmentEnds } from "@/lib/projection-estimate";
import { futureAmountNote } from "@/lib/commitments/recurring-amount";
import { expenseReferences, futureAmountIn, loadFutureAmounts, loadHistoryEstimates } from "@/lib/projection-estimate-data";
import type {
  MonthProjection,
  ProjectionResponse,
  ProjectionInstallmentItem,
  ProjectionRecurringItem,
} from "@/types";

const MONTH_LABELS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

const roundCents = (value: number) => Math.round(value * 100) / 100 || 0;

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const monthsParam = searchParams.get("months");
    // Até 13: o mês atual e mais doze estimados.
    const numMonths = monthsParam ? Math.min(Math.max(parseInt(monthsParam), 1), 13) : 6;

    const now = new Date();
    const [startOfCurrentMonth, endOfCurrentMonth] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 1);
    const [, endDate] = getMonthBoundaries(now.getFullYear(), now.getMonth() + numMonths);

    // As parcelas gravadas vêm do livro de gastos. As avulsas ainda não gravadas são projetadas.
    const [ledger, projectedParcels] = await Promise.all([
      loadSpending(ctx, startOfCurrentMonth, endDate),
      loadProjectedParcels(ctx, startOfCurrentMonth, endDate),
    ]);
    const recordedInstallments = ledger.expenses.filter(({ transaction, isRefund }) => transaction.isInstallment && !isRefund);

    // Fetch active recurring expenses/incomes
    const savedRecurring = await prisma.recurringExpense.findMany({
      where: {
        ...visibleRecurring(ctx),
        isActive: true,
        ...(!canViewIncomes(ctx) && { type: { not: "INCOME" } }),
      },
    });

    const activeRecurring = await withoutDetailedBills(ctx, savedRecurring);

    // Busca o valor mais recente de cada recurring numa query só (evita N+1).
    const recurringIds = activeRecurring.map((r) => r.id);
    const latestByRecurring =
      recurringIds.length > 0
        ? await prisma.transaction.findMany({
            where: {
              ...visibleTransactions(ctx),
              recurringExpenseId: { in: recurringIds },
              deletedAt: null,
            },
            // id tiebreaker garante ordem determinística quando 2 transactions
            // do mesmo recurring caem na mesma data.
            orderBy: [{ date: "desc" }, { id: "desc" }],
            distinct: ["recurringExpenseId"],
            select: { recurringExpenseId: true, amount: true },
          })
        : [];

    const latestAmountByRecurring = new Map<string, number>();
    for (const t of latestByRecurring) {
      if (t.recurringExpenseId) {
        latestAmountByRecurring.set(t.recurringExpenseId, t.amount);
      }
    }

    // Mês atual pela cobrança mais recente. Meses seguintes pela regra comum com Compromissos.
    const futureAmounts = await loadFutureAmounts(ctx, activeRecurring);
    const recurringWithLatestAmount = activeRecurring.map((recurring) => ({
      ...recurring,
      effectiveAmount:
        latestAmountByRecurring.get(recurring.id) ?? recurring.defaultAmount,
      future: futureAmounts.get(recurring.id)!,
      futureAmount: futureAmounts.get(recurring.id)!.amount,
    }));

    // Meses futuros: renda que se repete e gasto do dia a dia pela mediana dos meses fechados.
    const history = await loadHistoryEstimates(ctx, now, expenseReferences(recurringWithLatestAmount));
    const income = futureIncome(
      recurringWithLatestAmount
        .filter((r) => r.type === "INCOME")
        .reduce((sum, r) => sum + r.futureAmount, 0),
      history.fixedIncome
    );
    const dayToDay = history.dayToDay.amount ?? 0;

    const currentMonthExpenses = entriesBetween(ledger.expenses, startOfCurrentMonth, endOfCurrentMonth);
    const currentMonthIncomes = entriesBetween(ledger.incomes, startOfCurrentMonth, endOfCurrentMonth);
    const actualExpenses = totalOf(currentMonthExpenses);
    const actualIncome = totalOf(currentMonthIncomes);

    // Find which recurring expenses have already been charged this month, by anyone in the space
    const chargedRecurring = await prisma.transaction.findMany({
      where: {
        ...ctx.ownerFilter,
        deletedAt: null,
        recurringExpenseId: { not: null },
        date: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
      },
      select: { recurringExpenseId: true },
    });
    const chargedRecurringIds = new Set(chargedRecurring.map((t) => t.recurringExpenseId));

    // Filter recurring to only include those NOT yet charged (for current month projection)
    const pendingRecurring = recurringWithLatestAmount.filter(
      (r) => !chargedRecurringIds.has(r.id)
    );

    // Build monthly projections
    const months: MonthProjection[] = [];
    let totalInstallmentsSum = 0;
    let totalRecurringExpensesSum = 0;
    let totalRecurringIncomeSum = 0;
    let totalDayToDaySum = 0;
    let netEstimatedBalance = 0;
    let totalActualExpensesSum = 0;
    let totalActualIncomeSum = 0;

    for (let i = 0; i < numMonths; i++) {
      const isCurrentMonth = i === 0;
      const projMonth = now.getMonth() + i;
      const projYear = now.getFullYear() + Math.floor(projMonth / 12);
      const normalizedMonth = (projMonth % 12) + 1;

      const monthLabel = `${MONTH_LABELS[normalizedMonth - 1]}/${String(projYear).slice(-2)}`;

      // Get recorded installments for this month
      const monthInstallments = recordedInstallments.filter(({ transaction }) => {
        const tDate = transaction.date;
        return tDate.getMonth() + 1 === normalizedMonth && tDate.getFullYear() === projYear;
      });

      // Get standalone installments not recorded yet
      const monthProjectedParcels = projectedParcels.filter((t) => {
        return t.date.getMonth() + 1 === normalizedMonth && t.date.getFullYear() === projYear;
      });

      const installmentItems: ProjectionInstallmentItem[] = [
        // Recorded
        ...monthInstallments.map(({ transaction: t, amount }) => ({
          description: t.description,
          amount,
          currentInstallment: t.currentInstallment || 1,
          totalInstallments: t.installment?.totalInstallments || t.totalInstallments || 1,
        })),
        // Projected
        ...monthProjectedParcels.map((t) => ({
          description: t.description,
          amount: t.amount,
          currentInstallment: t.currentInstallment,
          totalInstallments: t.totalInstallments,
        })),
      ];

      const installmentsTotal =
        totalOf(monthInstallments) +
        monthProjectedParcels.reduce((sum, t) => sum + t.amount, 0);
      totalInstallmentsSum += installmentsTotal;

      // For current month: use only pending recurring (not yet charged)
      // For future months: use all recurring
      const recurringToUse = isCurrentMonth ? pendingRecurring : recurringWithLatestAmount;
      const monthIndex = projYear * 12 + normalizedMonth - 1;
      const amountOf = (r: (typeof recurringToUse)[number]) =>
        isCurrentMonth ? Math.abs(r.effectiveAmount) : futureAmountIn(r.future, monthIndex);
      // A nota só vale quando o mês usa a estimativa, e não uma cobrança já lançada.
      const noteOf = (r: (typeof recurringToUse)[number]) =>
        isCurrentMonth || r.future.scheduled.has(monthIndex) ? null : futureAmountNote(r.future.method);

      const recurringItems: ProjectionRecurringItem[] = recurringToUse.map((r) => ({
        description: r.description,
        amount: amountOf(r),
        type: r.type as "INCOME" | "EXPENSE",
        ...(noteOf(r) && { estimate: noteOf(r)! }),
      }));

      const recurringExpensesPending = roundCents(recurringToUse
        .filter((r) => r.type === "EXPENSE")
        .reduce((sum, r) => sum + amountOf(r), 0));

      const recurringIncomePending = roundCents(recurringToUse
        .filter((r) => r.type === "INCOME")
        .reduce((sum, r) => sum + amountOf(r), 0));

      // For current month: actual + pending recurring
      // For future months: just projected recurring
      const monthActualExpenses = isCurrentMonth ? actualExpenses : 0;
      const monthActualIncome = isCurrentMonth ? actualIncome : 0;

      totalActualExpensesSum += monthActualExpenses;
      totalActualIncomeSum += monthActualIncome;
      totalRecurringExpensesSum += recurringExpensesPending;
      totalRecurringIncomeSum += recurringIncomePending;

      // Total expenses = actual expenses (current month) + pending recurring expenses
      // For current month, installments are already included in actual expenses if they exist
      // For future months, we add installments separately
      let totalExpenses: number;
      let totalIncome: number;
      const dayToDayEstimate = isCurrentMonth ? 0 : dayToDay;

      if (isCurrentMonth) {
        // Actual already includes what was spent (including any installments/recurring already charged)
        // Add only pending recurring
        totalExpenses = monthActualExpenses + recurringExpensesPending;
        totalIncome = monthActualIncome + recurringIncomePending;
      } else {
        // Meses futuros: parcelas, todas as fixas e o dia a dia estimado. Renda só a que se repete.
        totalExpenses = roundCents(installmentsTotal + recurringExpensesPending + dayToDayEstimate);
        totalIncome = income.amount;
      }

      const projectedBalance = roundCents(totalIncome - totalExpenses);
      totalDayToDaySum += dayToDayEstimate;
      if (!isCurrentMonth) netEstimatedBalance += projectedBalance;

      months.push({
        month: normalizedMonth,
        year: projYear,
        monthLabel,
        isCurrentMonth,
        actualExpenses: monthActualExpenses,
        actualIncome: monthActualIncome,
        installmentsTotal,
        installmentsCount: monthInstallments.length + monthProjectedParcels.length,
        installments: installmentItems,
        recurringExpenses: recurringExpensesPending,
        recurringIncome: recurringIncomePending,
        recurringItems,
        dayToDayEstimate,
        totalExpenses,
        totalIncome,
        projectedBalance,
        isNegative: projectedBalance < 0,
      });
    }

    const response: ProjectionResponse = {
      months,
      totals: {
        totalInstallments: totalInstallmentsSum,
        totalRecurringExpenses: totalRecurringExpensesSum,
        totalRecurringIncome: totalRecurringIncomeSum,
        totalDayToDay: roundCents(totalDayToDaySum),
        netProjectedBalance: roundCents(netEstimatedBalance),
      },
      estimate: { dayToDay: history.dayToDay, income },
      installmentEnds: installmentEnds(months),
    };

    return NextResponse.json(response);
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching projection:", error);
    return NextResponse.json(
      { error: "Erro ao buscar projeção financeira" },
      { status: 500 }
    );
  }
}
