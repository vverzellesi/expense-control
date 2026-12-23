import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { canViewInvestments } from "@/lib/space-access";
import { MONTH_LABELS } from "@/lib/constants";
import { getMonthBoundaries, getYearBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import { entriesBetween, totalOf } from "@/lib/spending";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const year = parseInt(
      searchParams.get("year") || String(new Date().getFullYear()),
      10
    );

    const canSeeInvestments = canViewInvestments(ctx);

    // Query transactions, investment snapshots, and current investment totals in parallel
    const [ledger, snapshots, investmentAggregate] = await Promise.all([
      loadSpending(ctx, ...getYearBoundaries(year)),
      canSeeInvestments
        ? prisma.investmentSnapshot.findMany({
            where: {
              userId: ctx.userId,
              year,
            },
            select: { month: true, totalValue: true },
          })
        : [],
      canSeeInvestments
        ? prisma.investment.aggregate({
            where: { ...ctx.ownerFilter },
            _sum: { currentValue: true, totalInvested: true },
          })
        : null,
    ]);

    // Build a map of month -> snapshot totalValue
    const snapshotMap = new Map<number, number>();
    for (const snap of snapshots) {
      snapshotMap.set(snap.month, snap.totalValue);
    }

    const currentMonth = new Date().getMonth(); // 0-based
    const isCurrentYear = year === new Date().getFullYear();
    const currentInvestmentValue =
      investmentAggregate?._sum.currentValue || 0;

    let cumulativeCash = 0;
    const months = MONTH_LABELS.map((monthLabel, i) => {
      const [monthStart, monthEnd] = getMonthBoundaries(year, i + 1);
      const income = totalOf(entriesBetween(ledger.incomes, monthStart, monthEnd));
      const expense = totalOf(entriesBetween(ledger.expenses, monthStart, monthEnd));
      const cashDelta = income - expense;
      cumulativeCash += cashDelta;

      // For the current month of the current year, use live aggregate;
      // otherwise use the snapshot (or 0)
      const investmentValue =
        isCurrentYear && i === currentMonth
          ? currentInvestmentValue
          : snapshotMap.get(i + 1) || 0;

      const netWorth = cumulativeCash + investmentValue;

      return {
        monthLabel,
        income,
        expense,
        cashDelta,
        cumulativeCash,
        investmentValue,
        netWorth,
      };
    });

    // Determine the "last relevant month" index for the current summary
    const lastMonthIndex = isCurrentYear
      ? currentMonth
      : 11;
    const current = months[lastMonthIndex];
    const prevMonth = lastMonthIndex > 0 ? months[lastMonthIndex - 1] : null;

    return NextResponse.json({
      months,
      current: {
        netWorth: current.netWorth,
        cashBalance: current.cumulativeCash,
        investmentValue: current.investmentValue,
        monthlyChange: prevMonth
          ? current.netWorth - prevMonth.netWorth
          : current.netWorth,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching net worth data:", error);
    return NextResponse.json(
      { error: "Erro ao buscar dados de patrimônio" },
      { status: 500 }
    );
  }
}
