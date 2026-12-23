import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import prisma from "@/lib/db";
import { loadVisibleSpending } from "@/lib/spending-views/access";
import { buildMonthOverview, monthOverviewRange } from "@/lib/spending-views/month";
import { parseMonth } from "@/lib/spending-views/period";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const { year, month, error } = parseMonth(request.nextUrl.searchParams);
    if (error !== undefined) return NextResponse.json({ error }, { status: 400 });

    const canViewBudgets = ctx.permissions?.canViewBudgets() ?? true;
    const [spending, budgets] = await Promise.all([
      loadVisibleSpending(ctx, ...monthOverviewRange(year, month)),
      canViewBudgets
        ? prisma.budget.findMany({
            where: { ...ctx.ownerFilter, isActive: true },
            select: { categoryId: true, amount: true },
          })
        : [],
    ]);
    return NextResponse.json(buildMonthOverview(spending, budgets, { year, month }));
  } catch (error) {
    return handleApiError(error, "buscar a visão do mês");
  }
}
