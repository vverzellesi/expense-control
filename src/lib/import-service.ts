import prisma from "@/lib/db";
import {
  isCarryoverTransaction,
  findMatchingBillPayment,
  calculateInterest,
} from "@/lib/carryover-detector";
import { addMonthsClamped } from "@/lib/date-utils";
import { findDuplicate } from "@/lib/dedup";
import { parseDateLocal } from "@/lib/utils";

/**
 * Replaces the installment number in a description.
 * "LOJA XYZ - Parcela 3/10" → "LOJA XYZ - Parcela 5/10"
 * "LOJA XYZ 3/10" → "LOJA XYZ 5/10"
 */
export function replaceInstallmentNumber(
  description: string,
  newCurrent: number,
  total: number
): string {
  const patterns = [
    /([-–]\s*Parcela\s+)\d+(\s*[\/\\]\s*)\d+/i,
    /(Parcela\s+)\d+(\s*DE\s*)\d+/i,
    /(Parcela\s+)\d+(\s*[\/\\]\s*)\d+/i,
    /(PARC\s+)\d+(\s*DE\s*)\d+/i,
    /(PARC\s+)\d+(\s*[\/\\]\s*)\d+/i,
    /(\s)\d+(\s*[\/\\]\s*)\d+(\s*$)/i,
  ];

  for (const pattern of patterns) {
    if (pattern.test(description)) {
      if (pattern.source.includes("$")) {
        // Pattern with end anchor: groups are (prefix)(separator)(suffix)
        return description.replace(pattern, `$1${newCurrent}$2${total}$3`);
      }
      return description.replace(pattern, `$1${newCurrent}$2${total}`);
    }
  }

  // Fallback: append installment info
  return `${description} (${newCurrent}/${total})`;
}

// Normalize text for matching (lowercase, remove accents)
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

// Check if transaction description matches recurring expense keywords
export function matchesRecurring(
  transactionDesc: string,
  recurringDesc: string
): boolean {
  const normalizedTransaction = normalizeText(transactionDesc);
  const normalizedRecurring = normalizeText(recurringDesc);

  const keywords = normalizedRecurring.split(/\s+/).filter((k) => k.length > 2);

  return keywords.some((keyword) => normalizedTransaction.includes(keyword));
}

export interface ImportTransaction {
  description: string;
  amount: number;
  date: Date | string;
  type?: string;
  categoryId?: string | null;
  categoryTagId?: string | null;
  isInstallment?: boolean;
  currentInstallment?: number | null;
  totalInstallments?: number | null;
  recurringExpenseId?: string | null;
  origin?: string;
}

export interface ImportResult {
  created: Array<{
    id: string;
    description: string;
    amount: number;
    date: Date;
    type: string;
    categoryId: string | null;
    recurringExpenseId: string | null;
  }>;
  skippedCount: number;
  /** Linhas ignoradas porque o origin é sincronizado pela Pluggy a partir do corte. */
  skippedPluggyManaged: number;
  linkedCount: number;
  carryoverLinkedCount: number;
  installmentGroupsCreated: number;
  futureInstallmentsCreated: number;
  linkedCarryovers: Array<{
    transactionId: string;
    billPaymentId: string;
    fromBill: string;
    interestRate: number | null;
    interestAmount: number | null;
  }>;
}

const saoPauloDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Origins pessoais do usuário com vínculo Pluggy ativo → dia de corte (YYYY-MM-DD).
 * A importação manual não grava nesses origins a partir do corte, porque a
 * sincronização já cobre esse período (evita duplicar).
 */
async function loadPluggyManagedOrigins(userId: string): Promise<Map<string, string>> {
  const links = await prisma.pluggyAccountLink.findMany({
    where: { userId, enabled: true, origin: { userId, spaceId: null } },
    select: { syncFrom: true, origin: { select: { name: true } } },
  });
  const managed = new Map<string, string>();
  for (const link of links) {
    const day = saoPauloDayFormatter.format(link.syncFrom);
    const current = managed.get(link.origin.name);
    if (!current || day < current) managed.set(link.origin.name, day);
  }
  return managed;
}

