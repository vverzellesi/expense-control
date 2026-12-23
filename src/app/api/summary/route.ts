import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { canViewBudgets, canViewIncomes, visibleTransactions } from "@/lib/space-access";
import { addMonthsClamped, endOfBusinessToday, getBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import {
  billEvidenceOf,
  categoryOf,
  countPurchases,
  entriesBetween,
  refundsOf,
  segmentsOf,
  totalOf,
  totalsByCategory,
  type SpendingEntry,
} from "@/lib/spending";

// Helper to get Monday of a given week
function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust for Sunday
  return new Date(d.setDate(diff));
}

// Helper to calculate weekly breakdown for the month
interface WeekDataInternal {
  weekNumber: number;
  startDate: Date;
  endDate: Date;
  total: number;
  count: number;
  categories: Record<string, { name: string; color: string; total: number }>;
}

function calculateWeeklyBreakdown(expenses: SpendingEntry[], monthStart: Date, monthEnd: Date) {
  // Get all weeks that overlap with this month
  const weeks: WeekDataInternal[] = [];
  let weekNumber = 1;
  let currentDate = new Date(monthStart);

  while (currentDate <= monthEnd) {
    // Find the start of the week (Sunday or first day of month)
    const weekStart = new Date(currentDate);
    if (weekStart < monthStart) {
      weekStart.setTime(monthStart.getTime());
    }
    weekStart.setHours(0, 0, 0, 0);

    // Find the end of the week (Saturday or last day of month)
    const weekEnd = new Date(currentDate);
    // Move to Saturday (day 6)
    const daysUntilSaturday = 6 - weekEnd.getDay();
    weekEnd.setDate(weekEnd.getDate() + daysUntilSaturday);
    weekEnd.setHours(23, 59, 59, 999);

    // Cap at month end
    if (weekEnd > monthEnd) {
      weekEnd.setTime(monthEnd.getTime());
      weekEnd.setHours(23, 59, 59, 999);
    }

    weeks.push({
      weekNumber,
      startDate: new Date(weekStart),
      endDate: new Date(weekEnd),
      total: 0,
      count: 0,
      categories: {},
    });

    // Move to next week (Sunday)
    currentDate = new Date(weekEnd);
    currentDate.setDate(currentDate.getDate() + 1);
    currentDate.setHours(0, 0, 0, 0);
    weekNumber++;
  }

  // Distribute expenses into weeks
  for (const entry of expenses) {
    const tDate = new Date(entry.transaction.date);
    tDate.setHours(12, 0, 0, 0); // Normalize to midday to avoid timezone issues

    for (const week of weeks) {
      if (tDate >= week.startDate && tDate <= week.endDate) {
        week.total += entry.amount;
        if (!entry.isRefund) week.count++;

        const { categoryId, categoryName, categoryColor } = categoryOf(entry.transaction);
        week.categories[categoryId] ??= { name: categoryName, color: categoryColor, total: 0 };
        week.categories[categoryId].total += entry.amount;
        break;
      }
    }
  }

  // Format weeks for response
  const formattedWeeks = weeks.map((week) => {
    const daysDiff =
      Math.ceil(
        (week.endDate.getTime() - week.startDate.getTime()) / (1000 * 60 * 60 * 24)
      ) + 1;

    return {
      weekNumber: week.weekNumber,
      startDate: week.startDate.toISOString(),
      endDate: week.endDate.toISOString(),
      total: week.total,
      count: week.count,
      dailyAverage: daysDiff > 0 ? week.total / daysDiff : 0,
      categories: Object.entries(week.categories)
        .map(([categoryId, data]) => ({
          categoryId,
          categoryName: data.name,
          categoryColor: data.color,
          total: data.total,
        }))
        .sort((a, b) => b.total - a.total),
    };
  });

  // Find highest and lowest spending weeks
  const weeksWithSpending = formattedWeeks.filter((w) => w.total > 0);
  let highestWeek = 1;
  let lowestWeek = 1;
  let maxTotal = 0;
  let minTotal = Infinity;

  for (const week of weeksWithSpending) {
    if (week.total > maxTotal) {
      maxTotal = week.total;
      highestWeek = week.weekNumber;
    }
    if (week.total < minTotal) {
      minTotal = week.total;
      lowestWeek = week.weekNumber;
    }
  }

  const totalSpending = formattedWeeks.reduce((sum, w) => sum + w.total, 0);
  const averagePerWeek = formattedWeeks.length > 0 ? totalSpending / formattedWeeks.length : 0;

  return {
    weeks: formattedWeeks,
    highestWeek,
    lowestWeek,
    averagePerWeek,
  };
}

