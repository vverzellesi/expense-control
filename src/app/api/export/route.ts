import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { visibleTransactions } from "@/lib/space-access";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { getMonthBoundaries, getYearBoundaries } from "@/lib/date-utils";
import { toLocalDateString } from "@/lib/utils";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const month = searchParams.get("month");
    const year = searchParams.get("year");
    const categoryId = searchParams.get("categoryId");

    const where: Record<string, unknown> = visibleTransactions(ctx);

    if (month && year) {
      const [startDate, endDate] = getMonthBoundaries(parseInt(year), parseInt(month));
      where.date = {
        gte: startDate,
        lte: endDate,
      };
    } else if (year) {
      const [startDate, endDate] = getYearBoundaries(parseInt(year));
      where.date = {
        gte: startDate,
        lte: endDate,
      };
    }

    if (categoryId) {
      where.categoryId = categoryId === UNCATEGORIZED_ID ? null : categoryId;
    }

    const transactions = await prisma.transaction.findMany({
      where,
      select: {
        date: true,
        description: true,
        amount: true,
        type: true,
        origin: true,
        isFixed: true,
        isInstallment: true,
        category: { select: { name: true } },
      },
      orderBy: {
        date: "desc",
      },
    });

    // Generate CSV content
    const headers = ["Data", "Descrição", "Valor", "Tipo", "Categoria", "Origem", "Fixa", "Parcelada"];
    const rows = transactions.map((t) => [
      new Date(t.date).toLocaleDateString("pt-BR"),
      `"${t.description.replace(/"/g, '""')}"`,
      t.amount.toFixed(2).replace(".", ","),
      t.type === "INCOME" ? "Receita" : "Despesa",
      t.category?.name || "Sem categoria",
      t.origin,
      t.isFixed ? "Sim" : "Não",
      t.isInstallment ? "Sim" : "Não",
    ]);

    const csv = [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=transacoes_${toLocalDateString(new Date())}.csv`,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error exporting transactions:", error);
    return NextResponse.json(
      { error: "Erro ao exportar transações" },
      { status: 500 }
    );
  }
}
