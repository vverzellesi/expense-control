import { NextResponse } from "next/server";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { getBusinessToday } from "@/lib/date-utils";
import { loadInstallmentPurchases } from "@/lib/installment-data";
import { buildPurchaseTimeline } from "@/lib/installment-schedule";

export async function GET() {
  try {
    const ctx = await getAuthContext();
    const purchases = await loadInstallmentPurchases(ctx);
    const active = purchases.filter((purchase) => purchase.isActive);

    const installmentList = purchases
      .map(({ schedule: _schedule, startDate, endDate, ...purchase }) => ({
        ...purchase,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      }))
      // Sort: active first, then by remaining desc
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return b.remainingInstallments - a.remainingInstallments;
      });

    // Próximos 12 meses, com cada parcela no seu mês (inclui as já pagas no mês corrente).
    const today = getBusinessToday();
    const timeline = buildPurchaseTimeline(purchases, today.year, today.month, 12);

    return NextResponse.json({
      summary: {
        activeCount: active.length,
        monthlyTotal: active.reduce((sum, purchase) => sum + purchase.installmentAmount, 0),
        totalRemaining: active.reduce((sum, purchase) => sum + purchase.remainingAmount, 0),
      },
      timeline,
      installments: installmentList,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching installments report:", error);
    return NextResponse.json(
      { error: "Erro ao buscar dados de parcelas" },
      { status: 500 }
    );
  }
}
