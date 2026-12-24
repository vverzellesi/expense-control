import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { isUnnamedCardPurchase } from "@/lib/merchant-display";
import { transactionFilter } from "@/lib/transaction-filter";

/**
 * Quantos lançamentos /api/transactions devolveria com os mesmos filtros. Com
 * excludeUnnamed=true, não conta compras no cartão que ainda chegaram sem o nome do
 * estabelecimento, porque não há o que categorizar até o banco confirmar.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const { searchParams } = request.nextUrl;
    const where = transactionFilter(ctx, searchParams);
    if (searchParams.get("excludeUnnamed") === "true") {
      const rows = await prisma.transaction.findMany({ where, select: { description: true } });
      return NextResponse.json({ count: rows.filter((row) => !isUnnamedCardPurchase(row.description)).length });
    }
    const count = await prisma.transaction.count({ where });
    return NextResponse.json({ count });
  } catch (error) {
    return handleApiError(error, "contar transações");
  }
}
