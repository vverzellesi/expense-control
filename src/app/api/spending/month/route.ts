import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import prisma from "@/lib/db";
import { endOfBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import { canViewIncomes, visibleTransactions } from "@/lib/space-access";
import { loadVisibleSpending } from "@/lib/spending-views/access";
import { buildMonthOverview, monthOverviewRange } from "@/lib/spending-views/month";
import { parseMonth } from "@/lib/spending-views/period";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const now = new Date();
    const { year, month, error } = parseMonth(request.nextUrl.searchParams, now);
    if (error !== undefined) return NextResponse.json({ error }, { status: 400 });

    const canViewBudgets = ctx.permissions?.canViewBudgets() ?? true;
    const scope = !ctx.spaceId ? "personal" : ctx.permissions?.canViewAllTransactions() ? "space" : "own";
    const [start, end] = getMonthBoundaries(year, month);
    const today = endOfBusinessToday(now);
    const [spending, budgets, goal, latest] = await Promise.all([
      loadVisibleSpending(ctx, ...monthOverviewRange(year, month)),
      canViewBudgets
        ? prisma.budget.findMany({
            where: { ...ctx.ownerFilter, spaceId: ctx.spaceId, isActive: true },
            select: { categoryId: true, amount: true, category: { select: { name: true } } },
          })
        : [],
      scope === "personal"
        ? prisma.settings.findUnique({
            where: { key_userId: { key: "savingsGoal", userId: ctx.userId } },
            select: { value: true },
          })
        : null,
      start <= today
        ? prisma.transaction.findFirst({
            where: {
              ...visibleTransactions(ctx),
              spaceId: ctx.spaceId,
              deletedAt: null,
              investmentTransaction: null,
              type: canViewIncomes(ctx) ? { in: ["INCOME", "EXPENSE"] } : "EXPENSE",
              date: { gte: start, lte: end < today ? end : today },
            },
            select: { updatedAt: true },
            orderBy: { updatedAt: "desc" },
          })
        : null,
    ]);
    const target = Number(goal?.value);
    const savingsGoal = Number.isFinite(target) && target > 0 ? Math.round(target * 100) / 100 : null;
    return NextResponse.json(
      buildMonthOverview(spending, budgets, { year, month, scope, savingsGoal, now, updatedAt: latest?.updatedAt })
    );
  } catch (error) {
    return handleApiError(error, "buscar a visão do mês");
  }
}
