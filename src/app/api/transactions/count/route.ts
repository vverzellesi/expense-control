import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { isUnnamedCardPurchase } from "@/lib/merchant-display";
import { isPendingCardEntry, type SpendingTransaction } from "@/lib/spending";
import { transactionFilter } from "@/lib/transaction-filter";

/**
 * Quantos lançamentos /api/transactions devolveria com os mesmos filtros. Com
 * excludePendingUnnamed=true, não conta a compra no cartão sem nome que ainda é provisória:
 * o banco pode trazer o nome ao confirmar. Sem nome e já confirmada, continua contando.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const { searchParams } = request.nextUrl;
    const where = transactionFilter(ctx, searchParams);
    if (searchParams.get("excludePendingUnnamed") === "true") {
      const rows = await prisma.transaction.findMany({
        where,
        select: { description: true, pluggyLinks: { select: { creditKind: true, disposition: true, sourceStatus: true } } },
      });
      const waiting = (row: (typeof rows)[number]) =>
        isUnnamedCardPurchase(row.description) && isPendingCardEntry(row as unknown as SpendingTransaction);
      return NextResponse.json({ count: rows.filter((row) => !waiting(row)).length });
    }
    const count = await prisma.transaction.count({ where });
    return NextResponse.json({ count });
  } catch (error) {
    return handleApiError(error, "contar transações");
  }
}
