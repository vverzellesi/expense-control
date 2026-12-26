import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { visibleTransactions } from "@/lib/space-access";
import { loadVisibleSpending } from "@/lib/spending-views/access";
import { buildDaily, dailyRange } from "@/lib/spending-views/daily";
import { loadFixedPayments } from "@/lib/spending-views/fixed-payments-data";
import { parsePeriod } from "@/lib/spending-views/period";

/** Gasto por dia, com os totais das outras telas de gasto. */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const params = request.nextUrl.searchParams;
    const now = new Date();
    const { period, error } = parsePeriod(params, now);
    if (error !== undefined) return NextResponse.json({ error }, { status: 400 });

    const everyday = params.get("everyday") === "true";
    const [{ expenses }, first, fixedPayments] = await Promise.all([
      // Sem filtro na consulta, porque as opções de cada filtro saem da mesma leitura.
      loadVisibleSpending(ctx, ...dailyRange(period)),
      prisma.transaction.findFirst({
        where: { ...visibleTransactions(ctx), deletedAt: null },
        orderBy: { date: "asc" },
        select: { date: true },
      }),
      everyday ? loadFixedPayments(ctx, dailyRange(period)) : undefined,
    ]);
    return NextResponse.json(
      buildDaily(expenses, {
        period,
        now,
        dataStart: first?.date ?? null,
        fixedPayments,
        filters: {
          categoryId: params.get("categoryId") || null,
          merchant: params.get("merchant") || null,
          origin: params.get("origin") || null,
          everyday,
        },
      })
    );
  } catch (error) {
    return handleApiError(error, "montar o calendário de gastos");
  }
}
