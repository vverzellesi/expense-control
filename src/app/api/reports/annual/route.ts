import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { MONTH_LABELS } from "@/lib/constants";
import { getMonthBoundaries, getYearBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import { billEvidenceOf, entriesBetween, totalOf } from "@/lib/spending";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const yearParam = searchParams.get("year");
    const year = yearParam ? parseInt(yearParam, 10) : new Date().getFullYear();

    const ledger = await loadSpending(ctx, getYearBoundaries(year - 1)[0], getYearBoundaries(year)[1]);

    const monthTotals = (targetYear: number, month: number) => {
      const [start, end] = getMonthBoundaries(targetYear, month);
      return {
        income: totalOf(entriesBetween(ledger.incomes, start, end)),
        expense: totalOf(entriesBetween(ledger.expenses, start, end)),
        evidence: billEvidenceOf(ledger.billEvents, start, end),
      };
    };

    // Build months array
    const months = [];
    let totalIncome = 0;
    let totalExpense = 0;
    let totalPrevIncome = 0;
    let totalPrevExpense = 0;

    for (let m = 1; m <= 12; m++) {
      const curr = monthTotals(year, m);
      const prev = monthTotals(year - 1, m);

      const incomeChange = prev.income > 0
        ? ((curr.income - prev.income) / prev.income) * 100
        : 0;
      const expenseChange = prev.expense > 0
        ? ((curr.expense - prev.expense) / prev.expense) * 100
        : 0;

      months.push({
        month: m,
        monthLabel: MONTH_LABELS[m - 1],
        income: curr.income,
        expense: curr.expense,
        prevIncome: prev.income,
        prevExpense: prev.expense,
        incomeChange,
        expenseChange,
        prevHasAdjustment: prev.evidence.hasAdjustment,
        prevHasUndetailedBills: prev.evidence.hasUndetailedBills,
        hasAdjustment: curr.evidence.hasAdjustment,
        hasUndetailedBills: curr.evidence.hasUndetailedBills,
      });

      totalIncome += curr.income;
      totalExpense += curr.expense;
      totalPrevIncome += prev.income;
      totalPrevExpense += prev.expense;
    }

    return NextResponse.json({
      months,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        prevIncome: totalPrevIncome,
        prevExpense: totalPrevExpense,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching annual data:", error);
    return NextResponse.json(
      { error: "Erro ao buscar dados anuais" },
      { status: 500 }
    );
  }
}
