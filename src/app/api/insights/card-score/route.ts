import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { seesOnlyOwn } from "@/lib/space-access";
import { calculateCardScore } from "@/lib/card-score";
import { getMonthBoundaries } from "@/lib/date-utils";
import { billPaymentOwner, loadSpending } from "@/lib/spending-data";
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

    // Get all credit card origins for this user/space
    const origins = await prisma.origin.findMany({
      where: {
        ...ctx.ownerFilter,
        type: "CREDIT_CARD",
      },
    });

    if (origins.length === 0) {
      return NextResponse.json({ scores: [] });
    }

    const originNames = origins.map((o) => o.name);

    const [startDate, endDate] = getMonthBoundaries(year, month);
    const [prevStart, prevEnd] = getMonthBoundaries(year, month - 1);

    const [{ expenses }, billPayments] = await Promise.all([
      loadSpending(ctx, prevStart, endDate, { origins: originNames }),
      prisma.billPayment.findMany({
        where: { ...(seesOnlyOwn(ctx) ? { userId: ctx.userId } : billPaymentOwner(ctx)), origin: { in: originNames } },
        select: {
          billMonth: true,
          billYear: true,
          origin: true,
          paymentType: true,
          amountCarried: true,
          totalBillAmount: true,
        },
      }),
    ]);

    // Group data by origin
    const scores = origins.map((origin) => {
      const cardExpenses = expenses.filter(({ transaction }) => transaction.origin === origin.name);
      const currentExpenses = entriesBetween(cardExpenses, startDate, endDate);
      const originBills = billPayments.filter(
        (bp) => bp.origin === origin.name
      );

      const currentMonthTotal = totalOf(currentExpenses);
      const installmentTotal = totalOf(currentExpenses.filter(({ transaction }) => transaction.isInstallment));
      const previousMonthTotal = totalOf(entriesBetween(cardExpenses, prevStart, prevEnd));

      return calculateCardScore(
        {
          origin: origin.name,
          creditLimit: origin.creditLimit,
          currentMonthTotal,
          installmentTotal,
          billPayments: originBills,
          previousMonthTotal,
        },
        month,
        year
      );
    });

    return NextResponse.json({ scores });
  } catch (error) {
    return handleApiError(error, "card-score");
  }
}
