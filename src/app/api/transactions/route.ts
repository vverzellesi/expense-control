import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { signedAmount } from "@/lib/transaction-amount";
import { transactionFilter } from "@/lib/transaction-filter";
import { parseDateLocal } from "@/lib/utils";
import { addMonthsClamped } from "@/lib/date-utils";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const transactions = await prisma.transaction.findMany({
      where: transactionFilter(ctx, request.nextUrl.searchParams),
      include: {
        category: true,
        categoryTag: true,
        installment: true,
        recurringExpense: true,
      },
      orderBy: {
        date: "desc",
      },
    });

    return NextResponse.json(transactions);
  } catch (error) {
    return handleApiError(error, "buscar transações");
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const body = await request.json();
    const {
      description,
      amount,
      date,
      type,
      origin,
      categoryId,
      isFixed,
      isInstallment,
      currentInstallment: startInstallment,
      totalInstallments,
      installmentAmount,
      tags,
      isPrivate,
      transferDirection,
    } = body;

    // Process tags - accept array or string, store as JSON string
    const processedTags = tags
      ? Array.isArray(tags)
        ? JSON.stringify(tags)
        : tags
      : null;

    if (isInstallment && totalInstallments > 1) {
      // Create installment group and transactions
      const installment = await prisma.installment.create({
        data: {
          description,
          totalAmount: Math.abs(amount) * totalInstallments,
          totalInstallments,
          installmentAmount: installmentAmount || Math.abs(amount),
          startDate: parseDateLocal(date),
          origin,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
        },
      });

      const transactions = [];
      const startDate = parseDateLocal(date);
      const firstInstallment = startInstallment && startInstallment > 1 ? startInstallment : 1;
      const installmentsToCreate = totalInstallments - firstInstallment + 1;

      for (let i = 0; i < installmentsToCreate; i++) {
        const installmentNumber = firstInstallment + i;
        const transactionDate = addMonthsClamped(startDate, i);

        const transaction = await prisma.transaction.create({
          data: {
            description: `${description} (${installmentNumber}/${totalInstallments})`,
            amount: signedAmount({ type, amount: installmentAmount || amount, transferDirection }),
            date: transactionDate,
            type,
            origin,
            categoryId: categoryId || null,
            isFixed: false,
            isInstallment: true,
            isPrivate: isPrivate || false,
            installmentId: installment.id,
            currentInstallment: installmentNumber,
            tags: processedTags,
            userId: ctx.userId,
            spaceId: ctx.spaceId,
            createdByUserId: ctx.userId,
          },
          include: {
            category: true,
            installment: true,
          },
        });
        transactions.push(transaction);
      }

      return NextResponse.json(transactions[0], { status: 201 });
    } else {
      const transaction = await prisma.transaction.create({
        data: {
          description,
          amount: signedAmount({ type, amount, transferDirection }),
          date: parseDateLocal(date),
          type,
          origin,
          categoryId: categoryId || null,
          isFixed: isFixed || false,
          isPrivate: isPrivate || false,
          isInstallment: false,
          tags: processedTags,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          createdByUserId: ctx.userId,
        },
        include: {
          category: true,
        },
      });

      return NextResponse.json(transaction, { status: 201 });
    }
  } catch (error) {
    return handleApiError(error, "criar transação");
  }
}
