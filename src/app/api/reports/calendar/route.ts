import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import { countPurchases, groupEntries, perTransaction, totalOf } from "@/lib/spending";
import { toLocalDateString } from "@/lib/utils";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1), 10);
    const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()), 10);

    const [monthStart, monthEnd] = getMonthBoundaries(year, month);
    const daysInMonth = monthEnd.getDate();

    const { expenses } = await loadSpending(ctx, monthStart, monthEnd);
    const expensesByDay = groupEntries(expenses, ({ transaction }) => String(transaction.date.getDate()));

    // Build days array for ALL days in the month
    let maxExpense = 0;
    const days = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(year, month - 1, d);
      const dayExpenses = expensesByDay.get(String(d)) ?? [];
      const totalExpense = totalOf(dayExpenses);

      if (totalExpense > maxExpense) {
        maxExpense = totalExpense;
      }

      days.push({
        date: toLocalDateString(dateObj),
        dayOfMonth: d,
        dayOfWeek: dateObj.getDay(),
        totalExpense,
        transactionCount: countPurchases(dayExpenses),
        // Estorno aparece com valor negativo.
        transactions: perTransaction(dayExpenses).map(({ transaction, amount }) => ({
          description: transaction.description,
          amount,
        })),
      });
    }

    // Compute summary
    const daysWithExpenses = days.filter((d) => d.totalExpense > 0);
    const totalExpenseSum = days.reduce((sum, d) => sum + d.totalExpense, 0);

    let highestDay = { date: "", total: 0 };
    let lowestDay = { date: "", total: Infinity };

    for (const d of daysWithExpenses) {
      if (d.totalExpense > highestDay.total) {
        highestDay = { date: d.date, total: d.totalExpense };
      }
      if (d.totalExpense < lowestDay.total) {
        lowestDay = { date: d.date, total: d.totalExpense };
      }
    }

    if (daysWithExpenses.length === 0) {
      lowestDay = { date: "", total: 0 };
    }

    const zeroDays = days.filter((d) => d.totalExpense === 0).length;
    const averageDaily = daysInMonth > 0 ? totalExpenseSum / daysInMonth : 0;

    return NextResponse.json({
      days,
      summary: {
        highestDay,
        lowestDay,
        averageDaily,
        zeroDays,
      },
      maxExpense,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching calendar data:", error);
    return NextResponse.json(
      { error: "Erro ao buscar dados do calendário" },
      { status: 500 }
    );
  }
}
