import { withCycles } from "@/lib/card-cycle-data";
import { ruleFor, monthKey } from "@/lib/card-cycle";
import prisma from "./db";
import type { AuthContext } from "./auth-utils";
import { getMonthBoundaries } from "./date-utils";
import { visibleRecurring } from "./space-access";
import { countPurchases, entriesBetween, totalOf } from "./spending";
import { loadSpending } from "./spending-data";

export type CardStatus = "healthy" | "warning" | "critical";

export interface CardCurrentMonth {
  total: number;
  installmentTotal: number;
  newExpenseTotal: number;
  fixedTotal: number;
  transactionCount: number;
  limitUsedPercent: number | null;
  status: CardStatus;
}

export interface CardProjection {
  installmentTotal: number;
  fixedTotal: number;
  estimatedTotal: number;
}

export interface CardRates {
  rotativoRateMonth: number | null;
  parcelamentoRate: number | null;
  cetAnual: number | null;
}

export interface CardSummary {
  id: string;
  name: string;
  creditLimit: number | null;
  billingCycleDay: number | null;
  dueDateDay: number | null;
  currentMonth: CardCurrentMonth;
  projection: CardProjection;
  rates: CardRates;
}

export interface CardsSummaryResponse {
  cards: CardSummary[];
  totals: {
    totalAllCards: number;
    projectedNextMonth: number;
  };
}

export function calculateStatus(limitUsedPercent: number | null): CardStatus {
  if (limitUsedPercent === null) return "healthy";
  if (limitUsedPercent >= 80) return "critical";
  if (limitUsedPercent >= 60) return "warning";
  return "healthy";
}

export function calculateLimitUsedPercent(
  total: number,
  creditLimit: number | null
): number | null {
  if (!creditLimit || creditLimit <= 0) return null;
  return Math.round((Math.abs(total) / creditLimit) * 100 * 100) / 100;
}

export async function calculateCardsSummary(
  ctx: AuthContext,
  targetMonth: number,
  targetYear: number
): Promise<CardsSummaryResponse> {
  // Fetch credit card origins
  const rows = await prisma.origin.findMany({
    where: {
      ...ctx.ownerFilter,
      type: "CREDIT_CARD",
    },
    orderBy: { name: "asc" },
  });

  const creditCards = await withCycles(ctx, rows);
  if (creditCards.length === 0) {
    return { cards: [], totals: { totalAllCards: 0, projectedNextMonth: 0 } };
  }

  const cardNames = creditCards.map((c) => c.name);

  const [startDate, endDate] = getMonthBoundaries(targetYear, targetMonth);
  const [nextMonthStart, nextMonthEnd] = getMonthBoundaries(targetYear, targetMonth + 1);

  // Pagamento de fatura e saldo rolado seguem a regra de src/lib/spending.ts.
  const { expenses } = await loadSpending(ctx, startDate, nextMonthEnd, { origins: cardNames });
  const currentExpenses = entriesBetween(expenses, startDate, endDate);
  const nextInstallments = entriesBetween(expenses, nextMonthStart, nextMonthEnd).filter(
    ({ transaction, isRefund }) => transaction.isInstallment && !isRefund
  );

  // Fetch active recurring expenses for credit cards
  const recurringExpenses = await prisma.recurringExpense.findMany({
    where: {
      ...visibleRecurring(ctx),
      origin: { in: cardNames },
      isActive: true,
      type: "EXPENSE",
    },
    select: {
      origin: true,
      defaultAmount: true,
    },
  });

  // Build per-card summaries
  const cards: CardSummary[] = creditCards.map((card) => {
    // Current month breakdown
    const rule = ruleFor(card, monthKey(targetYear, targetMonth));
    const cardExpenses = currentExpenses.filter(({ transaction }) => transaction.origin === card.name);
    const total = totalOf(cardExpenses);
    const installmentTotal = totalOf(cardExpenses.filter(({ transaction }) => transaction.isInstallment));
    const fixedTotal = totalOf(
      cardExpenses.filter(({ transaction }) => transaction.isFixed && !transaction.isInstallment)
    );
    const newExpenseTotal = total - installmentTotal - fixedTotal;

    const limitUsedPercent = calculateLimitUsedPercent(total, card.creditLimit);
    const status = calculateStatus(limitUsedPercent);

    // Projection for next month
    const projInstallments = totalOf(
      nextInstallments.filter(({ transaction }) => transaction.origin === card.name)
    );
    const projFixed = recurringExpenses
      .filter((r) => r.origin === card.name)
      .reduce((sum, r) => sum + Math.abs(r.defaultAmount), 0);

    return {
      id: card.id,
      name: card.name,
      creditLimit: card.creditLimit,
      billingCycleDay: rule.billingCycleDay,
      dueDateDay: rule.dueDateDay,
      currentMonth: {
        total,
        installmentTotal,
        fixedTotal,
        newExpenseTotal,
        transactionCount: countPurchases(cardExpenses),
        limitUsedPercent,
        status,
      },
      projection: {
        installmentTotal: projInstallments,
        fixedTotal: projFixed,
        estimatedTotal: projInstallments + projFixed,
      },
      rates: {
        rotativoRateMonth: card.rotativoRateMonth,
        parcelamentoRate: card.parcelamentoRate,
        cetAnual: card.cetAnual,
      },
    };
  });

  const totalAllCards = cards.reduce((sum, c) => sum + c.currentMonth.total, 0);
  const projectedNextMonth = cards.reduce(
    (sum, c) => sum + c.projection.estimatedTotal,
    0
  );

  return {
    cards,
    totals: { totalAllCards, projectedNextMonth },
  };
}
