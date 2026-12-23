import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { calculateFinancialScore } from "@/lib/financial-score";
import { analyzeDebtPattern } from "@/lib/debt-detector";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadInstallmentPurchases } from "@/lib/installment-data";
import { loadSpending } from "@/lib/spending-data";
import { entriesBetween, totalOf } from "@/lib/spending";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const month = parseInt(
      searchParams.get("month") || String(new Date().getMonth() + 1),
      10
    );
    const year = parseInt(
      searchParams.get("year") || String(new Date().getFullYear()),
      10
    );

    const [currentMonthStart, endDate] = getMonthBoundaries(year, month);
    const [threeMonthsAgo] = getMonthBoundaries(year, month - 2);

    const [ledger, purchases, billPayments] =
      await Promise.all([
        loadSpending(ctx, threeMonthsAgo, endDate),
        loadInstallmentPurchases(ctx),
        // Bill payments for last 6 months (for debt analysis)
        prisma.billPayment.findMany({
          where: {
            userId: ctx.userId,
            billYear: { gte: year - 1, lte: year },
          },
          select: {
            billMonth: true,
            billYear: true,
            origin: true,
            totalBillAmount: true,
            amountPaid: true,
            amountCarried: true,
            paymentType: true,
          },
        }),
      ]);

    const income = totalOf(entriesBetween(ledger.incomes, currentMonthStart, endDate));
    const fixedExpensesTotal = totalOf(
      entriesBetween(ledger.expenses, currentMonthStart, endDate).filter(({ transaction }) => transaction.isFixed)
    );

    // Monthly expenses for trend (last 3 months, oldest first)
    const monthlyExpenses = [2, 1, 0].map((monthsBack) =>
      totalOf(entriesBetween(ledger.expenses, ...getMonthBoundaries(year, month - monthsBack)))
    );

    // Conta compras, e não parcelas: uma compra em 12x é um compromisso só.
    const activePurchases = purchases.filter((purchase) => purchase.isActive);
    const activeInstallments = activePurchases.length;
    const totalRemainingMonths = activePurchases.reduce((sum, purchase) => sum + purchase.remainingInstallments, 0);

    // Analyze debt pattern
    const debtAlerts = analyzeDebtPattern(billPayments, month, year);
    const debtAlertCount = debtAlerts.length;
    const hasCriticalDebt = debtAlerts.some((a) => a.severity === "critical");

    const result = calculateFinancialScore({
      income,
      fixedExpensesTotal,
      monthlyExpenses,
      activeInstallments,
      totalRemainingMonths,
      debtAlertCount,
      hasCriticalDebt,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, "financial-score");
  }
}
