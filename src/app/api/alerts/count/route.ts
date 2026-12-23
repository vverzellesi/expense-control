import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { canViewBudgets } from "@/lib/space-access";
import { getBusinessToday, getMonthBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import { totalsByCategory } from "@/lib/spending";

// Endpoint enxuto pro badge de alertas da Sidebar. Retorna apenas a contagem
// de budgets que já ultrapassaram 80% do limite. Substitui /api/summary nesse
// caso de uso, que trazia 6 meses de transactions + 6 outras queries.
export async function GET() {
  try {
    const ctx = await getAuthContext();
    if (!canViewBudgets(ctx)) return NextResponse.json({ alertCount: 0 });

    const budgets = await prisma.budget.findMany({
      where: { ...ctx.ownerFilter, isActive: true },
      select: { categoryId: true, amount: true },
    });
    if (budgets.length === 0) return NextResponse.json({ alertCount: 0 });

    const today = getBusinessToday();
    const { expenses } = await loadSpending(ctx, ...getMonthBoundaries(today.year, today.month), {
      categoryIds: budgets.map((budget) => budget.categoryId),
    });
    const spentByCategory = new Map(
      totalsByCategory(expenses).map((category) => [category.categoryId, category.total])
    );

    let alertCount = 0;
    for (const budget of budgets) {
      if (budget.amount <= 0) continue;
      const spent = spentByCategory.get(budget.categoryId) ?? 0;
      if ((spent / budget.amount) * 100 >= 80) {
        alertCount++;
      }
    }

    return NextResponse.json({ alertCount });
  } catch (error) {
    return handleApiError(error, "buscar contagem de alertas");
  }
}
