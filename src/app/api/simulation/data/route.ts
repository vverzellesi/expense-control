import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { visibleRecurring, visibleTransactions } from "@/lib/space-access";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadProjectedParcels } from "@/lib/installment-data";
import { withoutDetailedBills } from "@/lib/recurring-bills-data";
import { loadSpending } from "@/lib/spending-data";
import { entriesBetween, totalOf } from "@/lib/spending";

const MONTH_LABELS = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

export async function GET() {
  try {
    const ctx = await getAuthContext();
    const now = new Date();

    // 1. Average income from last 3 months (only months with income)
    const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const [startOfCurrentMonth, currentMonthEnd] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 1);
    const [, endDate] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 12);
    const ledger = await loadSpending(ctx, threeMonthsAgo, endDate);

    const incomeByMonth = new Map<string, number>();
    for (const { transaction, amount } of entriesBetween(ledger.incomes, threeMonthsAgo, currentMonthEnd)) {
      const key = `${transaction.date.getFullYear()}-${transaction.date.getMonth()}`;
      incomeByMonth.set(key, (incomeByMonth.get(key) || 0) + amount);
    }
    const monthlyIncomes = Array.from(incomeByMonth.values());
    const averageIncome =
      monthlyIncomes.length > 0
        ? monthlyIncomes.reduce((sum, v) => sum + v, 0) / monthlyIncomes.length
        : 0;

    // 2. Active recurring expenses with effective amounts
    const activeRecurring = await withoutDetailedBills(
      ctx,
      await prisma.recurringExpense.findMany({ where: { ...visibleRecurring(ctx), isActive: true } })
    );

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

    const recurringWithLatestAmount = activeRecurring.map((recurring) => ({
      ...recurring,
      effectiveAmount:
        latestAmountByRecurring.get(recurring.id) ?? recurring.defaultAmount,
    }));

    // 3. Parcelas dos próximos 12 meses: as gravadas e as avulsas ainda não gravadas
    const recordedInstallments = entriesBetween(ledger.expenses, startOfCurrentMonth, endDate).filter(
      ({ transaction, isRefund }) => transaction.isInstallment && !isRefund
    );
    const projectedParcels = await loadProjectedParcels(ctx, startOfCurrentMonth, endDate);

    // 4. Build 12-month baseline
    const months = [];
    for (let i = 0; i < 12; i++) {
      const projMonth = now.getMonth() + i;
      const projYear = now.getFullYear() + Math.floor(projMonth / 12);
      const normalizedMonth = (projMonth % 12) + 1;
      const label = `${MONTH_LABELS[normalizedMonth - 1]}/${String(projYear).slice(-2)}`;

      const monthInstallments = recordedInstallments.filter(({ transaction }) => {
        const d = transaction.date;
        return d.getMonth() + 1 === normalizedMonth && d.getFullYear() === projYear;
      });
      const monthProjected = projectedParcels.filter((t) => {
        return t.date.getMonth() + 1 === normalizedMonth && t.date.getFullYear() === projYear;
      });
      const installmentsTotal =
        totalOf(monthInstallments) +
        monthProjected.reduce((sum, t) => sum + t.amount, 0);

      const recurringExpensesTotal = recurringWithLatestAmount
        .filter((r) => r.type === "EXPENSE")
        .reduce((sum, r) => sum + Math.abs(r.effectiveAmount), 0);

      months.push({
        month: normalizedMonth,
        year: projYear,
        label,
        currentExpenses: recurringExpensesTotal + installmentsTotal,
        recurringExpenses: recurringExpensesTotal,
        installmentsTotal,
      });
    }

    return NextResponse.json({ averageIncome, months });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching simulation data:", error);
    return NextResponse.json(
      { error: "Erro ao buscar dados de simulação" },
      { status: 500 }
    );
  }
}
