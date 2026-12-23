import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { editableInstallments, isInSpace, visibleInstallments, visibleTransactions, visibleTransactionsOnly } from "@/lib/space-access";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();

    const searchParams = request.nextUrl.searchParams;
    const active = searchParams.get("active");
    const origin = searchParams.get("origin");

    const where: Record<string, unknown> = visibleInstallments(ctx);
    if (origin) {
      where.origin = origin;
    }

    const installments = await prisma.installment.findMany({
      where,
      include: {
        transactions: {
          where: visibleTransactionsOnly(ctx),
          include: {
            category: true,
          },
          orderBy: {
            currentInstallment: "asc",
          },
        },
      },
      orderBy: {
        startDate: "desc",
      },
    });

    // Filter active installments (those with future transactions)
    if (active === "true") {
      const now = new Date();
      const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const activeInstallments = installments.filter((i) =>
        i.transactions.some((t) => new Date(t.date) >= startOfCurrentMonth)
      );
      return NextResponse.json(activeInstallments);
    }

    return NextResponse.json(installments);
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error fetching installments:", error);
    return NextResponse.json(
      { error: "Erro ao buscar parcelas" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getAuthContext();

    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "ID do parcelamento não informado" },
        { status: 400 }
      );
    }

    if (isInSpace(ctx) && !(await prisma.installment.findFirst({ where: { ...editableInstallments(ctx), id }, select: { id: true } }))) {
      return NextResponse.json({ error: "Parcelamento não encontrado" }, { status: 404 });
    }

    // Delete all transactions and the installment
    await prisma.transaction.deleteMany({
      where: { installmentId: id, ...visibleTransactions(ctx) },
    });

    await prisma.installment.delete({
      where: { id, ...ctx.ownerFilter },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error deleting installment:", error);
    return NextResponse.json(
      { error: "Erro ao excluir parcelamento" },
      { status: 500 }
    );
  }
}
