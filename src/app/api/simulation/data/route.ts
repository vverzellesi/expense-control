import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { canViewIncomes, visibleRecurring } from "@/lib/space-access";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadProjectedParcels } from "@/lib/installment-data";
import { futureIncome } from "@/lib/projection-estimate";
import { futureAmountIn, historyEstimates, loadRecurringBase } from "@/lib/projection-estimate-data";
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

    // 1. Mesma base da Projeção: gasto do dia a dia e renda que se repete
    const [startOfCurrentMonth] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 1);
    const [, endDate] = getMonthBoundaries(now.getFullYear(), now.getMonth() + 12);
    const ledger = await loadSpending(ctx, startOfCurrentMonth, endDate);

    // 2. Active recurring expenses with effective amounts
    const activeRecurring = await withoutDetailedBills(
      ctx,
      await prisma.recurringExpense.findMany({
        where: {
          ...visibleRecurring(ctx),
          isActive: true,
          ...(!canViewIncomes(ctx) && { type: { not: "INCOME" } }),
        },
      })
    );

    // Mesma base da Projeção e de Compromissos. O mês atual usa a última cobrança vinculada.
    const base = await loadRecurringBase(ctx, activeRecurring, endDate);
    const recurringWithLatestAmount = activeRecurring.map((recurring) => {
      const future = base.byId.get(recurring.id)!;
      return { ...recurring, effectiveAmount: future.lastAmount, future, futureAmount: future.amount };
    });

    const history = historyEstimates(now, base);
    const dayToDay = history.dayToDay.amount ?? 0;
    const income = futureIncome(
      recurringWithLatestAmount
        .filter((r) => r.type === "INCOME")
        .reduce((sum, r) => sum + r.futureAmount, 0),
      history.fixedIncome
    );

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

      const recurringExpensesTotal =
        Math.round(
          recurringWithLatestAmount
            .filter((r) => r.type === "EXPENSE")
            .reduce(
              (sum, r) =>
                sum + (i === 0 ? Math.abs(r.effectiveAmount) : futureAmountIn(r.future, projYear * 12 + normalizedMonth - 1)),
              0
            ) * 100
        ) / 100;

      months.push({
        month: normalizedMonth,
        year: projYear,
        label,
        currentExpenses: Math.round((recurringExpensesTotal + installmentsTotal + dayToDay) * 100) / 100,
        recurringExpenses: recurringExpensesTotal,
        installmentsTotal,
        dayToDayEstimate: dayToDay,
      });
    }

    return NextResponse.json({
      averageIncome: income.amount,
      months,
      estimate: { dayToDay: history.dayToDay, income },
    });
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
