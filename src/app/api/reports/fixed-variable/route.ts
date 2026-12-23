import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { toLocalDateString } from "@/lib/utils";
import { MONTH_LABELS, UNCATEGORIZED_NAME } from "@/lib/constants";
import { getMonthBoundaries } from "@/lib/date-utils";
import { loadSpending } from "@/lib/spending-data";
import { entriesBetween, perTransaction, totalOf } from "@/lib/spending";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const searchParams = request.nextUrl.searchParams;
    const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1), 10);
    const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()), 10);

    // Calculate 12-month range ending at the given month
    const [currentMonthStart, endDate] = getMonthBoundaries(year, month);
    // Start from 11 months before the target month (total of 12 months inclusive)
    const startDate = new Date(year, month - 12, 1);

    const { expenses } = await loadSpending(ctx, startDate, endDate);

    // Build monthly breakdown
    const monthlyEntries: { key: string; label: string; fixed: number; variable: number }[] = [];
    const entryMap = new Map<string, { key: string; label: string; fixed: number; variable: number }>();
    for (let i = 0; i < 12; i++) {
      const d = new Date(startDate);
      d.setMonth(d.getMonth() + i);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const label = `${MONTH_LABELS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
      const entry = { key, label, fixed: 0, variable: 0 };
      monthlyEntries.push(entry);
      entryMap.set(key, entry);
    }

    // Aggregate expenses into monthly buckets
    for (const { transaction, amount } of expenses) {
      const entry = entryMap.get(`${transaction.date.getFullYear()}-${transaction.date.getMonth()}`);
      if (!entry) continue;
      if (transaction.isFixed) entry.fixed += amount;
      else entry.variable += amount;
    }

    const monthlyBreakdown = monthlyEntries.map((e) => ({
      monthLabel: e.label,
      fixed: e.fixed,
      variable: e.variable,
    }));

    // Current month data
    const currentMonthExpenses = entriesBetween(expenses, currentMonthStart, endDate);
    const fixedEntries = currentMonthExpenses.filter(({ transaction }) => transaction.isFixed);
    const variableEntries = currentMonthExpenses.filter(({ transaction }) => !transaction.isFixed);
    const fixed = totalOf(fixedEntries);
    const variable = totalOf(variableEntries);
    const total = totalOf(currentMonthExpenses);
    const fixedPercentage = total > 0 ? (fixed / total) * 100 : 0;

    // Distinct fixed expenses for current month
    const seenDescriptions = new Set<string>();
    const fixedExpenses: { description: string; amount: number; categoryName: string }[] = [];

    for (const { transaction, amount, isRefund } of fixedEntries) {
      if (isRefund || seenDescriptions.has(transaction.description)) continue;
      seenDescriptions.add(transaction.description);
      fixedExpenses.push({
        description: transaction.description,
        amount,
        categoryName: transaction.category?.name || UNCATEGORIZED_NAME,
      });
    }

    fixedExpenses.sort((a, b) => b.amount - a.amount);

    // Top 10 variable expenses for current month
    const topVariableExpenses = perTransaction(variableEntries)
      .filter(({ isRefund }) => !isRefund)
      .map(({ transaction, amount }) => ({
        description: transaction.description,
        amount,
        categoryName: transaction.category?.name || UNCATEGORIZED_NAME,
        date: toLocalDateString(transaction.date),
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    // Load categories with flexibilityType for the user
    const categories = await prisma.category.findMany({
      where: ctx.ownerFilter,
      select: { id: true, name: true, flexibilityType: true },
    });

    const categoryFlexMap = new Map(categories.map((c) => [c.id, c.flexibilityType]));
    const hasFlexibility = categories.some((c) => c.flexibilityType !== null);

    let flexibilityBreakdown: {
      essential: number;
      negotiable: number;
      variable: number;
      unclassified: number;
    } | null = null;

    let flexibilityMonthly: {
      monthLabel: string;
      essential: number;
      negotiable: number;
      variable: number;
      unclassified: number;
    }[] | null = null;

    if (hasFlexibility) {
      // Current month flexibility breakdown
      let essential = 0;
      let negotiable = 0;
      let flexVariable = 0;
      let unclassified = 0;

      for (const { transaction: t, amount } of currentMonthExpenses) {
        const flexType = t.categoryId ? categoryFlexMap.get(t.categoryId) : null;
        switch (flexType) {
          case "ESSENTIAL":
            essential += amount;
            break;
          case "NEGOTIABLE":
            negotiable += amount;
            break;
          case "VARIABLE":
            flexVariable += amount;
            break;
          default:
            unclassified += amount;
            break;
        }
      }

      flexibilityBreakdown = {
        essential,
        negotiable,
        variable: flexVariable,
        unclassified,
      };

      // Monthly breakdown with 4 series for chart
      const flexMonthlyEntries: {
        key: string;
        label: string;
        essential: number;
        negotiable: number;
        variable: number;
        unclassified: number;
      }[] = [];
      const flexEntryMap = new Map<string, typeof flexMonthlyEntries[0]>();

      for (let i = 0; i < 12; i++) {
        const d = new Date(startDate);
        d.setMonth(d.getMonth() + i);
        const key = `${d.getFullYear()}-${d.getMonth()}`;
        const label = `${MONTH_LABELS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
        const entry = { key, label, essential: 0, negotiable: 0, variable: 0, unclassified: 0 };
        flexMonthlyEntries.push(entry);
        flexEntryMap.set(key, entry);
      }

      for (const { transaction: t, amount } of expenses) {
        const d = new Date(t.date);
        const key = `${d.getFullYear()}-${d.getMonth()}`;
        const entry = flexEntryMap.get(key);
        if (entry) {
          const flexType = t.categoryId ? categoryFlexMap.get(t.categoryId) : null;
          switch (flexType) {
            case "ESSENTIAL":
              entry.essential += amount;
              break;
            case "NEGOTIABLE":
              entry.negotiable += amount;
              break;
            case "VARIABLE":
              entry.variable += amount;
              break;
            default:
              entry.unclassified += amount;
              break;
          }
        }
      }

      flexibilityMonthly = flexMonthlyEntries.map((e) => ({
        monthLabel: e.label,
        essential: e.essential,
        negotiable: e.negotiable,
        variable: e.variable,
        unclassified: e.unclassified,
      }));
    }

    return NextResponse.json({
      currentMonth: {
        fixed,
        variable,
        total,
        fixedPercentage,
      },
      monthlyBreakdown,
      fixedExpenses,
      topVariableExpenses,
      flexibilityBreakdown,
      flexibilityMonthly,
    });
  } catch (error) {
    return handleApiError(error, "buscar dados fixos/variáveis");
  }
}
