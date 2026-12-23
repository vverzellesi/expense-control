import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { canViewIncomes, isInSpace, visibleTransactions } from "@/lib/space-access";
import { UNCATEGORIZED_COLOR, UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "@/lib/constants";
import { type CycleCard, getBillCycle, monthKey, projectedCycle, ruleFor } from "@/lib/card-cycle";
import { getBusinessToday } from "@/lib/date-utils";
import { isRefundTransaction } from "@/lib/spending";
import { listCards } from "@/lib/card-statements/data";

interface BillPeriod {
  label: string;
  month: number;
  year: number;
  startDate: Date;
  endDate: Date;
}

interface CarryoverInfo {
  amount: number;
  interest: number;
  fromBill: string;
  billPaymentId: string;
}

// Compatibilidade com a simulação legada por dia de corte, sem vencimento presumido.
function getBillPeriods(closingDay: number, card?: CycleCard, count = 6): BillPeriod[] {
  const periods: BillPeriod[] = [];
  const today = getBusinessToday();

  for (let i = 0; i < count; i++) {
    // Calculate the reference month (current month - i)
    const refDate = new Date(today.year, today.month - 1 - i, 1);
    const refMonth = refDate.getMonth();
    const refYear = refDate.getFullYear();

    // Bill period: from (closingDay + 1) of previous month to closingDay of current month
    const [startDate, endDate] = getBillCycle(refYear, refMonth + 1, closingDay, card);

    const monthNames = [
      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];
    const label = `${monthNames[refMonth]} ${refYear}`;

    periods.push({
      label,
      month: refMonth + 1, // 1-12 format
      year: refYear,
      startDate,
      endDate,
    });
  }

  return periods;
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();

    const searchParams = request.nextUrl.searchParams;
    const closingDay = Number(searchParams.get("closingDay") || 13);
    if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
      return NextResponse.json({ error: "Dia de fechamento inválido." }, { status: 400 });
    }
    const origins = await listCards(ctx);
    const origin = searchParams.get("origin") || origins[0]?.name;
    if (origin && !origins.some(card => card.name === origin)) {
      return NextResponse.json({ error: "Cartão indisponível." }, { status: 404 });
    }
    if (!origin) return NextResponse.json({ closingDay, bills: [], origins });
    const shared = isInSpace(ctx);

    // Get bill periods (last 6 months)
    const selected = origins.find(card => card.name === origin);
    const card = selected?.cycleHistory ? selected : undefined;
    const periods = getBillPeriods(closingDay, card);

    // Pagamento e saldo rolado não são compras da fatura: o saldo entra em carryover.
    const recordedPayments = shared ? [] : await prisma.billPayment.findMany({
      where: { userId: ctx.userId, origin },
      select: { entryTransactionId: true, carryoverTransactionId: true, linkedTransactionId: true },
    });
    const paymentTransactionIds = new Set(
      recordedPayments.flatMap((p) => [p.entryTransactionId, p.carryoverTransactionId, p.linkedTransactionId])
    );

    // Fetch transactions for each period
    const bills = await Promise.all(
      periods.map(async (period) => {
        const where: Record<string, unknown> = {
          ...visibleTransactions(ctx),
          ...(!shared && { spaceId: null }),
          origin,
          date: {
            gte: period.startDate,
            lte: period.endDate,
          },
          deletedAt: null,
          type: canViewIncomes(ctx) ? { in: ["EXPENSE", "INCOME"] } : "EXPENSE",
          investmentTransaction: null,
        };

        const periodTransactions = await prisma.transaction.findMany({
          where,
          include: {
            category: true,
            pluggyLinks: shared ? false : { select: { creditKind: true } },
          },
          orderBy: {
            date: "desc",
          },
        });
        const transactions = periodTransactions
          .map((t) => ({ ...t, billed: isRefundTransaction(t) ? -Math.abs(t.amount) : Math.abs(t.amount) }))
          .filter((t) => (t.type === "EXPENSE" || t.billed < 0) && !paymentTransactionIds.has(t.id));

        // Calculate transaction total (only period transactions)
        const transactionTotal = transactions.reduce(
          (sum, t) => sum + t.billed,
          0
        );

        // Look for carryover from previous month's bill payment
        // Calculate previous month (handle January -> December of previous year)
        const prevMonth = period.month === 1 ? 12 : period.month - 1;
        const prevYear = period.month === 1 ? period.year - 1 : period.year;

        // Query for partial bill payments from the previous month
        const carryoverQuery: Record<string, unknown> = {
          userId: ctx.userId,
          billMonth: prevMonth,
          billYear: prevYear,
          paymentType: "PARTIAL",
          amountCarried: { gt: 0 },
        };

        const carryoverPayment = shared ? null : await prisma.billPayment.findFirst({
          where: { ...carryoverQuery, origin },
        });

        // Build carryover info if found
        let carryover: CarryoverInfo | null = null;
        let carryoverAmount = 0;
        let interestAmount = 0;

        if (carryoverPayment) {
          carryoverAmount = carryoverPayment.amountCarried;
          interestAmount = carryoverPayment.interestAmount || 0;

          const monthNames = [
            "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
            "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
          ];

          carryover = {
            amount: carryoverAmount,
            interest: interestAmount,
            fromBill: `${monthNames[prevMonth - 1]}/${prevYear}`,
            billPaymentId: carryoverPayment.id,
          };
        }

        // Total includes transaction total + carryover + interest
        const total = transactionTotal + carryoverAmount + interestAmount;

        // Group by category
        const categoryTotals: Record<
          string,
          { name: string; color: string; total: number; count: number }
        > = {};

        for (const t of transactions) {
          const catId = t.categoryId || UNCATEGORIZED_ID;
          const catName = t.category?.name || UNCATEGORIZED_NAME;
          const catColor = t.category?.color || UNCATEGORIZED_COLOR;

          if (!categoryTotals[catId]) {
            categoryTotals[catId] = {
              name: catName,
              color: catColor,
              total: 0,
              count: 0,
            };
          }
          categoryTotals[catId].total += t.billed;
          categoryTotals[catId].count++;
        }

        const categories = Object.entries(categoryTotals)
          .map(([id, data]) => ({
            id,
            ...data,
            percentage: total > 0 ? (data.total / total) * 100 : 0,
          }))
          .sort((a, b) => b.total - a.total);

        return {
          label: period.label,
          month: period.month,
          year: period.year,
          startDate: period.startDate.toISOString(),
          endDate: period.endDate.toISOString(),
          dueDate: card ? projectedCycle(card, monthKey(period.year, period.month))?.dueDate ?? null : null,
          total,
          transactionTotal,
          carryover,
          transactionCount: transactions.length,
          categories,
          transactions: transactions.map((t) => ({
            id: t.id,
            description: t.description,
            amount: t.amount,
            date: t.date.toISOString(),
            origin: t.origin,
            categoryId: t.categoryId,
            categoryName: t.category?.name || UNCATEGORIZED_NAME,
            categoryColor: t.category?.color || UNCATEGORIZED_COLOR,
            isInstallment: t.isInstallment,
            currentInstallment: t.currentInstallment,
          })),
        };
      })
    );

    // Calculate comparison with previous bill
    const billsWithComparison = bills.map((bill, index) => {
      const previousBill = bills[index + 1];
      const changePercentage = previousBill?.total
        ? ((bill.total - previousBill.total) / previousBill.total) * 100
        : null;

      return {
        ...bill,
        previousTotal: previousBill?.total || null,
        changePercentage,
      };
    });

    return NextResponse.json({
      closingDay: card ? ruleFor(card, monthKey(periods[0].year, periods[0].month)).billingCycleDay ?? closingDay : closingDay,
      bills: billsWithComparison,
      origins,
    });
  } catch (error) {
    return handleApiError(error, "buscar faturas");
  }
}
