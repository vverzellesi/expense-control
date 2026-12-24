import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { signedAmount } from "@/lib/transaction-amount";
import { transactionFilter } from "@/lib/transaction-filter";
import { searchMatcher } from "@/lib/transaction-search";
import { isPendingCardEntry, type SpendingTransaction } from "@/lib/spending";
import { parseDateLocal } from "@/lib/utils";
import { addMonthsClamped, parseDateBoundary } from "@/lib/date-utils";

/**
 * Filtro da listagem. A busca roda aqui, e não no banco, para ignorar acentos e casar
 * com o nome legível sem migração: primeiro só id e descrição dos lançamentos que a
 * pessoa pode ver, depois os completos dos que casaram. until (AAAA-MM-DD) corta o
 * que vem depois do dia, para a busca no histórico não somar parcelas futuras.
 */
async function listFilter(ctx: Awaited<ReturnType<typeof getAuthContext>>, searchParams: URLSearchParams) {
  const params = new URLSearchParams(searchParams);
  const search = params.get("search")?.trim() ?? "";
  params.delete("search");
  const where: Prisma.TransactionWhereInput = transactionFilter(ctx, params);

  const until = params.get("until");
  if (until && /^\d{4}-\d{2}-\d{2}$/.test(until)) {
    const end = new Date(parseDateBoundary(until).setHours(23, 59, 59, 999));
    where.AND = [...((where.AND as Prisma.TransactionWhereInput[]) ?? []), { date: { lte: end } }];
  }
  if (!search) return where;

  const matches = searchMatcher(search);
  const candidates = await prisma.transaction.findMany({ where, select: { id: true, description: true } });
  const ids = candidates.filter(({ description }) => matches(description)).map(({ id }) => id);
  return { AND: [where, { id: { in: ids } }] };
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const transactions = await prisma.transaction.findMany({
      where: await listFilter(ctx, request.nextUrl.searchParams),
      include: {
        category: true,
        categoryTag: true,
        installment: true,
        recurringExpense: true,
        // Diz se a compra no cartão ainda é provisória.
        pluggyLinks: { select: { creditKind: true, disposition: true, sourceStatus: true } },
      },
      orderBy: {
        date: "desc",
      },
    });

    // A tela só precisa saber se a compra no cartão ainda é provisória, não dos vínculos.
    return NextResponse.json(
      transactions.map(({ pluggyLinks, ...transaction }) => ({
        ...transaction,
        pendingCard: isPendingCardEntry({ ...transaction, pluggyLinks } as unknown as SpendingTransaction),
      }))
    );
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
