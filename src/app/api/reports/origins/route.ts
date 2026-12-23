import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import { countPurchases, groupEntries, totalOf } from "@/lib/spending";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1), 10);
    const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()), 10);

    const { expenses } = await loadSpending(ctx, ...getMonthBoundaries(year, month));
    const totalExpense = totalOf(expenses);

    const origins = Array.from(groupEntries(expenses, ({ transaction }) => transaction.origin || "Sem origem"))
      .map(([origin, entries]) => {
        const originTotal = totalOf(entries);
        const transactionCount = countPurchases(entries);
        return {
          origin,
          totalExpense: originTotal,
          transactionCount,
          averageExpense: transactionCount > 0 ? originTotal / transactionCount : 0,
          percentage: totalExpense > 0 ? (originTotal / totalExpense) * 100 : 0,
        };
      })
      .sort((a, b) => b.totalExpense - a.totalExpense);

    return NextResponse.json({
      origins,
      totalExpense,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching origins data:", error);
    return NextResponse.json(
      { error: "Erro ao buscar dados por origem" },
      { status: 500 }
    );
  }
}
