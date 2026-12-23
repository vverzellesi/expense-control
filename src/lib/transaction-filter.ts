import type { Prisma } from "@prisma/client";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { getMonthBoundaries, getYearBoundaries, parseDateBoundary } from "@/lib/date-utils";
import { visibleTransactions, type AccessContext } from "@/lib/space-access";

/** Filtro de /api/transactions, também usado na contagem, para as duas nunca divergirem. */
export function transactionFilter(ctx: AccessContext, searchParams: URLSearchParams): Prisma.TransactionWhereInput {
  const month = searchParams.get("month");
  const year = searchParams.get("year");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const categoryId = searchParams.get("categoryId");
  const origin = searchParams.get("origin");
  const type = searchParams.get("type");
  const isFixed = searchParams.get("isFixed");
  const isInstallment = searchParams.get("isInstallment");
  const search = searchParams.get("search");
  const tag = searchParams.get("tag");
  const minAmount = searchParams.get("minAmount");
  const maxAmount = searchParams.get("maxAmount");
  const includeDeleted = searchParams.get("includeDeleted");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: Record<string, any> = {
    // In space context with LIMITED role, only show own transactions
    ...visibleTransactions(ctx),
  };

  // By default, exclude soft-deleted transactions
  if (includeDeleted !== "true") {
    where.deletedAt = null;
  }

  // Custom date range filter takes priority
  if (startDate && endDate) {
    where.date = {
      gte: parseDateBoundary(startDate),
      lte: new Date(parseDateBoundary(endDate).setHours(23, 59, 59, 999)),
    };
  } else if (month && year) {
    const [monthStart, monthEnd] = getMonthBoundaries(parseInt(year), parseInt(month));
    where.date = {
      gte: monthStart,
      lte: monthEnd,
    };
  } else if (year) {
    const [yearStart, yearEnd] = getYearBoundaries(parseInt(year));
    where.date = {
      gte: yearStart,
      lte: yearEnd,
    };
  }

  // Global text search
  if (search && search.trim()) {
    where.description = {
      contains: search.trim(),
    };
  }

  if (categoryId) {
    where.categoryId = categoryId === UNCATEGORIZED_ID ? null : categoryId;
  }

  if (origin) {
    where.origin = origin;
  }

  if (type) {
    where.type = type;
  }

  if (isFixed === "true") {
    where.isFixed = true;
  }

  if (isInstallment === "true") {
    where.isInstallment = true;
  }

  // Filter standalone installments (not linked to an Installment group)
  const standalone = searchParams.get("standalone");
  if (standalone === "true") {
    where.installmentId = null;
  }

  // Filter by tag (searches within JSON array string)
  if (tag && tag.trim()) {
    where.tags = {
      contains: tag.trim(),
    };
  }

  // Filter by amount range (absolute value)
  if (minAmount || maxAmount) {
    const min = minAmount ? parseFloat(minAmount) : undefined;
    const max = maxAmount ? parseFloat(maxAmount) : undefined;
    const amountConditions = [];

    if (min !== undefined && max !== undefined) {
      amountConditions.push({
        OR: [
          { amount: { gte: min, lte: max } },
          { amount: { gte: -max, lte: -min } },
        ],
      });
    } else if (min !== undefined) {
      amountConditions.push({
        OR: [
          { amount: { gte: min } },
          { amount: { lte: -min } },
        ],
      });
    } else if (max !== undefined) {
      amountConditions.push({
        amount: { gte: -max, lte: max },
      });
    }

    where.AND = [...(where.AND || []), ...amountConditions];
  }

  return where;
}
