import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { canSeeTransaction, isInSpace, visibleRecurring } from "@/lib/space-access";
import { getMonthBoundaries } from "@/lib/date-utils";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthContext();

    const { id } = await params;
    const body = await request.json();
    const { month, year, amount } = body;

    if (!month || !year) {
      return NextResponse.json(
        { error: "Mês e ano são obrigatórios" },
        { status: 400 }
      );
    }

    const recurringExpense = await prisma.recurringExpense.findUnique({
      where: { ...visibleRecurring(ctx), id },
      include: { transactions: { select: { isPrivate: true } } },
    });

    if (!recurringExpense) {
      return NextResponse.json(
        { error: "Despesa recorrente não encontrada" },
        { status: 404 }
      );
    }

    // Check if this recurring expense should be auto-generated
    if (!recurringExpense.autoGenerate) {
      return NextResponse.json(
        { error: "Esta despesa aguarda vinculação via importação de fatura. Desative 'Gerar automaticamente' se quiser gerar manualmente." },
        { status: 400 }
      );
    }

    // Check if transaction already exists for this month
    const [startOfMonth, endOfMonth] = getMonthBoundaries(year, month);

    const existingTransaction = await prisma.transaction.findFirst({
      where: {
        recurringExpenseId: id,
        ...ctx.ownerFilter,
        date: {
          gte: startOfMonth,
          lte: endOfMonth,
        },
      },
    });

    if (existingTransaction) {
      const canSeeExisting = canSeeTransaction(ctx, existingTransaction);
      return NextResponse.json(
        {
          error: "Já existe uma transação para este mês",
          ...(canSeeExisting && { transaction: existingTransaction }),
        },
        { status: 400 }
      );
    }

    // Calculate the date (use dayOfMonth, but cap at last day of month)
    const lastDayOfMonth = new Date(year, month, 0).getDate();
    const day = Math.min(recurringExpense.dayOfMonth, lastDayOfMonth);
    const transactionDate = new Date(year, month - 1, day, 12, 0, 0);

    // Use custom amount or default amount
    const finalAmount = amount !== undefined ? Math.abs(amount) : recurringExpense.defaultAmount;

    // Recorrente só com lançamentos privados fica oculta no espaço. O novo segue a mesma regra.
    const { transactions: launched } = recurringExpense;
    const isPrivate = isInSpace(ctx) && launched.length > 0 && launched.every((item) => item.isPrivate);

    const transaction = await prisma.transaction.create({
      data: {
        description: recurringExpense.description,
        amount: recurringExpense.type === "EXPENSE" ? -finalAmount : finalAmount,
        date: transactionDate,
        type: recurringExpense.type,
        origin: recurringExpense.origin,
        categoryId: recurringExpense.categoryId,
        isFixed: true,
        isPrivate,
        recurringExpenseId: id,
        userId: ctx.userId,
        spaceId: ctx.spaceId,
        createdByUserId: ctx.userId,
      },
      include: {
        category: true,
        recurringExpense: true,
      },
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    return unauthorizedResponse();
  }
}
