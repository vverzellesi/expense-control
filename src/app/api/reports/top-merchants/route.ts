import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { getMonthBoundaries } from "@/lib/date-utils";
import { groupByMerchant } from "@/lib/merchant-normalizer";
import { entriesBetween, perTransaction, totalOf, type SpendingEntry } from "@/lib/spending";
import { loadSpending } from "@/lib/spending-data";
import { NextRequest, NextResponse } from "next/server";

function toMerchantTransactions(entries: SpendingEntry[]) {
  return perTransaction(entries).map(({ transaction, amount, isRefund }) => ({
    id: transaction.id,
    description: transaction.description,
    amount,
    date: transaction.date,
    isRefund,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const { searchParams } = new URL(request.url);
    const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1));
    const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()));

    const [startDate, endDate] = getMonthBoundaries(year, month);
    const [prevStartDate, prevEndDate] = getMonthBoundaries(year, month - 1);

    const { expenses } = await loadSpending(ctx, prevStartDate, endDate);
    const currentExpenses = entriesBetween(expenses, startDate, endDate);
    const currentGroups = groupByMerchant(toMerchantTransactions(currentExpenses));
    const prevGroups = groupByMerchant(toMerchantTransactions(entriesBetween(expenses, prevStartDate, prevEndDate)));

    const prevMap = new Map(prevGroups.map((g) => [g.merchant, g.total]));

    const topMerchants = currentGroups.slice(0, 10).map((group) => {
      const { transactions: _txs, ...rest } = group;
      const prevTotal = prevMap.get(group.merchant) || 0;
      const change = prevTotal > 0 ? ((group.total - prevTotal) / prevTotal) * 100 : null;
      return {
        ...rest,
        previousTotal: prevTotal,
        changePercent: change !== null ? Math.round(change) : null,
      };
    });

    return NextResponse.json({
      topMerchants,
      totalMerchants: currentGroups.length,
      totalExpenses: totalOf(currentExpenses),
    });
  } catch (error) {
    return handleApiError(error, "buscar maiores gastos");
  }
}
