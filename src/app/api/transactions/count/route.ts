import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { transactionFilter } from "@/lib/transaction-filter";

/** Quantos lançamentos /api/transactions devolveria com os mesmos filtros. */
export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const count = await prisma.transaction.count({ where: transactionFilter(ctx, request.nextUrl.searchParams) });
    return NextResponse.json({ count });
  } catch (error) {
    return handleApiError(error, "contar transações");
  }
}