export async function importTransactions(
  userId: string,
  transactions: ImportTransaction[],
  defaultOrigin: string
): Promise<ImportResult> {
  // Fetch ALL active recurring expenses for matching
  const recurringToMatch = await prisma.recurringExpense.findMany({
    where: {
      userId,
      isActive: true,
    },
    include: {
      transactions: {
        select: { id: true, date: true },
        where: { deletedAt: null },
      },
    },
  });

  // Fetch user's category tags for validation
  const userTagIds = new Set(
    (await prisma.categoryTag.findMany({
      where: { userId },
      select: { id: true, categoryId: true },
    })).map(t => `${t.id}:${t.categoryId}`)
  );

  const pluggyManagedOrigins = await loadPluggyManagedOrigins(userId);

  const created: ImportResult["created"] = [];
  let linkedCount = 0;
  let skippedCount = 0;
  let skippedPluggyManaged = 0;
  let carryoverLinkedCount = 0;
  let installmentGroupsCreated = 0;
  let futureInstallmentsCreated = 0;
  const linkedCarryovers: ImportResult["linkedCarryovers"] = [];

  for (const t of transactions) {
    const type = t.type || "EXPENSE";
    let amount = t.amount;

    if (type === "EXPENSE" && amount > 0) {
      amount = -amount;
    } else if (type === "INCOME" && amount < 0) {
      amount = Math.abs(amount);
    }

    // Parse date safely using local timezone
    const transactionDate = typeof t.date === "string" && !t.date.includes("T")
      ? parseDateLocal(t.date)
      : new Date(t.date);
    const transactionMonth = transactionDate.getMonth();
    const transactionYear = transactionDate.getFullYear();
    const transactionOrigin = t.origin || defaultOrigin;

    const managedFrom = pluggyManagedOrigins.get(transactionOrigin);
    if (managedFrom !== undefined && saoPauloDayFormatter.format(transactionDate) >= managedFrom) {
      skippedPluggyManaged++;
      continue;
    }

    // Try to match with a recurring expense
    let matchedRecurringId: string | null = null;

    // Validate frontend-provided recurringExpenseId belongs to this user
    if (t.recurringExpenseId) {
      const isOwned = recurringToMatch.some(r => r.id === t.recurringExpenseId);
      if (isOwned) {
        matchedRecurringId = t.recurringExpenseId;
      }
    }

    // Only do server-side matching if no valid match from frontend
    if (!matchedRecurringId) {
      const matches = recurringToMatch.filter((recurring) => {
        if (recurring.origin !== transactionOrigin) {
          return false;
        }

        if (recurring.categoryId && t.categoryId && recurring.categoryId !== t.categoryId) {
          return false;
        }

        if (!matchesRecurring(t.description, recurring.description)) {
          return false;
        }

        const hasThisMonth = recurring.transactions.some((existingTx) => {
          const existingDate = new Date(existingTx.date);
          return (
            existingDate.getMonth() === transactionMonth &&
            existingDate.getFullYear() === transactionYear
          );
        });

        if (hasThisMonth) {
          return false;
        }

        return true;
      });

      if (matches.length === 1) {
        matchedRecurringId = matches[0].id;
        matches[0].transactions.push({ id: "temp", date: transactionDate });
        linkedCount++;
      }
    } else {
      linkedCount++;
    }

    // Check for duplicate transaction
    const duplicate = await findDuplicate({
      userId,
      description: t.description,
      amount,
      date: transactionDate,
    });
    if (duplicate) {
      skippedCount++;
      continue;
    }

    // Validate frontend-provided categoryTagId belongs to user and matches category
    let validatedTagId: string | null = null;
    if (t.categoryTagId) {
      const tagKey = `${t.categoryTagId}:${t.categoryId || ""}`;
      if (userTagIds.has(tagKey)) {
        validatedTagId = t.categoryTagId;
      }
    }

    const transaction = await prisma.transaction.create({
      data: {
        userId,
        description: t.description,
        amount,
        date: transactionDate,
        type,
        origin: transactionOrigin,
        categoryId: t.categoryId || null,
        categoryTagId: validatedTagId,
        isFixed: matchedRecurringId !== null,
        isInstallment: t.isInstallment || false,
        currentInstallment: t.currentInstallment || null,
        totalInstallments: t.totalInstallments || null,
        recurringExpenseId: matchedRecurringId,
      },
    });
    created.push({
      id: transaction.id,
      description: transaction.description,
      amount: transaction.amount,
      date: transaction.date,
      type: transaction.type,
      categoryId: transaction.categoryId,
      recurringExpenseId: transaction.recurringExpenseId,
    });

    // Auto-generate remaining installments for installment transactions
    if (
      t.isInstallment &&
      t.currentInstallment &&
      t.totalInstallments &&
      t.totalInstallments > 1 &&
      t.currentInstallment < t.totalInstallments
    ) {
      try {
        const installmentAmount = Math.abs(amount);
        const installment = await prisma.installment.create({
          data: {
            description: t.description,
            totalAmount: installmentAmount * t.totalInstallments,
            totalInstallments: t.totalInstallments,
            installmentAmount,
            startDate: transactionDate,
            origin: transactionOrigin,
            userId,
          },
        });

        // Link the current transaction to the installment group
        await prisma.transaction.update({
          where: { id: transaction.id },
          data: { installmentId: installment.id },
        });

        // Generate future installments
        const remainingCount = t.totalInstallments - t.currentInstallment;
        for (let i = 1; i <= remainingCount; i++) {
          const futureNumber = t.currentInstallment + i;
          const futureDate = addMonthsClamped(transactionDate, i);

          const futureDesc = replaceInstallmentNumber(
            t.description,
            futureNumber,
            t.totalInstallments
          );

          await prisma.transaction.create({
            data: {
              userId,
              description: futureDesc,
              amount,
              date: futureDate,
              type,
              origin: transactionOrigin,
              categoryId: t.categoryId || null,
              isFixed: false,
              isInstallment: true,
              installmentId: installment.id,
              currentInstallment: futureNumber,
              totalInstallments: t.totalInstallments,
            },
          });
          futureInstallmentsCreated++;
        }
        installmentGroupsCreated++;
      } catch (installmentError) {
        console.error("Error generating installments:", installmentError);
      }
    }

    // Check if this is a carryover transaction and try to link it to a BillPayment
    if (isCarryoverTransaction(t.description)) {
      try {
        const matchingBillPayment = await findMatchingBillPayment({
          origin: transactionOrigin,
          month: transactionMonth + 1,
          year: transactionYear,
          amount: Math.abs(amount),
          userId,
        });

        if (matchingBillPayment) {
          const interest = calculateInterest(
            matchingBillPayment.amountCarried,
            Math.abs(amount)
          );

          await prisma.billPayment.update({
            where: { id: matchingBillPayment.id },
            data: {
              linkedTransactionId: transaction.id,
              interestRate: interest.rate,
              interestAmount: interest.amount,
            },
          });

          if (matchingBillPayment.carryoverTransactionId) {
            await prisma.transaction.update({
              where: { id: matchingBillPayment.carryoverTransactionId },
              data: { deletedAt: new Date() },
            });
          }

          carryoverLinkedCount++;
          linkedCarryovers.push({
            transactionId: transaction.id,
            billPaymentId: matchingBillPayment.id,
            fromBill: `${matchingBillPayment.billMonth}/${matchingBillPayment.billYear}`,
            interestRate: interest.rate,
            interestAmount: interest.amount,
          });
        }
      } catch (carryoverError) {
        console.error("Error linking carryover transaction:", carryoverError);
      }
    }
  }

  return {
    created,
    skippedCount,
    skippedPluggyManaged,
    linkedCount,
    carryoverLinkedCount,
    installmentGroupsCreated,
    futureInstallmentsCreated,
    linkedCarryovers,
  };
}
