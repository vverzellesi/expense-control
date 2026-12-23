import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, unauthorizedResponse, forbiddenResponse } from "@/lib/auth-utils";
import { visibleTransactionsOnly, visibleRecurring } from "@/lib/space-access";
import { matchRecurring, type RecurringMismatchReason } from "@/lib/recurring-matcher";
import { parseDateLocal } from "@/lib/utils";

interface TransactionToCheck {
  description: string;
  amount: number;
  date: string;
  origin?: string;
  categoryId?: string | null;
}

interface RecurringMatch {
  index: number;
  recurringExpenseId: string;
  recurringDescription: string;
  recurringAmount: number;
  hasExistingTransaction: boolean;
}

/** Lançamento que não será vinculado, com o motivo e as recorrentes envolvidas. */
interface UnmatchedTransaction {
  index: number;
  reason: RecurringMismatchReason;
  candidates: Array<{ id: string; description: string }>;
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const body = await request.json();
    const { transactions, origin } = body as {
      transactions: TransactionToCheck[];
      origin?: string;
    };

    if (!transactions || !Array.isArray(transactions)) {
      return NextResponse.json(
        { error: "Transações não fornecidas" },
        { status: 400 }
      );
    }

    // Fetch all active recurring expenses
    const recurringExpenses = await prisma.recurringExpense.findMany({
      where: {
        ...visibleRecurring(ctx),
        isActive: true,
      },
      include: {
        transactions: {
          select: { id: true, date: true },
          where: { ...visibleTransactionsOnly(ctx), deletedAt: null },
        },
      },
    });

    const matches: RecurringMatch[] = [];
    const unmatched: UnmatchedTransaction[] = [];

    for (let i = 0; i < transactions.length; i++) {
      const t = transactions[i];
      const transactionDate = !t.date.includes("T") ? parseDateLocal(t.date) : new Date(t.date);
      const transactionMonth = transactionDate.getMonth();
      const transactionYear = transactionDate.getFullYear();
      const transactionOrigin = origin || t.origin || "";

      const { recurring, reason, candidates } = matchRecurring(
        { description: t.description, origin: transactionOrigin, categoryId: t.categoryId },
        recurringExpenses,
        (candidate) =>
          candidate.transactions.some((tx) => {
            const txDate = new Date(tx.date);
            return txDate.getMonth() === transactionMonth && txDate.getFullYear() === transactionYear;
          })
      );

      if (reason) {
        unmatched.push({
          index: i,
          reason,
          candidates: candidates.map(({ id, description }) => ({ id, description })),
        });
      }

      // A recorrente já vinculada no mês continua em matches, com hasExistingTransaction.
      const matched = recurring ?? (reason === "already_linked" ? candidates[0] : null);
      if (matched) {
        matches.push({
          index: i,
          recurringExpenseId: matched.id,
          recurringDescription: matched.description,
          recurringAmount: matched.defaultAmount,
          hasExistingTransaction: reason === "already_linked",
        });
      }
    }

    return NextResponse.json({
      matches,
      unmatched,
      hasMatches: matches.length > 0,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Unauthorized") {
      return unauthorizedResponse();
    }
    if (error instanceof Error && error.message === "Forbidden") {
      return forbiddenResponse();
    }
    console.error("Error checking recurring matches:", error);
    return NextResponse.json(
      { error: "Erro ao verificar recorrentes" },
      { status: 500 }
    );
  }
}