function percentChange(current: number, previous: number): number | null {
  return previous !== 0 ? ((current - previous) / Math.abs(previous)) * 100 : null;
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const month = searchParams.get("month");
    const year = searchParams.get("year");

    const businessToday = getBusinessToday();
    const targetMonth = month ? parseInt(month) : businessToday.month;
    const targetYear = year ? parseInt(year) : businessToday.year;

    const [startDate, endDate] = getMonthBoundaries(targetYear, targetMonth);

    // Check if viewing a past month (for auto-recording savings history)
    const isCurrentMonth = targetMonth === businessToday.month && targetYear === businessToday.year;
    const isPastMonth =
      targetYear < businessToday.year || (targetYear === businessToday.year && targetMonth < businessToday.month);

    // Calculate date ranges for consolidated query
    const sixMonthsAgo = new Date(targetYear, targetMonth - 6, 1);
    const futureDate = getMonthBoundaries(targetYear, targetMonth + 3)[1]; // For installments (next 3 months)

    const [prevMonthStart, prevMonthEnd] = getMonthBoundaries(targetYear, targetMonth - 1);

    // Weekly boundaries for current month
    const endOfToday = endOfBusinessToday();
    const currentWeekStart = getMondayOfWeek(endOfToday);
    currentWeekStart.setHours(0, 0, 0, 0);
    const prevWeekStart = new Date(currentWeekStart);
    prevWeekStart.setDate(prevWeekStart.getDate() - 7);
    const prevWeekEnd = new Date(currentWeekStart);
    prevWeekEnd.setDate(prevWeekEnd.getDate() - 1);
    prevWeekEnd.setHours(23, 59, 59, 999);

    // ===========================================
    // OPTIMIZED: Run all queries in parallel
    // ===========================================
    const [
      // Query 1: Gasto e renda de 6 meses (mês atual, anterior e histórico)
      ledger,
      // Query 2: Active budgets
      budgets,
      // Query 3: Fixed expenses (distinct by description)
      fixedExpenses,
      // Query 4: Future installment transactions (for upcoming installments)
      futureInstallments,
      // Query 5: Standalone installments for projection
      standaloneInstallments,
      // Query 6: Savings goal setting
      savingsGoalSetting,
    ] = await Promise.all([
      // Query 1: as regras de gasto ficam em src/lib/spending.ts.
      loadSpending(ctx, sixMonthsAgo, endDate),

      // Query 2: budgets ativos com só nome/cor da categoria.
      canViewBudgets(ctx)
        ? prisma.budget.findMany({
            where: { ...ctx.ownerFilter, isActive: true },
            select: {
              categoryId: true,
              amount: true,
              category: { select: { name: true, color: true } },
            },
          })
        : [],

      // Query 3: despesas fixas distintas — campos usados pelo dashboard.
      prisma.transaction.findMany({
        where: {
          ...visibleTransactions(ctx),
          isFixed: true,
          type: "EXPENSE",
          deletedAt: null,
          investmentTransaction: null,
        },
        select: {
          id: true,
          description: true,
          amount: true,
          category: { select: { color: true } },
        },
        distinct: ["description"],
      }),

      // Query 4: parcelas agrupadas futuras (próximos 3 meses).
      prisma.transaction.findMany({
        where: {
          ...visibleTransactions(ctx),
          isInstallment: true,
          installmentId: { not: null },
          date: {
            gt: endDate,
            lte: futureDate,
          },
          deletedAt: null,
        },
        select: {
          id: true,
          date: true,
          description: true,
          amount: true,
          currentInstallment: true,
          totalInstallments: true,
          category: { select: { color: true } },
        },
        orderBy: {
          date: "asc",
        },
      }),

      // Query 5: parcelas standalone (sem agrupamento) — base pra projeção.
      prisma.transaction.findMany({
        where: {
          ...visibleTransactions(ctx),
          isInstallment: true,
          installmentId: null,
          totalInstallments: { not: null },
          currentInstallment: { not: null },
          deletedAt: null,
        },
        select: {
          id: true,
          date: true,
          description: true,
          amount: true,
          currentInstallment: true,
          totalInstallments: true,
        },
      }),

      // Query 6: Savings goal setting
      prisma.settings.findUnique({
        where: { key_userId: { key: "savingsGoal", userId: ctx.userId } },
      }),
    ]);

    // ===========================================
    // DERIVE DATA FROM CONSOLIDATED QUERIES
    // ===========================================

    const expenses = entriesBetween(ledger.expenses, startDate, endDate);
    const incomes = entriesBetween(ledger.incomes, startDate, endDate);
    const prevExpenses = entriesBetween(ledger.expenses, prevMonthStart, prevMonthEnd);
    const prevIncomes = entriesBetween(ledger.incomes, prevMonthStart, prevMonthEnd);

    const income = totalOf(incomes);
    const expense = totalOf(expenses);
    const prevIncome = totalOf(prevIncomes);
    const prevExpense = totalOf(prevExpenses);

    // Somas independentes, mantidas para a barra atual do dashboard: uma parcela fixa
    // conta nas duas. A divisão sem sobreposição é expenseBreakdown.
    const fixedExpensesTotal = totalOf(expenses.filter(({ transaction }) => transaction.isFixed));
    const installmentsTotal = totalOf(expenses.filter(({ transaction }) => transaction.isInstallment));

    // Calculate comparison percentages
    const prevBalance = prevIncome - prevExpense;
    const balance = income - expense;
    const incomeChange = percentChange(income, prevIncome) ?? 0;
    const expenseChange = percentChange(expense, prevExpense) ?? 0;
    const balanceChange = percentChange(balance, prevBalance) ?? 0;

    // Mês corrente ainda aberto: compara com o mês anterior só até o mesmo dia.
    let monthToDate = null;
    if (isCurrentMonth) {
      const previousDay = Math.min(businessToday.day, prevMonthEnd.getDate());
      const previousCutoff = new Date(prevMonthStart.getFullYear(), prevMonthStart.getMonth(), previousDay, 23, 59, 59, 999);
      const compare = (current: number, previous: number) => ({
        current,
        previous,
        change: percentChange(current, previous),
      });
      monthToDate = {
        day: businessToday.day,
        previousDay,
        income: compare(
          totalOf(entriesBetween(incomes, startDate, endOfToday)),
          totalOf(entriesBetween(prevIncomes, prevMonthStart, previousCutoff))
        ),
        expense: compare(
          totalOf(entriesBetween(expenses, startDate, endOfToday)),
          totalOf(entriesBetween(prevExpenses, prevMonthStart, previousCutoff))
        ),
      };
    }

    const categoryTotals = totalsByCategory(expenses);
    const spentByCategory = new Map(categoryTotals.map((category) => [category.categoryId, category.total]));
    const prevSpentByCategory = new Map(
      totalsByCategory(prevExpenses).map((category) => [category.categoryId, category.total])
    );

    // Get category breakdown with previous month comparison
    const categoryBreakdown = categoryTotals.map((category) => {
      const prevTotal = prevSpentByCategory.get(category.categoryId) || null;
      return {
        ...category,
        percentage: expense > 0 ? (category.total / expense) * 100 : 0,
        previousTotal: prevTotal,
        changePercentage: prevTotal ? percentChange(category.total, prevTotal) : null,
      };
    });

    // ===========================================
    // DERIVE MONTHLY DATA FROM 6-MONTH QUERY
    // ===========================================
    const monthlyData = [];
    for (let i = 5; i >= 0; i--) {
      const [monthStart, monthEnd] = getMonthBoundaries(targetYear, targetMonth - i);
      const { hasAdjustment, hasUndetailedBills } = billEvidenceOf(ledger.billEvents, monthStart, monthEnd);

      monthlyData.push({
        month: monthStart.toLocaleDateString("pt-BR", { month: "short" }),
        year: monthStart.getFullYear(),
        income: totalOf(entriesBetween(ledger.incomes, monthStart, monthEnd)),
        expense: totalOf(entriesBetween(ledger.expenses, monthStart, monthEnd)),
        hasAdjustment,
        hasUndetailedBills,
      });
    }

    // ===========================================
    // WEEKLY SUMMARY (derived from existing data when possible)
    // ===========================================
    let weeklySummary = null;
    if (isCurrentMonth) {
      // End of current week (Sunday)
      const currentWeekEnd = new Date(currentWeekStart);
      currentWeekEnd.setDate(currentWeekEnd.getDate() + 6);
      currentWeekEnd.setHours(23, 59, 59, 999);

      // A semana pode começar no mês anterior, por isso filtra o histórico inteiro.
      const currentWeekExpenses = entriesBetween(ledger.expenses, currentWeekStart, currentWeekEnd);
      const currentWeekTotal = totalOf(currentWeekExpenses);
      const prevWeekExpenses = entriesBetween(ledger.expenses, prevWeekStart, prevWeekEnd);
      const prevWeekTotal = totalOf(prevWeekExpenses);

      const weekChangePercentage = prevWeekTotal > 0
        ? ((currentWeekTotal - prevWeekTotal) / prevWeekTotal) * 100
        : null;

      weeklySummary = {
        currentWeek: {
          total: currentWeekTotal,
          count: countPurchases(currentWeekExpenses),
          startDate: currentWeekStart.toISOString(),
          endDate: currentWeekEnd.toISOString(),
        },
        previousWeek: {
          total: prevWeekTotal,
          count: countPurchases(prevWeekExpenses),
        },
        changePercentage: weekChangePercentage,
      };
    }

    // Weekly Breakdown: gastos por semana do mês
    const weeklyBreakdown = calculateWeeklyBreakdown(expenses, startDate, endDate);

    // ===========================================
    // SAVINGS GOAL
    // ===========================================
    // Sem ver a renda não há como calcular a economia do mês.
    const savingsGoal = savingsGoalSetting && canViewIncomes(ctx) ? parseFloat(savingsGoalSetting.value) : null;
    const currentSavings = income - expense;
    const savingsPercentage = savingsGoal && savingsGoal > 0
      ? (currentSavings / savingsGoal) * 100
      : null;

    // Feature 15: Auto-record savings history for past months
    if (isPastMonth && savingsGoal && savingsGoal > 0) {
      try {
        await prisma.savingsHistory.upsert({
          where: {
            month_year_userId: {
              month: targetMonth,
              year: targetYear,
              userId: ctx.userId,
            },
          },
          update: {
            goal: savingsGoal,
            actual: currentSavings,
            isAchieved: currentSavings >= savingsGoal,
            percentage: (currentSavings / savingsGoal) * 100,
          },
          create: {
            userId: ctx.userId,
            month: targetMonth,
            year: targetYear,
            goal: savingsGoal,
            actual: currentSavings,
            isAchieved: currentSavings >= savingsGoal,
            percentage: (currentSavings / savingsGoal) * 100,
          },
        });
      } catch (e) {
        // Silently ignore errors - this is a best-effort feature
        console.error("Error auto-recording savings history:", e);
      }
    }

    // ===========================================
    // BUDGET ALERTS (using already-fetched budgets)
    // ===========================================
    const allBudgets = budgets
      .map((budget) => {
        const spent = spentByCategory.get(budget.categoryId) ?? 0;
        const percentage = budget.amount > 0 ? (spent / budget.amount) * 100 : 0;
        return {
          categoryId: budget.categoryId,
          categoryName: budget.category.name,
          categoryColor: budget.category.color,
          budgetAmount: budget.amount,
          spent,
          percentage,
          isOver: spent > budget.amount,
        };
      })
      .sort((a, b) => b.percentage - a.percentage);

    const budgetAlerts = allBudgets.filter((budget) => budget.percentage >= 80);

    // ===========================================
    // UPCOMING INSTALLMENTS (project from standalone)
    // ===========================================
    const projectedInstallments: typeof futureInstallments = [];
    for (const t of standaloneInstallments) {
      if (!t.currentInstallment || !t.totalInstallments) continue;

      const remainingInstallments = t.totalInstallments - t.currentInstallment;
      const transactionDate = new Date(t.date);

      for (let i = 1; i <= remainingInstallments; i++) {
        const futureInstallmentDate = addMonthsClamped(transactionDate, i);

        // Only include if within the date range (after current month, before futureDate)
        if (futureInstallmentDate > endDate && futureInstallmentDate <= futureDate) {
          projectedInstallments.push({
            id: `${t.id}-projected-${i}`,
            date: futureInstallmentDate,
            description: `${t.description} (${t.currentInstallment + i}/${t.totalInstallments})`,
            amount: t.amount,
            currentInstallment: t.currentInstallment + i,
            totalInstallments: t.totalInstallments,
            category: null,
          });
        }
      }
    }

    // Combine and sort all upcoming installments
    const upcomingInstallments = [...futureInstallments, ...projectedInstallments]
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    return NextResponse.json({
      summary: {
        income,
        expense,
        balance,
      },
      comparison: {
        incomeChange,
        expenseChange,
        balanceChange,
        previousMonth: {
          income: prevIncome,
          expense: prevExpense,
          balance: prevBalance,
        },
        monthToDate,
      },
      expenseBreakdown: { ...segmentsOf(expenses), previousMonth: segmentsOf(prevExpenses) },
      refunds: refundsOf(expenses),
      billEvidence: billEvidenceOf(ledger.billEvents, startDate, endDate),
      savingsGoal: savingsGoal
        ? {
            goal: savingsGoal,
            current: currentSavings,
            percentage: savingsPercentage,
            isAchieved: currentSavings >= savingsGoal,
          }
        : null,
      categoryBreakdown,
      monthlyData,
      budgetAlerts,
      allBudgets,
      fixedExpenses,
      fixedExpensesTotal,
      installmentsTotal,
      upcomingInstallments,
      weeklySummary,
      weeklyBreakdown,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching summary:", error);
    return NextResponse.json(
      { error: "Erro ao buscar resumo" },
      { status: 500 }
    );
  }
}
