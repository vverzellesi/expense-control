import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getAuthContext, handleApiError } from "@/lib/auth-utils";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import { visibleTransactions } from "@/lib/space-access";
import { loadVisibleSpending } from "@/lib/spending-views/access";
import {
  buildExplore,
  DEFAULT_SERIES_MONTHS,
  EXPLORE_LEVELS,
  exploreRange,
  MAX_SERIES_MONTHS,
  type ExploreLevel,
} from "@/lib/spending-views/explore";
import { parsePeriod } from "@/lib/spending-views/period";

const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(request: NextRequest) {
  try {
    const ctx = await getAuthContext();
    const params = request.nextUrl.searchParams;

    const now = new Date();
    const { period, error } = parsePeriod(params, now);
    if (error !== undefined) return badRequest(error);

    const filters = {
      categoryId: params.get("categoryId") || null,
      merchant: params.get("merchant") || null,
      origins: params.getAll("origin").filter(Boolean),
    };
    const level = params.get("level") ?? (filters.merchant ? "transaction" : filters.categoryId ? "merchant" : "category");
    if (!EXPLORE_LEVELS.includes(level as ExploreLevel)) return badRequest("level deve ser category, origin, merchant ou transaction");

    const rawSeriesMonths = params.get("seriesMonths") ?? String(DEFAULT_SERIES_MONTHS);
    const seriesMonths = Number(rawSeriesMonths);
    if (!/^\d{1,2}$/.test(rawSeriesMonths) || seriesMonths > MAX_SERIES_MONTHS) {
      return badRequest(`seriesMonths deve ser um número de 0 a ${MAX_SERIES_MONTHS}`);
    }

    const [{ expenses, billEvents }, first] = await Promise.all([
      loadVisibleSpending(ctx, ...exploreRange(period, seriesMonths, now), {
        ...(filters.origins.length > 0 && { origins: filters.origins }),
        ...(filters.categoryId && filters.categoryId !== UNCATEGORIZED_ID && { categoryIds: [filters.categoryId] }),
      }),
      // Onde começa o histórico, para saber se o período anterior está completo.
      prisma.transaction.findFirst({
        where: { ...visibleTransactions(ctx), deletedAt: null },
        orderBy: { date: "asc" },
        select: { date: true },
      }),
    ]);
    return NextResponse.json(
      buildExplore(expenses, {
        billEvents,
        dataStart: first?.date ?? null,
        period,
        level: level as ExploreLevel,
        filters,
        seriesMonths,
        now,
      })
    );
  } catch (error) {
    return handleApiError(error, "explorar os gastos");
  }
}
